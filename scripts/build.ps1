# AI 聊天 Android APK 构建脚本（手工管线：aapt2 + javac + d8 + zipalign + apksigner）
# 无需 Gradle / AndroidX / 任何第三方依赖
#
# 用法：
#   $env:AICHAT_KS_PASS = '签名口令'      # 口令不写入仓库/命令行，只从环境变量读取
#   .\scripts\build.ps1                    # 完整构建 + V1+V2+V3 签名
#   .\scripts\build.ps1 -SkipSign          # 只产出 build/tmp/aligned.apk（无需口令）
#   .\scripts\build.ps1 -BootstrapKeystore # 明确允许生成新 keystore（会改变签名证书，旧安装包无法覆盖升级）
param(
    [switch]$Clean,
    [switch]$SkipSign,
    [switch]$DebugMode,
    [switch]$BootstrapKeystore
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$AndroidDir = Join-Path $Root 'android'
$Sdk = Join-Path $Root 'tools/android-sdk'
$BuildTools = Join-Path $Sdk 'build-tools/34.0.0'
$AndroidJar = Join-Path $Sdk 'platforms/android-34/android.jar'

if (-not (Test-Path $AndroidJar)) {
    throw "找不到 Android SDK：$Sdk`n请先运行 scripts/setup-sdk.ps1"
}

$JavaHome = $env:JAVA_HOME
if (-not $JavaHome -or -not (Test-Path (Join-Path $JavaHome 'bin/javac.exe'))) {
    $candidates = @(
        'C:\Program Files\Eclipse Adoptium\jdk-17.0.20.101-hotspot',
        'C:\Program Files\Java\jdk-17',
        'C:\Program Files\Android\Android Studio\jbr'
    )
    foreach ($c in $candidates) {
        if (Test-Path (Join-Path $c 'bin/javac.exe')) { $JavaHome = $c; break }
    }
}
if (-not $JavaHome) { throw '找不到 JDK 17（请设置 JAVA_HOME）' }

$Javac = Join-Path $JavaHome 'bin/javac.exe'
$Keytool = Join-Path $JavaHome 'bin/keytool.exe'
$env:PATH = (Join-Path $JavaHome 'bin') + ';' + $env:PATH
$env:JAVA_HOME = $JavaHome

$Build = Join-Path $Root 'build'
# 中间产物统一放 build/tmp/，避免和最终安装包混在一起（别把 unsigned/aligned 当成品装）
$Tmp = Join-Path $Build 'tmp'
$Gen = Join-Path $Tmp 'gen'
$Classes = Join-Path $Tmp 'classes'
$DexDir = Join-Path $Tmp 'dex'
$ResZip = Join-Path $Tmp 'res.zip'
$BaseApk = Join-Path $Tmp 'base.apk'
$Unsigned = Join-Path $Tmp 'unsigned.apk'
$Normalized = Join-Path $Tmp 'normalized.apk'
$Aligned = Join-Path $Tmp 'aligned.apk'

# N-08：版本号只有一个来源（AndroidManifest.xml），构建时解析，避免双源漂移
$manifest = Join-Path $AndroidDir 'AndroidManifest.xml'
$manifestText = Get-Content -Path $manifest -Raw -Encoding UTF8
if (-not ($manifestText -match 'android:versionCode\s*=\s*"(\d+)"')) { throw 'AndroidManifest.xml 缺少 versionCode' }
$VersionCode = $Matches[1]
if (-not ($manifestText -match 'android:versionName\s*=\s*"([^"]+)"')) { throw 'AndroidManifest.xml 缺少 versionName' }
$VersionName = $Matches[1]
$OutApk = Join-Path $Build ("AI-Chat-$VersionName" + $(if ($DebugMode) { '-debug.apk' } else { '.apk' }))
$Keystore = if ($env:AICHAT_KEYSTORE) { $env:AICHAT_KEYSTORE } else { Join-Path $Root 'keystore/aichat-release.jks' }
$KsAlias = 'aichat'

# N-11：只有真正要签名时才要求口令；-SkipSign 不应被口令卡住
$KsPass = $env:AICHAT_KS_PASS
if (-not $SkipSign -and -not $KsPass) {
    throw '缺少签名口令：请先设置环境变量 AICHAT_KS_PASS（口令不写入命令行/日志）'
}

# N-01：-Clean 只清理 build/tmp 中间产物，不删除 build/ 下的历史发布包与截图
if ($Clean -and (Test-Path $Tmp)) {
    Remove-Item $Tmp -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $Build, $Tmp, $Gen, $Classes, $DexDir, (Join-Path $Root 'keystore') | Out-Null

$Aapt2 = Join-Path $BuildTools 'aapt2.exe'
$D8 = Join-Path $BuildTools 'd8.bat'
$ZipAlign = Join-Path $BuildTools 'zipalign.exe'
$ApkSigner = Join-Path $BuildTools 'apksigner.bat'

function Step($name) { Write-Host "==> $name" -ForegroundColor Cyan }
function Run($exe, $arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "命令失败（exit $LASTEXITCODE）：$exe $($arguments -join ' ')" }
}

# N-22 / N-10：规范化 ZIP 条目名（反斜杠→斜杠），并固定条目时间戳，便于复现与工具兼容
function Normalize-ApkEntries($inPath, $outPath) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    if (Test-Path $outPath) { Remove-Item $outPath -Force }
    $src = [System.IO.Compression.ZipFile]::OpenRead($inPath)
    $dst = [System.IO.Compression.ZipFile]::Open($outPath, 'Create')
    $fixed = [System.DateTimeOffset]::new(1980, 1, 1, 0, 0, 0, [System.TimeSpan]::Zero)
    try {
        foreach ($e in $src.Entries) {
            $name = $e.FullName.Replace('\', '/')
            $ne = $dst.CreateEntry($name, [System.IO.Compression.CompressionLevel]::Optimal)
            $ne.LastWriteTime = $fixed
            $is = $e.Open()
            $os = $ne.Open()
            try { $is.CopyTo($os) } finally { $is.Dispose(); $os.Dispose() }
        }
    } finally {
        $src.Dispose()
        $dst.Dispose()
    }
}

# ---------- 1. 编译资源 ----------
Step 'aapt2 compile'
if (Test-Path $ResZip) { Remove-Item $ResZip -Force }
$resDir = Join-Path $AndroidDir 'res'
Run $Aapt2 @('compile', '--dir', $resDir, '-o', $ResZip)

# ---------- 2. 链接资源 + 生成 R.java ----------
Step 'aapt2 link'
if (Test-Path $BaseApk) { Remove-Item $BaseApk -Force }
if (Test-Path $Gen) { Remove-Item $Gen -Recurse -Force; New-Item -ItemType Directory -Force -Path $Gen | Out-Null }
$assets = Join-Path $AndroidDir 'assets'
$linkArgs = @('link', '-o', $BaseApk, '-I', $AndroidJar, '--manifest', $manifest,
    '-R', $ResZip, '--java', $Gen, '--min-sdk-version', '26', '--target-sdk-version', '34',
    '--version-code', $VersionCode, '--version-name', $VersionName, '-A', $assets, '--auto-add-overlay')
if ($DebugMode) { $linkArgs += '--debug-mode' }
Run $Aapt2 $linkArgs

# ---------- 3. 编译 Java ----------
Step 'javac'
if (Test-Path $Classes) { Remove-Item $Classes -Recurse -Force }
New-Item -ItemType Directory -Force -Path $Classes | Out-Null
$sources = @()
$sources += Get-ChildItem -Path (Join-Path $AndroidDir 'src') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$sources += Get-ChildItem -Path $Gen -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$srcList = Join-Path $Tmp 'sources.txt'
# javac 的 @argfile 会把反斜杠当转义符，这里统一改成正斜杠
($sources | ForEach-Object { '"' + ($_ -replace '\\', '/') + '"' }) -join "`r`n" | Set-Content -Path $srcList -Encoding ASCII
Run $Javac @('-encoding', 'UTF-8', '-source', '8', '-target', '8', '-Xlint:-options',
    '-bootclasspath', $AndroidJar, '-d', $Classes, "@$srcList")

# ---------- 4. dex ----------
Step 'd8'
if (Test-Path $DexDir) { Remove-Item $DexDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $DexDir | Out-Null
$classFiles = Get-ChildItem -Path $Classes -Recurse -Filter *.class | ForEach-Object { $_.FullName }
if ($classFiles.Count -eq 0) { throw '没有编译出 class 文件' }
$d8Args = @('--release', '--min-api', '26', '--lib', $AndroidJar, '--output', $DexDir) + $classFiles
Run $D8 $d8Args

# ---------- 5. 打包 classes.dex 进 APK ----------
Step 'pack classes.dex'
Copy-Item $BaseApk $Unsigned -Force
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($Unsigned, 'Update')
try {
    $dex = Join-Path $DexDir 'classes.dex'
    if (-not (Test-Path $dex)) { throw 'd8 没有生成 classes.dex' }
    $entry = $zip.CreateEntry('classes.dex', [System.IO.Compression.CompressionLevel]::Optimal)
    $es = $entry.Open()
    $fs = [System.IO.File]::OpenRead($dex)
    try { $fs.CopyTo($es) } finally { $fs.Dispose(); $es.Dispose() }
} finally {
    $zip.Dispose()
}
Normalize-ApkEntries $Unsigned $Normalized

# ---------- 6. 对齐 ----------
Step 'zipalign'
if (Test-Path $Aligned) { Remove-Item $Aligned -Force }
Run $ZipAlign @('-f', '4', $Normalized, $Aligned)

# ---------- 7. 签名 ----------
if (-not $SkipSign) {
    if (-not (Test-Path $Keystore)) {
        # P1-17（N-03）：缺 keystore 时绝不静默换签，必须显式 -BootstrapKeystore
        if (-not $BootstrapKeystore) {
            throw "找不到签名 keystore：$Keystore`n如需生成新证书请显式传入 -BootstrapKeystore（注意：证书变化后旧安装包无法覆盖升级）"
        }
        Step '生成签名 keystore（-BootstrapKeystore）'
        Run $Keytool @('-genkeypair', '-v', '-keystore', $Keystore, '-alias', $KsAlias,
            '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
            '-storepass:env', 'AICHAT_KS_PASS', '-keypass:env', 'AICHAT_KS_PASS',
            '-dname', 'CN=AI Chat, OU=Mobile, O=AiChat, L=Shenzhen, ST=Guangdong, C=CN')
        Write-Host '--- 新 keystore 证书指纹（请记录并妥善保管） ---' -ForegroundColor Yellow
        Run $Keytool @('-list', '-v', '-keystore', $Keystore, '-alias', $KsAlias, '-storepass:env', 'AICHAT_KS_PASS')
    }
    Step 'apksigner sign（V1+V2+V3，口令走环境变量）'
    if (Test-Path $OutApk) { Remove-Item $OutApk -Force }
    # N-02：口令用 env: 引用，不出现在命令行/失败日志里
    Run $ApkSigner @('sign', '--ks', $Keystore, '--ks-key-alias', $KsAlias,
        '--ks-pass', 'env:AICHAT_KS_PASS', '--key-pass', 'env:AICHAT_KS_PASS',
        '--v1-signing-enabled', 'true', '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true',
        '--out', $OutApk, $Aligned)

    Step 'apksigner verify'
    & $ApkSigner verify --verbose --print-certs $OutApk
    if ($LASTEXITCODE -ne 0) { throw 'APK 签名校验失败' }
    # N-13：签名后追加 zipalign 门禁，防止对齐被破坏
    Step 'zipalign -c 校验'
    & $ZipAlign -c -v 4 $OutApk | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'APK 对齐校验失败（zipalign -c）' }
    $final = $OutApk
} else {
    $final = $Aligned
}

# ---------- 8. 结果 ----------
$fi = Get-Item $final
$hash = (Get-FileHash $final -Algorithm SHA256).Hash
Write-Host ''
Write-Host '================ 构建成功 ================' -ForegroundColor Green
Write-Host ("APK     : " + $fi.FullName)
Write-Host ("大小    : " + [math]::Round($fi.Length / 1MB, 2) + " MB (" + $fi.Length + " bytes)")
Write-Host ("SHA256  : " + $hash)
Write-Host ("版本    : " + $VersionName + " (" + $VersionCode + ")")
Write-Host ("JDK     : " + $JavaHome)
Write-Host ("SDK     : " + $Sdk)
Write-Host '=========================================' -ForegroundColor Green

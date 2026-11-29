# 安装 Android 构建所需的最小 SDK（cmdline-tools + platforms;android-34 + build-tools;34.0.0 + platform-tools）
# 仅首次构建前需要执行。
#
# 安全说明（N-12）：
#   - 下载 URL 固定到已知版本（commandlinetools-win-13114758），不跟随 "latest"。
#   - 建议把该固定版本的 SHA-256 用 -ExpectedSha256 传入做完整性校验；
#     未传时脚本会打印实际 SHA-256 并给出警告（供首次固定，避免静默接受被篡改的包）。
#   - 接受 Android SDK 许可协议需要显式传 -AcceptLicenses，避免脚本静默替用户同意。
param(
    [string]$ExpectedSha256 = '',
    [switch]$AcceptLicenses
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $root "tools"
$sdk = Join-Path $tools "android-sdk"
$zip = Join-Path $tools "cmdline-tools.zip"
$tmp = Join-Path $tools "cmdline-tools-tmp"
$CmdToolsUrl = "https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip"

New-Item -ItemType Directory -Force -Path $tools | Out-Null
New-Item -ItemType Directory -Force -Path $sdk | Out-Null

if (-not (Test-Path (Join-Path $sdk "cmdline-tools\latest\bin\sdkmanager.bat"))) {
  Write-Host "[1/4] 下载 commandline-tools ..."
  # 使用 Windows 自带 curl.exe，避免 Invoke-WebRequest 在大文件上慢
  & curl.exe -L --fail --retry 3 -o $zip $CmdToolsUrl
  if ($LASTEXITCODE -ne 0) { throw "下载 commandline-tools 失败" }

  # N-12：完整性校验（建议固定 SHA-256）
  $actualSha = (Get-FileHash -Path $zip -Algorithm SHA256).Hash
  Write-Host "commandline-tools SHA-256: $actualSha"
  if ($ExpectedSha256) {
    if ($actualSha -ne $ExpectedSha256.ToUpperInvariant()) {
      Remove-Item $zip -Force
      throw "commandline-tools 校验失败：期望 $ExpectedSha256，实际 $actualSha"
    }
    Write-Host "SHA-256 校验通过"
  } else {
    Write-Warning "未提供 -ExpectedSha256，本次未做完整性校验。请把上面打印的 SHA-256 固定到调用参数中。"
  }

  Write-Host "[2/4] 解压 ..."
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  Expand-Archive -Path $zip -DestinationPath $tmp -Force
  New-Item -ItemType Directory -Force -Path (Join-Path $sdk "cmdline-tools") | Out-Null
  if (Test-Path (Join-Path $sdk "cmdline-tools\latest")) { Remove-Item (Join-Path $sdk "cmdline-tools\latest") -Recurse -Force }
  Move-Item (Join-Path $tmp "cmdline-tools") (Join-Path $sdk "cmdline-tools\latest")
  Remove-Item $tmp -Recurse -Force
  Remove-Item $zip -Force
} else {
  Write-Host "[1/4] commandline-tools 已存在，跳过下载"
}

$sdkmanager = Join-Path $sdk "cmdline-tools\latest\bin\sdkmanager.bat"
if (-not $AcceptLicenses) {
  throw "接受 Android SDK 许可协议需要显式传 -AcceptLicenses（避免脚本静默替用户同意许可协议）"
}
Write-Host "[3/4] 接受许可协议 ..."
$yes = ("y`n" * 60)
$yes | & $sdkmanager --sdk_root=$sdk --licenses 2>&1 | Out-Host

Write-Host "[4/4] 安装平台与构建工具 ..."
& $sdkmanager --sdk_root=$sdk "platforms;android-34" "build-tools;34.0.0" "platform-tools" 2>&1 | Out-Host

Write-Host "SDK 安装完成：$sdk"
Get-ChildItem (Join-Path $sdk "build-tools") -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "build-tools: $($_.Name)" }
Get-ChildItem (Join-Path $sdk "platforms") -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "platform: $($_.Name)" }

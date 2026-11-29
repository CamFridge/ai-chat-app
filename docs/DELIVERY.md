# AI 聊天 · 交付说明

按 `prompt-01-需求提示词.md` 实现的 Android 应用，已构建并签名。

## 1. 交付物

| 文件 | 说明 |
| --- | --- |
| `ai-chat-app/build/AI-Chat-10.03.1114.apk` | 签名后的安装包（当前版，可直接覆盖 10.02.1114 / 10.01.1114 / v1.5.0 升级）；已发布 GitHub Releases `v10.03.1114`（prerelease，资产同名）：https://github.com/CamFridge/ai-chat-app/releases/tag/v10.03.1114 |
| `ai-chat-app/build/AI-Chat-10.02.1114.apk` | 上一版，已发布 GitHub Releases `v10.02.1114`（prerelease，资产同名）：https://github.com/CamFridge/ai-chat-app/releases/tag/v10.02.1114 |
| `ai-chat-app/build/AI-Chat-10.01.1114.apk` | 更早版本，已发布 GitHub Releases `v10.01.1114`（prerelease）：https://github.com/CamFridge/ai-chat-app/releases/tag/v10.01.1114 |
| `ai-chat-app/keystore/aichat-release.jks` | 签名密钥库（alias `aichat`；口令不随仓库提交，构建前通过环境变量 `AICHAT_KS_PASS` 提供） |
| `ai-chat-app/scripts/build.ps1` | 一键构建脚本（aapt2 → javac → d8 → zipalign → apksigner） |
| `ai-chat-app/android/` | 原生壳源码 + 前端资源（`assets/www`） |
| `ai-chat-app/scripts/*.js` | 无头 Chrome 冒烟 / E2E 与设备端 E2E 脚本（开发期工具，不进入 APK） |
| `ai-chat-app/docs/CONTRACT.md` | 前端模块契约 |
| `ai-chat-app/docs/DELIVERY.md` | 本文件 |
| `ai-chat-app/docs/FEATURES-名单.md` | **功能名单**：需求文档 P0/P1 与历次追加需求逐条对照（我要求的 / 已实现 / 部分 / 未实现），以及疑似 bug 清单（带 `文件:行号`） |
| `ai-chat-app/docs/audit/*.md` | 4 份只读静态审计报告（引导、角色、聊天与数据、追加需求），本名单的证据来源 |

**APK 指纹（最终正式构建）**

- 文件：`build/AI-Chat-10.03.1114.apk`
- 下载：https://github.com/CamFridge/ai-chat-app/releases/download/v10.03.1114/AI-Chat-10.03.1114.apk
- 大小：447,089 bytes（0.43 MB）
- SHA-256：`5A9C5BF89C048750ABD4A71CCC2B258CC8B6E455190C4A0D75B95D8C1DF313F3`（同一份源码重建后因 zip 内文件时间戳不同，SHA-256 会变化；字节数与证书不变。上一版 10.02.1114 为 `ABF956C2…216F`、447,089 B）
- 包名：`com.aichat.client`；版本：`10.03.1114（versionCode 1003114）`
- 版本号规则（β 测试期）：1.x 系列（`v1.0.0`–`v1.5.0`）为 β 测试阶段，`versionName=1.x.y`、`versionCode` 从 1 递增到 17。
- 版本号规则：`1`=α 测试、`0`=第 0 个大版本、`03`=第 3 个小版本、`1114`=发布日期 11-14；`versionCode` 取数字串去点（1003114），须大于上一版 1002114
- minSdk 26（Android 8.0）/ targetSdk 34 / compileSdk 34
- 签名：APK Signature Scheme v1 + v2 + v3 三种方案均已写入（`META-INF/AICHAT.SF/.RSA`、APK Signing Block v2/v3）；`apksigner verify --min-sdk-version 21` 复验三者全为 true，默认 `apksigner verify` 因 APK minSdk 26 只做 v2/v3 校验，显示 v1=false 属「未校验/不适用」而非签名缺失；`zipalign` 4 字节对齐校验通过
- 证书：`CN=AI Chat, OU=Mobile, O=AiChat, L=Shenzhen, ST=Guangdong, C=CN`
- 证书 SHA-256：`F4AAA0A8AC71DCA67AD95F290F106A44C12D694F8477305FB213828AB92D2590`
- 发布版未开启 `android:debuggable`，WebView 调试端口只在调试构建中打开

> 本版（10.03.1114）继续使用同一签名密钥库（证书 SHA-256 不变），versionCode 升到 1003114；手机上装过任意历史版本（versionCode ≤ 1002114）的可直接覆盖升级（无需卸载）。本版只做一处原生改动：**取消 FLAG_SECURE，恢复截屏/录屏**（详见 §1.20），前端资源未改。

### 1.20 本版更新（α测试 10.03.1114 · 2026-11-14 允许截屏 · 已发布 prerelease）

> 需求：用户要求 App 允许截屏。10.02.1114 及之前的版本按 v1.5.0 审查批次 SEC-05 给窗口加了 `FLAG_SECURE`，导致系统截屏/录屏/最近任务缩略图为全黑。

- **改动**：`android/src/com/aichat/client/MainActivity.java:81-82` 删除 `getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE)`（原 SEC-05 的注释一并替换为「10.03.1114：按用户要求取消 SEC-05 的 FLAG_SECURE」）。全工程 grep 确认无其它 `FLAG_SECURE` 调用点。
- **副作用（已知）**：截屏/录屏/最近任务预览会显示聊天内容与 API 配置页的明文 Key；如后续需要「日常允许、Key 页禁止」，需在 API 编辑页动态调 `setFlags/clearFlags`（本版未做）。
- **版本号**：`android/AndroidManifest.xml` versionCode `1002114` → `1003114`，versionName `10.02.1114` → `10.03.1114`。
- **验证**：`scripts/build.ps1 -Clean` 构建通过（JDK 17），产物 447,089 B，`aapt2 dump badging` = versionCode 1003114 / versionName 10.03.1114 / minSdk 26 / targetSdk 34、无 `debuggable`；`apksigner verify --min-sdk-version 21` v1+v2+v3 全 true、证书 SHA-256 不变；`zipalign -c 4` 通过；`classes.dex` 54,468 → 54,444 B（确认改动已入包）；APK 内 `assets/www` 与 10.02.1114 相同（本版未改前端）。**真机截屏实测未做**（构建时设备已断开，`adb devices` 为空）。


### 1.19 本版更新（α测试 10.02.1114 · 2026-11-14 真机 API 接入修复版 · 已发布 prerelease）

> 现场：10.01.1114 装到真机（Android 9，系统 WebView `Chrome/70.0.3538.110`）后，**主界面能进，但发消息 / 测试连接一律失败**；API 地址是 https，电脑上用同一 Key `curl https://api.deepseek.com/v1/models` 返回 200，排除端点与 Key 问题。

- **根因（原生桥线程违规）**：`android/src/com/aichat/client/Bridge.java:69` 在 JavaBridge 线程里调用 `webView.getUrl()` 做「调用来源校验」（v1.5.0 P1-14 引入）；Android 9 / WebView 70 对该方法强制线程检查，直接抛
  `java.lang.RuntimeException: java.lang.Throwable: A WebView method was called on thread 'JavaBridge'. All WebView methods must be called on the same thread.`
  经 `android.webkit.WebView.checkThread` → `WebView.getUrl` → `Bridge.dispatch(Bridge.java:69)`，`Bridge.call` 的 catch 记 `bridge dispatch failed: <method>` 后走 `deliverError(id,"unknown",…)`，**所有桥调用**（`app.info` / `notify.*` / `secure.has` / `net.test`）都在这一行挂掉，所以 API 测试与聊天请求必然失败。真机 logcat 里能连续看到 `bridge dispatch failed: notify.schedule / notify.cancel / secure.has / app.info`。
- **修复**：`MainActivity` 新增 `private volatile String pageUrl`（初值 `https://app.local/index.html`），在 `WebViewClient.onPageStarted` / `onPageFinished`（UI 线程）里更新，提供 `String currentPageUrl()`；`Bridge.dispatch` 改为读 `activity.currentPageUrl()`，桥线程内不再调用任何 WebView 方法（其余 WebView 调用 `webView.evaluateJavascript` 均已在 `webView.post(...)` 里回到 UI 线程）。
- **版本号**：`android/AndroidManifest.xml` versionCode `1001114` → `1002114`，versionName `10.01.1114` → `10.02.1114`。
- **验证**：`adb install -r` 覆盖安装成功（versionCode 1002114，lastUpdateTime 2026-11-14 22:55:17，签名证书不变）；覆盖安装后用户真机点「测试连接」**成功**，日志不再出现 `bridge dispatch failed`；`javac` 编译通过；APK 重新校验：`aapt2 dump badging` = versionCode 1002114 / versionName 10.02.1114 / minSdk 26 / targetSdk 34、无 `debuggable`；`apksigner` v1+v2+v3（`--min-sdk-version 21` 复验三者全 true）、证书 SHA-256 不变；`zipalign -c 4` 通过；APK 内 `assets/www` 54 个文件与源码逐一 SHA-256 一致（本版未改前端资源）；相比 10.01.1114 的 `classes.dex` 由 54,128 B 变为 54,468 B（确认修复已打进包）。
- **已知限制**：本机 Android 模拟器仍无法启动（qemu 挂起），因此原生侧改动没有 JVM/仪器化单测兜底，以真机 logcat + 实际调用为准。


### 1.18 本版更新（α测试 10.01.1114 · 2026-11-14 UI 修正版 · 已发布 prerelease）

> 承接 v1.5.0「批次0 气泡铺满整列」的用户反馈：气泡不该拉满整列；同时设置/选择弹层的选项按钮需要铺满一整格。

- **气泡按内容收缩**：`android/assets/www/css/pages-chat.css:1476-1486` 整块替换——`.msg-body` 由 `flex:1 1 auto` 改 `flex:0 1 auto`，`.msg-bubble` 由 `width:100%` 改 `width:auto;max-width:100%`；iMessage 皮肤上限保持 100%、`.attach-only` 保持内容宽度、`.no-flex-gap` 兜底规则同步保留。短消息按内容收缩，长文本到「头像 32px + 间距 8px = 40px」留白上限后换行。
- **弹层选项按钮铺满整格**：`android/assets/www/css/base.css:720-732` 给 `.sheet-item` 增加 `width:100%` 与 `text-align:left`。根因：`UI.sheet` 生成的 `.sheet-item` 是 `<button>`，Chrome/WebView 里表单元件即使 `display:flex` 也按内容收缩（修复前实测宽 64~188px），导致整行右侧空白点不到、分隔线只有文字宽；选中勾号（`.side`）因 `.grow` 已有 `flex:1` 自动靠行尾。
- **验证**：54 个前端 JS `node --check` 0 失败；无头 Chrome 390×844 与 320×700 实测（默认皮肤短气泡 54px / 长气泡 326・256px 上限 / 用户窗口右缘 338・268；iMessage 短 54 / 长 366；QQ 同默认；`.sheet-item` 全部 `x=0/w=390`、左对齐、点行最右缘可选中）；`scripts/e2e-layout.js` 14/14、`scripts/e2e-chat.js` 全部通过；`scripts/probe-overlap.js` 相邻消息相交 / 气泡文字溢出 / 高度塌陷均为 0；APK 内 `assets/www` 54 个文件与源码逐一 SHA-256 一致（相对 1.5.0 APK 仅 `css/base.css`、`css/pages-chat.css` 两个文件变化）；`aapt2 dump badging` = versionCode 1001114 / versionName 10.01.1114 / minSdk 26 / targetSdk 34、无 `debuggable`；`zipalign -c 4` 通过；`apksigner` v1+v2+v3（`--min-sdk-version 21` 复验三者全 true，默认 verify 显示 v1=false 属未校验）、证书 SHA-256 不变（可覆盖升级）。真机/模拟器安装验证未完成（本机模拟器无法启动），以无头 Chrome E2E + 构建期校验为准。


### 1.17 本版更新（v1.5.0 · 2026-11-14 审查问题修复版）

> 对应 `docs/review-2026-11-14/` 全量审查（106 条）。修复按批次完成：批次0 气泡铺满 → 批次1 P0+数据安全链路 → 批次2 聊天稳定性 → 批次3 群聊与存档 → 批次4 安全默认值与构建 → 批次5 P2 清理。

- **UI（批次0）**：聊天消息气泡铺满整列（默认 / QQ / iMessage 三皮肤，320×700 与 390×844 实测），帮助抽屉布局不受影响；纯图片气泡保持内容宽度。
- **P0-1 备份往返**：导出/导入统一 v2 格式；导入白名单 `[1,2]`，v1 旧备份可导入；导入改为单事务原子替换，失败保留旧数据与旧 Key；导出走系统文件选择器（SAF）并由用户选位置，导出前明示「明文 JSON、含全部聊天、不含 API Key」，取消静默返回。
- **P0-2 多模态附件**：发送前统一走 `API.toApiMessages`（图片 → `image_url` parts、文件 → 文本拼入 content），单请求图片总大小有上限；已知纯文本模型预检剥离图片，接口返回图片相关错误时自动以纯文本重试一次。
- **Key 不出原生侧（P1-14）**：`net.*` 只传 `providerId`，由 Java 查 SecureStore 拼 `Authorization`；删除 JS 侧读取 Key 的桥；桥调用增加 `https://app.local/` 来源校验。
- **HTTPS-only（P1-15）**：默认仅支持 https；明文 http 仅放行本机调试白名单（localhost/127.0.0.1/10.0.2.2），`network_security_config` 默认禁明文；`allowBackup=false`（P1-16）。
- **聊天稳定性（批次2）**：删除/编辑流式消息防护、双流竞态（starting/sending 同步标记）、上下文 tail 截断、续写失败保留原文、主动消息只认显式 `send:true`、会话删除后不复活、QuotaExceeded 提示。
- **群聊 / 存档（批次3）**：存档保留 `characterId/speakerName`（旧存档按正文兜底）、群聊存档可开新对话、群聊 8 人上限双层校验与两页禁用态；读档单事务原子。
- **安全与 P2（批次4/5）**：FLAG_SECURE、通知锁屏隐私、外跳 scheme 白名单、CSP、日志脱敏、剪贴板提示、响应大小/行长度上限、重定向禁用、SSE 多行 data 拼接、DB 阻塞超时、页面构建超时、图片库 40MB / 存档 60·300 上限、搜索文案修正等。
- **验证**：44 个前端 JS `node --check` 通过；6 个 Java `javac` 通过；7 套 E2E 全绿（e2e-v140 98/98、e2e-saves 14/14、e2e-chat 36/36 含 9 项稳定性、e2e-import 备份往返 26 项、onboarding/proactive/media 全过）；APK v1+v2+v3 签名校验通过，证书不变可覆盖升级。

### 1.16 本版更新（v1.4.3 · 老内核 WebView 气泡重叠 / 整页错位修复）

**现场**：用户真机（OPPO PCHM10，Android 9）的「设置 → 诊断 → 界面自检」显示 UA 为
`Chrome/70.0.3538.110`（App 内 WebView，2018 年内核），并附截图：AI 的长气泡文字压在相邻消息上、
右侧「我」的气泡被别的气泡文字盖住、内容还画到了顶栏和输入栏上。

**根因**：Chrome 70 在「高度受限的 flex 列 + `overflow:auto`」里会让子项参与 flex 收缩，且自动最小尺寸
（`min-height:auto`）失效——每条消息被压到比内容还矮，内容溢出到相邻消息上，看起来就是「气泡互相重叠」；
页面级滚动容器 `.page` 同样是 flex 列，所以列表页也会显得「整页错位」。另外该内核**不支持 flex 的 `gap`**
（`CSS.supports('gap','1px')` 因 grid 支持而误报 true），消息之间连间距都没有；v1.4.1 起改用
`position:fixed` 的外壳在老内核里还可能导致滚动内容的 overflow 裁剪失效。

**修复**：
1. `.page` / `.msg-list` / `.ck-picker-list` / `.char-picker-list` / `.chat-drawer-body` / `.help-msg-list`
   的直接子项统一 `flex-shrink: 0`，行高只由内容决定；
2. `css/base.css` 的 `.shell` 从 `position:fixed` 改回「`position:relative` + `height:100%` /
   `calc(100% - var(--kb-inset,0px))`」，不再依赖 fixed 层裁剪；
3. `.chat-topbar` / `.chat-scene-bar` 显式 `position:relative` + `z-index`，滚动内容压不到它们；
4. `js/main.js` 新增 `probeFlexGap()`：两个 1px 子元素实测 flex 间距，不支持时给 `<html>` 加
   `.no-flex-gap`，`css/base.css` 用外边距兜底消息间距（12px）与气泡内行距（4px）；
5. 「设置 → 诊断 → 界面自检」新增 `flex 间距实测` 与 `消息区`（行高数组、相邻相交数、被压扁数、
   flexShrink、noFlexGap），下次现场问题可直接回传定位。

**验证**：`node --check` 全部 JS 通过；`scripts/probe-overlap.js` 新增「模拟老内核压缩」等 4 个场景：
强制 `flex:1 1 auto + min-height:0`（等价老内核行为）时行高由 67/207/192/215 被压成 19/60/55/62，
截图与用户真机截图一致；恢复 App 的 `flex-shrink:0` 后仅让最小尺寸失效，行高仍为 67/207/192/215；
`no-flex-gap` 兜底实测相邻消息间距 12px；`scripts/probe-layout.js` 15 个页面 `visiblePages=1`、
无重叠/横向溢出/JS 异常（仅引导球「内容超出但可滚」为设计如此）。

**仍未做**：本机模拟器（AEHD 可用但 qemu 被 launcher 挂起）无法启动，改动由无头 Chrome 156 +
老内核行为模拟验证，最终以真机反馈为准；如仍异常，请用「设置 → 诊断 → 界面自检 → 复制」回传。
### 1.15 本版更新（v1.4.2 · 头像/背景可改 · 气泡重叠排查 · 键盘自适应）

用户反馈「聊天框有时候会重叠」，另要求把「换头像 + 聊天背景」加进聊天页。

**新增（聊天页内自定义外观）**
1. 聊天页任意头像可点：点「我」的头像 → 换我的头像（相册选择 / 恢复默认）；点角色或群成员头像 → 换该角色头像（写库并即时重绘）。
2. 会话菜单（右上「…」）新增「换我的头像」「聊天背景」，可从相册设置或恢复默认；背景沿用 `App.Style` 的 `chat_bg`，深色/AMOLED 自动加蒙层。
3. 角色信息抽屉头部新增「换头像」按钮。

**重叠排查与修复**
4. 空白气泡：请求失败、正文为空时不再渲染一个空白白气泡，只保留错误条与「重试」。（`buildBubble` 加 `is-empty`，`css/pages-chat.css` 隐藏）
5. 贴底跟随：图片异步解码、字体替换、视口/键盘变化后重新贴底（`ResizeObserver` + list 捕获 `load` + `visualViewport.resize` + 两次 rAF），避免「最后一条被挤出可视区 / 被输入框压住」。
6. 键盘只盖不 resize 的 WebView：`main.js` 用 `visualViewport` 算出键盘高度写入 `--kb-inset`，`.shell` 的 `bottom` 随之收缩，输入框始终浮在键盘之上，不再与消息叠在一起。
7. 顺带修正文本模式样式选择器（`.msg.ai .bubble.text-mode` → `.msg.ai .msg-bubble.text-mode`，此前样式没命中）。

**验证**：`node --check` 改动 JS 全通过；无头 Chrome 390×844 重新跑 `scripts/probe-overlap.js`（12 条单聊消息含长文本/多行/斜体/列表/代码/图片/长图/文件/失败空正文/流式中 + 10 条群聊）与 `scripts/probe-resize.js`（视口 844→500→360→844、输入框多行增高、异步大图、流式追加 40 帧）：相邻消息相交 **0**、气泡文字溢出 **0**、被输入栏压住 **0**，`atBottom` 全部为 true（修复前首屏为 false）；`--kb-inset: 260px` 时 `.shell` 高度 844→584、输入框底部 584 跟随上移。APK 内 `assets/www` 53 个文件与源码逐一 SHA-256 一致；`aapt dump badging` = versionCode 16 / 1.4.3；`zipalign -c 4` 通过；`apksigner` v2+v3，证书 SHA-256 仍 `f4aaa0a8…d2590`（可直接覆盖升级）。

**仍需说明**：Chromium 下没能复现「气泡互相重叠」，本机模拟器依旧无法启动（qemu 被挂起，见 §1.14）。本轮针对最可能的几类成因（空气泡、异步图片高度、键盘只盖不 resize、文本模式样式未命中）做了加固；若仍出现，请用「设置 → 诊断 → 界面自检 → 复制」把现场数据发来（含 UA/内核版本、`.shell` 与 `.page-body` 尺寸、滚动容器清单）。

### 1.14 本版修复（v1.4.1 · 页面错位 / 不能滑动 · 界面自检）

用户反馈「还是不能滑动」「页面全部错位」。本机 Android 模拟器无法运行（见下方说明），无法在设备上复现，因此改为「加固 + 取证」两条线：

1. **骨架布局不再依赖视口单位**：`.shell` 从 `height:100%/100dvh` 改为 `position:fixed` + 四边 `0`，直接钉在视口四角。这样即使某个 WebView 上 `100dvh` 失效、或键盘弹起后高度算错，导航栏/内容区/Tab 栏也不会错位。
2. **去掉 `inset` 简写**：全仓 13 处 `inset: 0` 改写为 `top/right/bottom/left: 0`。`inset` 需要 Chrome 87+，老 WebView（Android 8~10 未更新内核）会整条声明失效，导致 `.page`、弹窗遮罩、启动页、引导遮罩全部失去定位 —— 这类失效的典型表现就是「整页错位」。
3. **滚动容器统一声明手势**：`.page-body`、`.page`、`.page-scroll` 加 `touch-action: pan-y`、`overscroll-behavior: contain`、`overflow-x: hidden`，避免横向误判吞掉纵向滑动、以及内容滚到底后把滚动传给外层。
4. **新增「设置 → 诊断 → 界面自检」**：一键采集 UA/WebView 内核版本、屏幕与窗口尺寸、视觉视口、`dvh`/`inset`/`flex gap`/`:has` 支持情况、`.shell`/`.page-body`/`.page` 的尺寸与 scrollHeight、当前页可滚动容器清单、最近 800 字日志，可一键复制。页面异常时把它发给开发者即可定位，不再靠猜。

**验证**：`node --check` 全部 JS 通过；`node scripts/probe-layout.js`（无头 Chrome 390×844，26 角色/26 会话/12 消息每会话/12 世界书条目/1 群聊种子数据）15 个页面复跑：每页 `visiblePages=1`、无重叠、无横向溢出、无 JS 异常，聊天列表 `sh=2014/ch=685 can=true`、角色列表 `sh=1860/ch=740`、设置 `sh=2178/ch=740`、单聊 `sh=1549/ch=660`、世界书 `sh=1583/ch=733` 均可滚动；APK 内 `assets/www` 53 个文件与源码逐一 SHA-256 一致；`aapt dump badging` = versionCode 16 / 1.4.3；`zipalign -c 4` 通过；`apksigner` v2+v3，证书 SHA-256 不变。

**关于「自己开模拟器试试」**：本轮确实装了 `emulator` + `system-images;android-33;google_apis;x86_64`（约 8.4 GB）并建了 AVD `probe33`，但模拟器在本机起不来——`emulator.exe` 与 `netsimd` 都能启动、`adb` 也正常，可 `qemu-system-x86_64-headless` 的 52 个线程里 **50 个停在 Suspended**、CPU 冻结在 0.27s，guest 内核完全没跑。试过 `-gpu off`/`swiftshader_indirect`/窗口模式/`-accel off`(TCG)/`NtResumeProcess` 强制恢复/用计划任务脱离父进程启动（排除 job 对象挂起），现象一致；`emulator -accel-check` 报 `AEHD (version 2.2) is installed and usable`、服务 `aehd` 也是 Running，属「驱动可用但 qemu 被挂起」的本机环境问题，与 APK 无关。因此本版的设备侧结论仍缺失，请用上面第 4 条自检把现场数据发回来。

### 1.13 本版新增（v1.4.0 · 世界书 / 群聊 / 角色卡 V2 / 多身份 / 消息分支 / 预设文本模式）

按用户指令补齐功能名单里剩下的 6 项（第 5 项「FAQ 可编辑 + 换个说法再问」未在本次范围）：

1. **世界书 Lorebook**：DB 升到 v4，新增 `lorebooks` / `loreEntries` / `groups` 三表与索引；`js/lorebook.js` 提供触发词匹配（keys/secondaryKeys/alwaysOn/caseSensitive/priority）与 token 预算注入 `buildInjection`，以及按角色卡/世界观 AI 生成条目 `generateEntries`。页面：`lorebook`（列表）、`lorebookEdit`（条目编辑）、`lorebookGen`（生成预览）。入口：角色编辑页「世界书」、世界观详情「生成世界书条目」、聊天页会话菜单「世界书」。
2. **群聊**：`js/group.js`（2~8 人，`create`/`addMembers`/`removeMember`/`rename`/`dissolve`、`decideSpeaker` 由 API 决定下一位发言人、`parseSpeakerReply` 解析首行 `【角色名】`）；页面 `groupCreate` / `groupManage`；`sessions.kind='group'` + `characterIds`/`groupId`，`messages` 增加 `characterId`/`speakerName` 渲染每句发言人头像与名字。
3. **角色卡导入导出（TavernAI / SillyTavern V2）**：`js/tavern.js` `parseV2`/`toV2`/`importCard`/`exportCard`（v1/v3 给兼容警告）；入口：角色列表「⋯」与新建角色第 1 步。
4. **多身份 Persona**：`js/persona.js` + 设置 →「我的身份」管理页（`personas` / `personaEdit`）；聊天页会话菜单「我的身份」按会话切换，支持「不设定身份」。
5. **从消息分支对话**：消息菜单新增「从这里分支对话」，`branchFrom()` 复制该消息及之前历史到新会话（标题加「（分支）」），沿用角色/身份/预设/API/模型/场景/群成员/世界书。
6. **预设文本模式生效**：预设 `mode='text'` 时聊天页按纯文本补全渲染（`textContent`、保留换行、不解析 Markdown/斜体/图片标记），并在 system 追加纯文本约束（`chat.js` `textMode`/`decorateContext`、`css/pages-chat.css` `.text-mode`）；`preset-edit.js` 说明同步。

修复/接线：`index.html` 新增 4 个 JS 与 4 个 CSS（www 共 53 个文件）；`AndroidManifest.xml` 升至 versionCode 13 / 1.4.0（aapt2 的 `--version-code` 不会覆盖 Manifest 里已声明的值，必须以 Manifest 为准）。

**验证**：`node --check` 21 个改动 JS 全过；新增 `scripts/e2e-v140.js` 纯静态接线冒烟 **98/98**（文件存在、模块 API、页面注册、DB 表与 index.html 接线、chat.js 钩子），**本轮未启动无头浏览器/模拟器**（按用户要求控制机器负载），因此真实交互路径未经浏览器 E2E 复跑；`aapt dump badging` 显示 versionCode 13 / 1.4.0、minSdk 26 / targetSdk 34；`zipalign -c 4` 通过；`apksigner` v2+v3，证书 SHA-256 与历史一致（可覆盖升级）。

### 1.12 本版更新（v1.3.5 · 按钮自适应 / 长图显示 / 长文字生成人格）

- **按钮自适应**：统一 .btn 的最小高度、内边距与换行策略；底部操作栏（创建向导、角色编辑、弹窗、引导页）的全部按钮改为等宽 flex:1 1 0 + min-width:0，窄屏（≤360px）自动收窄内边距与字号；实测 320px 宽度下创建页、角色编辑页三按钮等宽，页面无横向溢出。
- **长截图显示适配**：聊天里收到的长截图不再被裁成普通方形缩略图：高宽比 ≥2 的图片显示为固定高度的「长图卡片」（顶部对齐、带「长图 · 点击查看」角标）；点击后打开可纵向滚动的预览（Media.preview 使用 .media-preview-scroll 容器，长图全宽显示、上下滚动查看），不再是缩到看不清的一条细线。
- **滚动修复**：为 .ck-wizard-body、.sheet-list 补 min-height:0，修复内容较长时向导/列表无法滚动的问题；弹窗内长图预览会自动放宽高度上限。
- **粘贴长文字生成人格**：新建角色第 1 步新增「粘贴长文字，自动生成人格」入口——粘贴一段长设定/旧聊天记录，AI 整理为角色卡并进入预览（≥20 字校验、失败降级为可编辑草稿、不会自动保存）。
- **验证**：新增 e2e-layout 14 项（320/390 两档按钮等宽、页面不溢出、设置页/向导可滚动、长图卡片与滚动预览）；e2e-import 扩到 28 项；全量 15 套 E2E 全部通过。

### 1.11 本版新增功能（v1.3.4 · 长截图识别 + 运行日志）

- **长截图也能识别人格**：以前长截图会被整体压缩到最长边 1600px，宽度只剩两百多像素、文字糊成一片。现在按「宽度保持清晰、纵向切段」处理：原生用 `BitmapRegionDecoder` 把长图切成若干条带（每段高度约为宽度的 2 倍、6% 重叠、最多 8 段），每段分别按目标宽度缩放并编码；前端 `App.Import.sliceImage()` 在浏览器/原生未切片时用 canvas 兜底；多段图片作为同一条 user 消息按顺序发给视觉模型，并在每段前标注「第 i/N 段」。
- **运行日志**：设置页新增「诊断 → 运行日志」，记录最近 300 条运行与错误日志（本地持久化最近 150 条，重启后可查）。自动捕获 `console.warn/error`、未捕获异常与 unhandledrejection，也可由模块主动写入；日志只存本机，不含 API Key 或聊天正文，支持一键复制、清空，方便反馈问题时附带现场信息。
- **验证**：新增 `e2e-log` 10 项；`e2e-import` 扩充到 **28 项**（长截图切段、多段图片提示、清晰度与 slice 参数），全量 14 套 E2E 全部通过。

### 1.10 本版修复（v1.3.3 · 图片识别反馈与清晰度）

修复用户反馈「图片识别反馈没有输出」：

- **根因 1：截图被压到 320px**。此前所有选图都走同一套头像压缩（最长边 320px JPEG 82），聊天截图里的文字几乎不可读，视觉模型自然「读不到内容」。现在按用途区分清晰度：截图识别人格最长边 **1600px / 质量 92**；聊天里发送图片 **1280px / 88**；角色图片库 **1024px / 88**；聊天背景 **1600px / 90**；头像 **512px / 90**。原生侧先解码到不小于目标尺寸再等比缩小，并保留 800 万像素内存上限。
- **根因 2：识别过程与失败没有可见反馈**。现在选完截图立刻显示「正在识别截图…（已用 N 秒）」计时状态；识别失败或模型返回空人格时，在导入卡片下方显示红色错误卡片「没有识别出结果 + 具体原因 + 建议（换清晰原图 / 换支持图片输入的模型）」，并停留在导入步骤可重试，不再静默或直接进入预览。
- **回归**：e2e-import 扩充到 **18 项**（新增「截图识别使用高清晰度 maxSide≥1200」「识别不出结果时显示错误卡片」「错误卡片说明原因」「失败后停留在导入步骤」），媒体/聊天/角色/v1.3.0/引导等套件全部通过。

### 1.9 本版新增功能（v1.3.2 · 角色场景：多条保存 / 可为空 / 会话选场景）

- **多条场景**：角色可保存 0~6 条的场景描述（如「雨夜的书店，只开了柜台一盏灯」），创建向导第 3 步可增删，角色编辑页「场景（可多条）」可随时编辑；每条 ≤200 字。
- **可为空、由上下文判断**：场景可以完全留空；此时聊天提示词不限定场景，只提示角色「结合上下文与最近对话自然判断此刻的场景」。
- **新建会话时选场景**：有场景的角色，新建会话会先弹出「这次在哪里开始？」，可选某个场景或「由上下文自由判断」；无场景的角色直接开始，不打扰。
- **聊天中随时切换场景**：聊天页顶部新增场景条（显示当前场景/自动），点一下即可切换；会话菜单也有「切换场景」。
- **提示词注入**：选定场景时注入「【当前场景】…」并要求自然带入环境、光线、声音与动作细节；自动模式注入「【可选场景】…」并要求按上下文判断，不硬复述。
- **数据**：characters.scenarios（string[]）、sessions.scene（空串 = 自动）；老字段 characters.scenario 继续保留为首场景兼容。
- **验证**：新增 scripts/e2e-scenes.js（14 项：场景面板、会话写入、当前场景/可选场景提示词、切换自动、无场景不弹窗、编辑页增删落库）全部通过；全量 13 套 E2E 串行回归通过（含 audit、onboarding、character、chat、greetings、media、saves、proactive、guide、acceptance、import、v130、scenes）。

### 1.8 本版新增功能（v1.3.1 · 人格导入：设定文件 / DS 聊天记录 / 聊天截图）

- **从文件导入人格**：新建角色 → 第 1 步底部「导入设定文件 / 聊天记录」，支持 `.md` / `.prompt` / `.txt` / `.json` / `.jsonl`；读取后调用你配置的补全 API 整理成角色卡，直接进入第 5 步预览（可「让 AI 改」或手动修改后再保存）。
- **导入 DeepSeek 聊天记录**：支持 DS 导出的 JSON（`messages` / `chat_messages` / `conversations[].messages` 等常见结构）与「我：/TA：」纯文本记录；自动识别聊天双方，从「对方」的消息里提炼名字、性格、说话方式与开场白。
- **上传聊天截图识别人格**：第 1 步「上传聊天截图，AI 识别人格」→ 选图后用支持图片输入的模型识别人格（需模型支持多模态；不支持时给出明确提示）。
- **兜底不丢内容**：AI 整理失败时，自动生成一张可编辑草稿（把原文/角色发言放进背景）并提示手动完善；预览阶段**不会自动保存**，确认后点「保存」才落库。
- **数据与提示词**：新增 `js/import.js`（App.Import：聊天记录解析 / transcript / 本地兜底角色卡）与 `App.Prompts.importPersona`、`importPersonaFromImage`；解析失败自动重试 1 次同现有补全逻辑。
- **验证**：`scripts/e2e-import.js` 覆盖 .md、DS JSON 聊天记录、截图识别三条路径与「预览不自动保存」，14 项全部通过；全量 12 套 E2E 串行回归通过。

### 1.7 本版新增功能（v1.3.0 · 聊天外观 / 性别 / 角色级上帝模式 / 独立图片库 / 存档）

- **聊天界面样式**：设置 →「聊天界面 → 聊天界面样式」可选「微信 / iMessage / QQ」：微信保留头像与绿色气泡；iMessage 隐藏头像、对方白色大字气泡、自己蓝色气泡；QQ 为浅蓝气泡 + 小圆角。切换立即生效并持久化（`settings.chat_style`，body[data-chat-style]）。
- **自定义聊天背景 / 我的头像**：设置 →「聊天界面」→「聊天背景」「我的头像」可从相册选图（dataURI，存 IndexedDB settings）。聊天页整页背景图 + 轻微蒙层保证文字可读，「我」的消息旁显示自定义头像；「恢复默认」可清空。深色 / AMOLED 下蒙层自动加深。
- **角色性别**：创建角色 Step3 可选「女 / 男 / 其他 / 不设定」，编辑页可修改；列表显示性别小标签；性别会进入角色资料（`characters.gender`），AI 补全 / 改稿 / 草稿恢复都不会覆盖用户选择。
- **每个角色单独开关上帝模式**：角色编辑页新增「上帝模式」开关（创建向导 Step3 也可开）。聊天时生效规则为「角色开关 || 全局开关」：全局一键全开，单个角色也可独立开；角色信息抽屉会显示只读状态。
- **角色图片库独立入口**：角色列表行「⋯」→「图片库」可直接打开该角色的图片库（标题「角色图片库 · 角色名」），不需要先进入编辑页；编辑页入口保留。添加图片后会**自动关闭弹窗**并在 toast 显示「已添加 1 张…（共 N 张）」，添加中按钮禁用防重；删除角色时图片库级联清理。
- **存档 / 读档 / 以存档开新对话**：聊天页会话菜单新增「存档」与「存档点」：
  - **存档**：给当前会话拍快照（消息、角色、API/模型、预设、人设、开场白索引），可命名/备注；单会话最多 60 个、总量 300 个。
  - **存档点**：列出本会话全部存档，可读档（把会话恢复到该快照，回滚消息与配置）、以存档开新对话（新建会话并复制该快照的消息与配置，便于「聊崩了重开」）、重命名、删除。
  - 生成中禁止存档 / 读档；存档数据存 IndexedDB 新表 `saves`（数据库升级到 v3）。
- **交互修复**：世界观选择页选中卡片不再整页重建（只原地更新选中态与摘要），长列表可正常滚动、点击不卡；``+ 添加图片``不再被 toast 挡住；弹窗 / 操作菜单恢复可见（入场动画选择器匹配）；连续操作时 toast 只显示最新一条，不再叠成一列。
- **数据模型**：`characters.gender`、`characters.godMode`；settings：`chat_style` / `chat_bg` / `user_avatar`；IndexedDB 升级到 v3 并新增 `saves` 表（索引 sessionId / characterId）。
- **E2E**：新增 `scripts/e2e-v130.js`（16 项：外观切换、背景/头像、聊天页样式、性别、角色级上帝模式进 prompt、独立图片库与添加后自动关闭）与 `scripts/e2e-saves.js`（7/7：快照/读档/新开对话/重命名/菜单入口）；原有 9 套 E2E 全部通过（audit / onboarding 26 / character 28 / chat 16 / greetings 26 / media 46 / proactive / guide / acceptance 32）。截图 `build/shots/{61-settings-chatui,99-saves-menu,100-settings-chatui,101-chat-imessage,102-chat-wechat-avatar,103-character-gender-god}.png`。
- 纯前端改动（原生壳与权限未变）；签名密钥库不变（证书 SHA-256 仍为 `F4AAA0A8…`）。

### 1.6 本版更新（v1.2.2 · 随机间隔可调上下限 + 到点决策 + 怎么走光标高亮）

- **随机间隔改为 0~24 小时、上下限可调**：设置 →「角色主动消息」→「主动消息间隔」选择「随机间隔（0~24 小时，可调上下限）」后，会多出「随机间隔下限」「随机间隔上限」两行（0、0.5、1、2、3、4、6、8、12、18、24 小时可选；默认下限 1 小时、上限 8 小时）。每轮在上次聊天后的 [下限, 上限] 区间内重新随机，不会固定节奏；上限小于下限时自动纠正。
- **到点先读上下文，再决定发不发**：间隔到点后，角色会带着当前会话上下文（最近消息、角色设定、世界观、图片库、上帝模式）让模型判断「现在适合主动发消息吗」——模型只返回 `{"send":true,"message":"…"}` 或 `{"send":false}`。返回 false 时不写入消息、不消耗当日 3 条配额，只更新时间戳；返回 true 才落库并触发未读/列表/toast/通知。兼容旧模型：模型直接返回纯文本时按「发送」处理；解析失败或空回复按失败节流，不会反复打扰。
- **引导「怎么走」改为光标 + 高亮**：点击「怎么走」后不再只是步骤清单——面板打开即自动用黑色手型光标指向第一个可操作目标（输入框/按钮/Tab），目标同时加绿色高亮光环与提示标签（「在这里填写」「点这里」「已到「设置」」）。点步骤也会触发同样效果；navigate 步骤跳转后光标指向目标 Tab；面板关闭、切页或点击其它区域会自动清除光标。
- **E2E 覆盖**：`scripts/e2e-proactive.js` 扩到 **43 项**（随机上下限写入/区间随机/后台排期/到点决策 send=false 不发、send=true 发送、纯文本兜底）；`scripts/e2e-guide.js` 扩到 **18 项**（自动光标、高亮目标、提示标签、跳转后标出目标 Tab）；`e2e-greetings` 26 项与原有 7 套 E2E 全部通过。截图 `97-settings-proactive-random.png`、`52-guide-focus.png`、`53-guide-navigate.png`。
- 纯前端改动，不涉及原生代码与权限；签名密钥库不变（证书 SHA-256 仍为 `F4AAA0A8…`）。

### 1.5 本版更新（v1.2.1 · 主动消息随机间隔）

- **随机间隔**：设置 →「角色主动消息」→「主动消息间隔」新增「随机间隔（15~120 分钟）」。选中后，每轮在上次聊天之后随机等待 15–120 分钟再判定是否主动发消息，且每轮生成结束都会重新抽取，不会固定在同一时间点打扰。（v1.2.2 已把随机模式扩展为 0~24 小时可调上下限，见 §1.6；固定档位 15 / 30 / 60 / 120 分钟仍保留，默认 60。）
- 随机模式下，前台判定与后台通知排期都使用「本轮实际间隔」（`App.Proactive.activeIntervalMin`）；设置行与状态文案显示「随机 N 分钟」。
- **开场白可选为空**：聊天页会话菜单「换个开场白」新增「不使用开场白（空对话）」；选中后会话从空白开始（删除尚未聊天时的开场白消息，`sessions.greetingIndex = -1`），之后可随时再切回首选/备选。角色首选与备选都为空时，新会话也直接以空对话开始。
- 纯前端改动，不涉及原生代码与权限；签名密钥库不变（证书 SHA-256 仍为 `F4AAA0A8…`）。
- E2E：`scripts/e2e-proactive.js` 从 18 项扩到 26 项（v1.2.2 起进一步扩到 43 项，见 §1.6）；`scripts/e2e-greetings.js` 从 20 项扩到 **26 项**（新增空对话选项、空对话状态、切回首选），两者与原有 7 套 E2E 全部通过。

### 1.4 本版新增功能（v1.2.0 · 角色主动消息 + 问候语）

- **角色主动消息**：设置 →「角色主动消息」分组可开关（默认关闭），并选择间隔（15 / 30 / 60 / 120 分钟，默认 60）。开启后，距上次聊天超过间隔时角色可能主动发来一条消息：前台由 30 秒轮询 + 页面回到前台补查触发，生成结果写入会话（未读数 +1，列表显示「X 发来一条消息」toast）；切到后台/锁屏时用系统通知提醒（AlarmManager setAndAllowWhileIdle，每天最多 3 条）。
- **问候语（首选 + 备选）**：角色编辑页新增「问候语」入口：首选问候语（新建会话默认开场白）+ 最多 10 条备选（每条 ≤200 字）；自 v1.2.1 起也可在聊天页选择「不使用开场白（空对话）」。聊天页会话菜单新增「换个开场白」：在会话还没有用户消息时可随时换成任意首选/备选；首选为空时新会话自动退回第一条备选。创建角色流程（AI 补全、草稿恢复、改稿、保存）完整保留备选问候语。
- **通知权限**：Android 13+ 首次使用主动消息时申请通知权限；未授权只影响锁屏/后台提醒，前台主动消息照常。
- **数据模型**：characters.alternateGreetings: string[]、sessions.greetingIndex；settings 新增 proactive_enabled / proactive_interval_min / proactive_last_at / proactive_day / proactive_day_count。数据库无需升级表结构（IndexedDB 仍是 v2）。
- 新增 E2E：scripts/e2e-proactive.js（18 项；v1.2.2 起扩到 43 项，见 §1.6）与 scripts/e2e-greetings.js（20 项；v1.2.1 起 26 项）全部通过；原有 E2E（audit / onboarding 26 / character 28 / chat 16 / guide 18 / media 46 / acceptance 32）全部通过。

### 1.3 本版修复（v1.1.1 · 针对「一卡一卡 / 点好几遍没反应」）

- **去掉悬浮引导球的高开销背景模糊**：`.bubble-ball` 原先使用 `backdrop-filter: blur(9px)`。它是常驻 fixed 元素，Android WebView 在滚动/打字/动画时会因它强制整页重绘，是低端机掉帧与输入迟滞的主要来源；改为不透明渐层背景 + 阴影，观感基本不变、开销显著降低。
- **原生层合并流式增量**：`Bridge` 之前收到每个 SSE 分片就调用一次 `evaluateJavascript` 回传；部分服务每秒推送几十上百个分片，会把 WebView UI 线程挤满，导致点击/滚动发卡。现在增量在原生层聚合（约 55ms 一批）后再回传，JS 侧收到的回调数量降到原来的十分之一量级。
- **聊天流式渲染节流**：AI 回复生成期间最多每 90ms 做一次完整 Markdown / 图片渲染，其余帧只更新纯文本；生成结束时再完整渲染一次，长回复不再逐帧 `innerHTML` 重建。
- **修复路由监听泄漏**：`Router.onChange` 之前返回 Router 自身、无法退订，聊天页每次进入都会累积一个监听回调，用久了会让路由切换越来越慢。现在返回退订函数，聊天页销毁时注销；其余页面的已有注销逻辑也随之真正生效。
- **触摸响应优化**：按钮 / Tab / 列表行统一 `touch-action: manipulation`，减少 WebView 点按判定延迟。
- 全量 E2E 回归通过（audit、onboarding 26、character 28、chat 16、guide 14、media 46、acceptance 32），并重新在 Android 13 模拟器上做设备端冒烟。

### 1.2 本版新增功能（v1.1.0）

- **角色图片库**：每个角色有独立图片库（新表 `characterImages`，单角色最多 60 张）。入口在「编辑角色 → 角色图片库」：可添加相册图片、查看大图、重命名 / 修改说明 / 删除；删除角色时图片库级联清理。图片存为 data URI（WebView 压缩后 ≤320px JPEG），不经过网络。
- **角色主动发图**：聊天时把角色图片库清单注入 system prompt（`- ID=…｜名称=…｜说明=…`），模型在回复里用 `[[img:图片ID]]` 指定要发的图，前端渲染为图片消息；图片已删除时显示「图片已不可用」，不会漏出原始标记。
- **给角色发图片 / 文件**：聊天输入框左侧「＋」→ 相册图片 / 文件。图片消息按 OpenAI 多模态格式（`content:[{type:'text'},{type:'image_url'}]`）发给模型；文本类文件读取内容（≤2MB / 8000 字）作为文本附带发送，界面显示文件卡片、点击可查看文本。用户消息渲染缩略图 / 文件卡，空文本可只发附件。
- **引导助手帮忙加图**：帮助抽屉可发图片（附件 chip），发送后本地立即出现「加到角色图片库」按钮 → 选角色 → 写入该角色图片库（`source='guide'`），离线可用，不依赖模型输出；FAQ 新增「怎么让角色给我发图片？」「上帝模式是什么？」。
- **动作 / 神态斜体**：system prompt 约定动作与神态用 `*…*` 包裹、说的话用正文；前端 Markdown 渲染把单星号转成 `<em class="md-action">`（斜体、更细字重、次要色），台词保持正文字体。只对 assistant 消息生效，用户消息不做转换。
- **上帝模式**：设置 →「角色与聊天 → 上帝模式」开关（持久化 `settings.god_mode`）。开启后 system prompt 追加一段说明，让角色知道自己只是应用里的虚拟角色、可以自然地聊这件事；关闭即恢复沉浸。
- **数据库升级**：IndexedDB 版本 1→2，新增 `characterImages` 表与 `characterId` 索引；旧数据自动保留。
- **修复弹窗 / 操作菜单不可见**：`UI.modal` / `UI.sheet` 的入场动画类之前加在包裹层，CSS 却匹配在弹窗本体，导致遮罩透明、弹窗 opacity 停留 0（内容存在但看不见）。已在 `base.css` 增加 `.modal-wrap.show .modal` / `.sheet-wrap.show .sheet` 等匹配规则，所有确认框、菜单、图片库弹窗恢复可见。

### 1.1 本版修复与改进

- **修复助手/角色回复出现「一串 null」**：Android `org.json` 的 `optString` 在字段值为 JSON `null` 时返回字面量 `"null"`，部分 OpenAI 兼容服务会发送 `{"delta":{"content":null}}`（推理模型、首包 role-only 等），旧实现把每个 null 分片当正文拼接。现在原生层 `Net.extractText` 用 `jstr()` 严格取值（跳过 null 与非字符串、忽略 `reasoning_content`），前端 `chat.js`/`api.js`/`prompts.js` 三层再防御非字符串增量，并新增 E2E 回归断言「null 增量被忽略：累计文本不含 "null"」。
- **AI 补全生成页可用性改造**（角色创建 Step4 / 世界观自定义补全）：
  - 生成中**实时显示**模型输出与「正在生成… 0.xs」「已接收 N 字 · 第 N 次尝试」，不再是假进度条，避免「像卡住」。
  - **真实计时与阶段**：连接中 → 生成中 → 解析中 → 重试中，重试次数可见。
  - **可随时停止**：停止后保留已生成内容，底部提供「继续生成 / 手动填写」，失败时一键「重试 / 换个 API 再试」，不用从头再来。
  - 生成中底部只保留「停止生成」一个按钮，减少拥挤；错误态提供「查看模型原始输出」帮助手动填写。
- 新增 `scripts/shots-worldview.js`（世界观生成态截图）与新版角色生成态截图（`build/shots/33a/33b/70-73`）。

## 2. 安装

```powershell
# USB 调试已开启时
adb install -r ai-chat-app\build\AI-Chat-10.01.1114.apk

# 或把 APK 传到手机，在文件管理器里点击安装（允许「安装未知来源应用」）
```

首次启动会强制进入「引导 API」向导，未通过连接测试无法进入主界面。

## 3. 技术架构

- **原生壳**：单 Activity + WebView（`MainActivity`），拦截 `https://app.local/*` 映射到 `assets/www`，因此前端拥有正常 origin，IndexedDB / localStorage 可用。
- **前端**：纯 HTML/CSS/vanilla JS，零第三方依赖，微信式 4 Tab + 二级页栈。
- **网络**：全部经 Java 桥（`HttpURLConnection` + SSE 逐行解析），不走 WebView fetch，规避 CORS；流式输出通过 `window.__nativeEvent` 回传。
- **Key 安全**：AndroidKeyStore（AES-256-GCM）加密后存 SharedPreferences；Key 不写 IndexedDB、不进入导出备份、不出现在气泡上下文中。
- **数据**：IndexedDB（15 张表：providers/worldviews/characters/characterImages/personas/presets/sessions/messages/helpSessions/helpMessages/settings/saves/lorebooks/loreEntries/groups）。角色图片以 data URI 存储（单张压缩后 ≤320px，单角色 ≤60 张、总量 ≤40MB），聊天附件随消息保存在 `messages.attachments`；聊天存档（v1.3.0）保存消息与配置快照到 `saves` 表。
- **构建**：不依赖 Gradle，`scripts/build.ps1` 手工串 aapt2/javac/d8/zipalign/apksigner，结果确定、可离线复现。

## 4. 功能清单（对应需求 §十一 验收标准）

| # | 验收项 | 状态 |
| --- | --- | --- |
| 1 | 底部 4 Tab（聊天/角色/API/设置），页面标题用全称 | ✅ |
| 2 | 首次启动强制引导，测试不通过不能继续 | ✅ E2E |
| 3 | 错误 Key 给出具体原因（401/403/404/超时等中文提示） | ✅ E2E |
| 4 | 引导完成后重启免引导 | ✅ E2E |
| 5 | 陪聊角色 AI 补全 ≥6 字段，预览页标注「AI 补全 / 你填写」 | ✅ E2E |
| 6 | 助手角色按领域（法律→刑事辩护等）生成专业设定，system prompt 无「扮演」话术 | ✅ 断言 |
| 7 | 7 套内置世界观（现代都市/古代宫廷/校园日常/赛博朋克/ABO/斗破苍穹/无） | ✅ |
| 8 | 自定义世界观支持 AI 补全 | ✅ |
| 9 | 创建角色 Step4 可切换任意 API，生成走所选 API | ✅ E2E |
| 10 | 草稿持久化、绝不自动保存、杀进程可恢复 | ✅ E2E |
| 11 | 「让 AI 改」产生新版本，可切回旧版回滚 | ✅ E2E |
| 12 | 改稿固定使用引导 API，预览页无 API 入口 | ✅ E2E |
| 13 | AI 补全失败有重试 1 次 + 手动填写兜底 | ✅ E2E |
| 14 | 错误气泡「这是什么意思？」打开带上下文的帮助抽屉 + FAQ 兜底 | ✅ E2E |
| 15 | 引导会话独立存储，不进入聊天列表 | ✅ E2E |
| 16 | 从启动到开始聊天 ≤10 步 | ✅ |
| 17 | 流式输出、停止保留内容、可重试 | ✅ E2E |
| 18 | 聊天记录/角色/API 重启后仍在 | ✅ E2E |
| 19 | 无本地推理（无 llama/gguf 代码或依赖） | ✅ 检索 |
| 20 | 断网可看历史，发送给出明确中文错误 | ✅ E2E |
| 21 | 1000 条消息会话只渲染最近约 40 条，打开 ~20ms | ✅ E2E |
| 22 | 会话内切换 API/模型即时生效并落库 | ✅ |
| 23 | 悬浮球显示/拖动吸附/位置记忆/设置开关 | ✅ |
| 24 | 扇形 3~4 项快捷，可点步骤直达目标控件 | ✅ E2E |
| 25 | 「怎么走」发起前附带当前页上下文（步骤/已填/缺失/错误） | ✅ |
| 26 | 键盘弹起/输入聚焦时小球让位，不挡 Tab 与输入框 | ✅ |
| 27 | 上下文绝不含 API Key / 聊天正文 | ✅ E2E |

## 5. 验证结果

在无头 Chrome 实例（390×844 @2x，移动端 UA）上，连本地静态服务器逐项跑通：

| 脚本 | 覆盖 | 结果 |
| --- | --- | --- |
| `scripts/audit.js` | 首次引导、4 Tab、6 个二级页、气泡挂载、控制台无错误 | 全部通过 |
| `scripts/e2e-onboarding.js` | 6 步引导全流程 + 错误 Key + 不写库 + 重启免引导 | 26/26 |
| `scripts/e2e-character.js` | 5 步创建向导 + 校验拦截 + 生成中实时输出/停止/继续 + 失败兜底 + 保存落库 + 自动开聊 | 28/28 |
| `scripts/e2e-chat.js` | 历史渲染、流式、停止、落库、重新生成多版本 | 16/16 |
| `scripts/e2e-guide.js` | 气泡上下文、扇形菜单、怎么走步骤、focus/navigate、光标高亮、纯文本兜底 | 18/18 |
| `scripts/e2e-greetings.js` | 问候语首选/备选/空对话、换开场白、新会话默认 | 26/26 |
| `scripts/e2e-saves.js` | 存档/读档/以存档开新对话/重命名 | 7/7 |
| `scripts/e2e-import.js` | .md/DS 聊天记录/聊天截图人格导入、清晰度、长截图切段、失败反馈 | 28/28 |
| `scripts/e2e-log.js` | 运行日志记录/捕获/持久化/查看/清空 | 10/10 |
| `scripts/e2e-scenes.js` | 场景多条/可为空/会话选场景/切场景/提示词注入 | 14/14 |
| `scripts/e2e-v130.js` | 聊天样式/背景/头像、角色性别、角色级上帝模式、独立图片库 | 16/16 |
| `scripts/e2e-acceptance.js` | AI 补全成功路径、草稿恢复、改稿回滚、助手 prompt、1000 条性能、断网、错误帮助、引导会话隔离 | 32/32 |
| `scripts/e2e-layout.js` | 按钮自适应（320/390 等宽、无溢出）、设置页与创建向导可滚动、长图卡片与滚动预览 | 14/14 |
| `scripts/e2e-media.js`（v1.1.0 新增） | 角色图片库增删/预览/菜单、聊天发图片与文件附件并落库、assistant 发图 `[[img:ID]]`、动作斜体 `*…*`、上帝模式开关与 system prompt、帮助抽屉发图→加入图片库 | 46/46 |

截图位于 `ai-chat-app/build/shots/`（浅色/暗色/AMOLED、聊天/角色/引导气泡/错误帮助等）。

### 5.1 Android 设备端验证（API 33 / Android 13 模拟器）

> **v1.3.3 验证说明**：本版改前端图片选择参数与导入反馈，并给原生 pickImage 增加 maxSide/quality 参数、调整截图解码采样；已通过浏览器全量 E2E 与 e2e-import 18 项。按用户要求避免再次占用大量内存启动模拟器，未重复设备端自动化验证；若真机识图仍失败，请先确认补全模型支持图片输入（如 gpt-4o、qwen-vl 等），并尽量选择清晰原图。
>
> **v1.2.2 验证说明**：v1.2.2 仅改动前端（随机间隔上下限、到点决策、引导光标）与引导样式，已通过浏览器 E2E（`e2e-proactive` 43 项、`e2e-guide` 18 项）与全量回归验证，未再启动模拟器。
>
> **v1.2.0 设备端验证说明**：本版新增的原生通知代码（POST_NOTIFICATIONS、`ProactiveReceiver`、AlarmManager 排期）已随构建产物做静态校验（`aapt2 dump badging` 含权限、`aapt2 dump xmltree` 含 receiver、`zipalign`/`apksigner` 通过），主动消息的业务逻辑由浏览器 E2E（`e2e-proactive` 18 项、`e2e-greetings` 20 项）覆盖。按用户要求避免再次占用大量内存启动模拟器，本版未重复设备端自动化验证；建议真机首次开启「角色主动消息」时确认系统通知权限弹窗，若通知未出现请在系统设置中允许通知。

> **复验状态**：本版（1.1.1）构建已在 Windows 本机的 Android 13（API 33，x86_64）模拟器上完成安装、启动与设备端自动化验证（AEHD 2.2 加速驱动经用户授权后安装，emulator 37.2.13 + `system-images;android-33;google_apis;x86_64`）。设备端验证覆盖原生桥、Key 加密、流式回复、气泡、主题与返回键，并额外专项验证「null 修复」、v1.1.0 新增功能与 v1.1.1 流畅度修复（触摸 Tab 切换与「流式中点停止」响应）。

| 项 | 结果 |
| --- | --- |
| `scripts/device-e2e.js`（原生桥 app.info 返回 version=1.1.1 / secure.set+get / ui.toast / ui.statusBar；免引导进主界面；4 Tab 文案；聊天页历史；发消息收流式回复并落库；气泡扇面、上下文不含 Key/聊天正文；深色主题；角色/API/设置页；无未捕获异常） | **17/17** |
| `scripts/device-null.js`（设备端 null 回归：mock SSE 的 `delta.content` 混入 JSON null / reasoning_content null，校验桥接层增量、UI 气泡与落库消息均不含 "null"） | **3/3** |
| `scripts/device-media-smoke.js`（角色图片库写入、动作斜体渲染、角色发图 `[[img:ID]]` 渲染为图片且不泄漏标记、上帝模式 system prompt 注入与否） | **7/7** |
| v1.1.1 触摸响应实测（CDP `Input.dispatchTouchEvent`，设备视口 393×778 @dpr 2.75） | 4 个 Tab 切换 103–360ms（含测试轮询开销）；发送消息 350ms 进入流式；**流式生成中点「停止」357ms 内响应**，不再出现「点好几遍没反应」 |
| 系统返回键 | 二级页返回 = 弹栈（depth 2→1，不退出）；Tab 根返回 = 退出 App |
| 发布包安装启动 | 通过，`adb logcat` 无 FATAL/崩溃，界面与截图正常 |
| Key 加密存储 | `run-as` 被拒（发布包不可调试），Key 仅存 SharedPreferences 密文 |

设备截图位于 `ai-chat-app/build/device/`：`10-main-chat-list.png`、`11-chat.png`、`12-chat-reply.png`（mock SSE 流式回复「你好，这是设备端测试回复。」，含 8 tokens 用量）、`13-bubble-fan.png`、`14-chat-dark.png`、`15-settings-area.png`、`20-null-regression.png`、`21-media-god.png`（v1.1.0：角色斜体动作 + 角色发图 + 图片名）、`result.json`。设备测试用 mock SSE 服务通过 `adb reverse tcp:8899 tcp:8899` 暴露到设备 `127.0.0.1:8899`（脚本：`scripts/mock-sse-server.js`、`scripts/device-e2e.js`、`scripts/device-null.js`、`scripts/device-media-smoke.js`）。

> 说明：个别模拟器 ROM（本次 JellyDroid API33 镜像）的 AssetManager 对 `assets/` 子目录返回反斜杠路径，`serveAsset` 已内置 `/`→`\` 双分隔符兜底并在该镜像上验证；标准 Android 设备走正常正斜杠路径，不受影响。

> **v1.3.0 验证说明**：v1.3.0 为纯前端改动（聊天外观、性别、角色级上帝模式、独立图片库、存档、世界观滚动修复），原生壳与权限未变，未再次启动高内存 Android 模拟器；已通过 11 个浏览器 E2E 脚本串行全量回归（含新增 `e2e-v130` 16 项与 `e2e-saves` 7 项），并对发布包做签名 / 对齐 / badging / assets 完整性校验。

### 5.2 「一串 null」修复的验证方式

用三层独立验证覆盖原生、设备与前端交互：

1. **设备端真机回归**（`scripts/device-null.js`，Android 13 模拟器）：mock SSE 服务在 `delta.content` 中混入 JSON `null` 并附带 `reasoning_content:null`，设备上运行结果——桥接层累计增量「你好，这是设备端测试回复。」无 "null"，聊天 UI 气泡与落库消息同样无 "null"（3/3 通过，截图 `build/device/20-null-regression.png`）；`scripts/device-e2e.js` 的聊天流式用例（`build/device/12-chat-reply.png`）同样基于该 mock SSE。
2. **原生层 JVM 单测**（`scripts/jvm-null/`）：`make-test.js` 从 `android/src/com/aichat/client/Net.java` 原样提取 `jstr()` / `extractText()`，用桌面版 `org.json`（`json-20240303`）编译运行，13 项断言全部通过——`{"delta":{"content":null}}`、`message.content:null`、`text:null` 均返回空串；`reasoning_content` 被忽略；null 增量拼接后正文不含 "null"。
3. **前端 E2E 回归**（`scripts/e2e-acceptance.js`）：mock 流式先吐 null/undefined/空串再吐正文，断言累计文本不含 "null" 且正常完成（32/32 通过）。

## 6. 已知限制

- **α测试 10.01.1114（以及 v1.5.0）的 APK 未做真机/模拟器安装验证**：本机 Android 模拟器（emulator 37.2.13 + AEHD）在 netsim 启动阶段崩溃（exit `0x40000015`），无法启动设备；本版以 7 套无头 Chrome E2E + `javac`/`node --check` + APK 签名/对齐/资产校验为准，真机行为待用户安装后反馈。
- 浏览器/E2E 使用 mock 网络层验证交互与数据流；**真实第三方 API 服务（OpenAI/DeepSeek 等）未用真实 Key 做线上联调**，需要用户填入自己的 Key 后使用「测试连接」验证。原生桥（Key 加密存储、流式回复、系统返回键、状态栏、Toast）已在本版构建的 Android 13 模拟器上验证（见 5.1），其中网络请求同样走真实 Java 桥与真实 SSE 解析（对本地 mock SSE 服务）。
- 图片选择（头像 / 角色图片库 / 聊天附件）走 Android 系统选择器（`ui.pickImage` / `file.import`），浏览器 E2E 用测试钩子（`window.__AICHAT_MOCK_IMAGE__` / `__AICHAT_MOCK_FILE__`）覆盖了「选到图之后」的全部逻辑，**原生系统选择器的真实点击未做自动化**；真机上首次使用需授权访问相册/文件。
- 图片以 base64 存储，单角色 60 张、聊天附件随消息保存，会占用应用私有存储；导入备份不包含图片库与聊天附件（仅含数据表字段，图片随表导出，体积会变大，谨慎使用）。
- 参考图/多模态发送依赖所选 API 支持图片输入（`image_url`）；已知纯文本模型会先预检降级为文本发送，接口返回图片相关错误时也会自动以纯文本重试一次并提示。
- 签名同时输出 v1/v2/v3 方案（minSdk 26 设备校验 v2/v3，v1 保留兼容 Android 6 及更旧设备/部分加固环境）；`apksigner verify --min-sdk-version 21` 可看到三种方案全为 true。
- 聊天页未实现「右滑打开角色抽屉」手势（避免与系统返回手势冲突），入口在角色名/顶部菜单。
- 「生成中」为内存态标记，进程被杀后由列表加载时纠正。
- 引导助手在未配置引导 API 时使用静态 FAQ 兜底；「怎么走」的 AI 解析结果依赖模型输出 JSON，解析失败会降级为原文展示。

## 7. 重新构建

```powershell
cd ai-chat-app
$env:AICHAT_KS_PASS = '<签名口令>'   # 仅环境变量，不写入仓库/命令行/日志
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts\build.ps1 -Clean
```

要求：JDK 17+、`tools/android-sdk`（build-tools 34.0.0 + platform android-34，可用 `scripts/setup-sdk.ps1` 安装）。版本号唯一来源是 `android/AndroidManifest.xml`，脚本自动解析并生成输出名；密钥库缺失时脚本会直接报错（仅显式 `-BootstrapKeystore` 才生成新证书，会改变签名）；签名口令只从 `AICHAT_KS_PASS` 环境变量读取，签名后自动执行 `apksigner verify` 与 `zipalign -c` 校验。输出 `build/AI-Chat-<Manifest 版本>.apk`（本版即 `build/AI-Chat-10.01.1114.apk`）。

调试构建（开启 `android:debuggable` 与 WebView DevTools，便于 `scripts/device-e2e.js` 联调）：

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts\build.ps1 -DebugMode
# 输出 build/AI-Chat-10.01.1114-debug.apk
adb install -r build\AI-Chat-10.01.1114-debug.apk
adb forward tcp:9333 localabstract:webview_devtools_remote_<app pid>
node scripts\device-e2e.js 9333
```

设备端返回键验证：`node scripts\device-back-test.js 9333 push` → `adb shell input keyevent 4` → `node scripts\device-back-test.js 9333 check`。





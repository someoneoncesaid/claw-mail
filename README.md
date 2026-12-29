# Claw Mail

一个基于 **Node.js + Electron** 的简洁邮件阅读客户端，通过本机 `mail-cli` 访问 Claw 邮箱。无需在应用里填写 API Key。

## 运行

开发环境需要 Node.js **22.12 或更新版本**。首次启动可能需要下载 Electron 运行时。

```sh
npm install
npm start
```

`npm start` 会先用 Vite 构建 `renderer/dist`，再启动 Electron。修改渲染层源码后需要重新执行；`npm run build:renderer` 只构建界面。

首次启动进入演示邮箱，可以直接体验三栏阅读界面。左下角「邮箱连接设置」可以切换到真实邮箱。

界面使用 [`@oncesaid/ui`](https://someoneoncesaid.github.io/ui/) 与 `@oncesaid/filter-bar` 组件库（基于 ui-sdk 的 React 组件）构建，主题 token、表单、弹层、分页、提示与工作区外壳均来自该组件库。开发期间 `package.json` 中的这两个包通过 `file:` 指向本机 `../vercel-ui-theme/packages/`，发布前改回注册表版本即可。

## 连接真实邮箱

先安装你提供的 Claw 官方 CLI，并在终端完成认证：

```sh
npm install -g @clawemail/mail-cli
mail-cli auth apikey set <你的_API_Key>
mail-cli auth login --user your-agent@claw.163.com
mail-cli --json folder list
```

使用独立 profile 时，登录命令和应用设置需使用相同的名称：

```sh
mail-cli --profile work auth login --user your-agent@claw.163.com
```

在应用「连接邮箱」里：

- 选择「真实邮箱」。
- Profile 留空使用 CLI 默认账户，或者填写已经登录的 profile。
- CLI 路径通常不需要填写；也可以选择 `mail-cli` 或原生 `mail-cli-binary` 的绝对路径。
- 点击「连接邮箱」，应用验证文件夹读取成功后才保存设置。

应用自动查找 `~/.local/bin`、Homebrew 常见安装位置和 `PATH`。对于 npm 的 Node 启动脚本，优先使用同目录的 Claw 原生二进制；否则通过 Electron 自带的 Node 运行，避免从 Finder 启动时找不到 Node。

## 已实现

- 三栏布局：文件夹、邮件列表、邮件阅读。
- 读取真实文件夹与未读数量。
- 每页 30 封，支持前后翻页与刷新。
- 当前文件夹内按主题、发件人、收件人搜索；搜索结果最多 500 条，并明确提示上限。
- 全部 / 未读筛选；手动标为已读或未读。打开正文不会主动调用 `mail mark`，底层服务自身的阅读行为以服务端为准。
- HTML 排版和纯文本切换，兼容 Claw 返回的 MIME 正文对象。
- 显示 CLI 返回的附件，使用系统保存对话框下载。
- 内置演示邮箱；演示邮件与状态只保存在当前进程内存中。
- 连接配置保存在 Electron `userData/connection.json`，只包含模式、CLI 路径和 profile；认证凭据仍由 CLI 管理，不缓存真实邮件正文。

已提供可自定义模板的自动回复；暂未实现自由写信、手动线程回复、删除、移动和 WebSocket 实时推送。

快捷键：`⌘/Ctrl + F` 聚焦搜索，回车执行；`⌘/Ctrl + R` 刷新邮件。

## 安全边界

渲染进程关闭 Node 集成，启用 context isolation 和 sandbox。预加载脚本只提供固定的邮件操作；主进程校验 IPC 来源和参数，通过参数数组调用 CLI，不使用 shell 拼接。

邮件 HTML 经 DOMPurify 清理后显示在独立的 sandbox iframe 中。脚本、表单、外链跳转、远程图片和远程网络请求被禁用；内嵌的 PNG / JPEG / GIF / WebP data 图片可以显示。正文中的链接目前仅作为文字展示。

## 验证和打包

```sh
npm run check
npm test
npm run test:ui        # Electron 界面与安全边界测试，使用临时用户数据目录
npm run test:ui:live   # 另外只读验证本机默认账户；需要已认证的 mail-cli 和网络
npm run pack          # 生成当前平台可运行目录，macOS 输出 release/mac-arm64/Claw Mail.app
npm run dist          # 构建 macOS、Windows、Linux 三端安装包，输出到 release/
npm run dist:mac      # 仅构建 macOS：dmg / zip，arm64 与 x64
npm run dist:win      # 仅构建 Windows：NSIS 安装包，x64
npm run dist:linux    # 仅构建 Linux：AppImage，x86_64
npm run downloads     # 运行 dist，并把三端安装包复制到 docs/downloads 供介绍页下载
```

三端安装包命名由 `build.artifactName` 统一为 `Claw-Mail-<version>-<os>-<arch>.<ext>`。已在 macOS 上交叉构建并验证可生成 `Claw-Mail-0.2.3-mac-arm64.dmg`、`Claw-Mail-0.2.3-mac-x64.dmg`、`Claw-Mail-0.2.3-win-x64.exe` 和 `Claw-Mail-0.2.3-linux-x86_64.AppImage`。

界面测试会生成 `preview.png`（仅演示邮件）。测试不会在真实邮箱调用标记、发送或移动操作。测试使用临时配置，退出后清理，不覆盖日常连接设置。

打包不配置签名或公证；对外分发前需配置开发者签名、公证和正式图标。macOS 未签名应用首次打开可能需要在「系统设置 → 隐私与安全性」中允许；Windows 安装时可能出现 SmartScreen 提示。Windows / Linux 产物可在 macOS 上交叉构建，但在目标系统上仍需实际安装验证。邮件下载使用 CLI 自身的网络，和 Electron 阅读界面的网络隔离规则互不影响。

## 介绍页

`docs/` 是纯静态的 Claw Mail 介绍页，不需要构建步骤。本地预览可运行 `python3 -m http.server 8000 --directory docs`，然后打开 `http://localhost:8000/`。页面中的「下载」区块链接到 `docs/downloads/`；运行 `npm run downloads` 会生成安装包与 `manifest.json`，页面会自动显示版本号和文件大小。

安装包本体发布在 GitHub Releases（`v<version>` 标签），单个约 115–128 MB，超过 GitHub 单文件限制，因此不进入 Git 历史。`docs/downloads/` 仅保留 `manifest.json`（版本、大小、SHA256 与 Release 下载地址），页面在非本机环境会自动使用 Release 链接；本机预览时 `npm run downloads` 复制的安装包可直接下载。发布新版本时运行 `npm run downloads`，把 `release/` 中的安装包上传到对应 Release，并提交更新后的 `docs/downloads/manifest.json` 与页面版本链接即可。

## 代码入口

```text
electron/main.cjs        窗口、IPC 校验、设置、附件保存对话框
electron/preload.cjs     固定的渲染进程 API
electron/cli.cjs         mail-cli 查找、执行和命令映射
electron/normalize.cjs   真实 CLI JSON 格式归一化
electron/demo.cjs        内存演示邮箱
renderer/index.html      Vite 页面入口与 CSP
renderer/src/main.jsx    React 入口、agent bridge
renderer/src/App.jsx     邮件状态、加载与页面编排
renderer/src/components/ 侧栏、邮件列表、阅读器、设置与自动回复对话框
renderer/src/app.css     基于组件库 token 的布局与自定义样式
renderer/src/mail-html.js 发件人/日期格式化与邮件 HTML 清理
vite.config.mjs          渲染层构建配置（IIFE 单文件，适配 file://）
test/mail.test.cjs       核心协议与错误处理测试
scripts/smoke.cjs        Electron 桌面交互与安全验证
docs/                    Claw Mail 静态介绍页（Pages 站点）
```

需要使用独立配置目录时，可在启动前设置 `CLAW_MAIL_DATA_DIR` 为绝对路径。

## 自动回复

点击左下角「自动回复」打开设置。回复主题、正文和 HTML 模板都可以在界面中修改，右侧会实时预览最终邮件。模板使用 `{{subject}}` 和 `{{body}}` 两个占位符：主题与正文都会自动转义，正文按空行分段。默认模板是无品牌署名、无图片、无附件的简洁白底样式。

1. 先在演示邮箱体验：开启开关 → 保存并开启 → 模拟一封新来信。
2. 在记录中查看「演示已回复」，关闭设置后可到「已发送」阅读生成的邮件。重复模拟会显示 24 小时冷却跳过记录。演示不会发送真实邮件。
3. 连接真实邮箱后，填写当前邮箱的完整地址，确认主题、正文、模板和预览，再打开开关并保存。首次安装默认关闭，切换连接也会关闭。
4. 可选择 30 秒、1 分钟、2 分钟或 5 分钟检查一次；「立即检查」使用已经保存的设置。
5. 点击「立即关闭」停止后续自动发送。已交给 CLI 的当前发送可能已经完成，需要以已发送文件夹为准。

只监听收件箱，只处理启用时间之后、能解析时间、带有效邮件头且直接寄送给所填邮箱（To / Cc）的邮件。旧邮件即使未读也不补回；密送邮件、未知时间或无法确认来源的邮件会跳过。同一封邮件记录持久化，重启不会重复发送；同一发件人或 Reply-To 地址 24 小时内最多处理一次回复。

自动邮件、退信、订阅、系统免回复地址和自己的邮件会跳过。每轮最多扫描最近 500 封，每轮最多发送 10 封；大量积压超过扫描窗口时可能不会全部处理。超时或中断后的发送结果标为待确认，不会自动重试，请人工核对已发送文件夹。

应用运行时检查；macOS 关闭窗口后应用仍可留在 Dock 运行，完全退出（⌘Q）后停止。再次启动会恢复此前已开启的配置，检查启用以来最近 500 封，包含应用退出期间收到的符合规则的邮件。

规则、每封邮件的处理标识、冷却时间及最近 200 条记录保存在 `userData/auto-reply.json`（界面显示当前连接最近 60 条）。记录包含收件地址、原邮件主题和处理结果，不保存原邮件正文。请保留此文件以维持去重；文件损坏会停止自动回复，不会清空后继续发送。

当前 CLI 的 `compose send` 没有自定义自动邮件头或 In-Reply-To / References 参数，因此发送的是主题带 `[自动回复]` 的独立确认邮件，不能保证合并到原邮件会话。

真实发送未用于自动化测试。测试覆盖的是相同 CLI 适配器的参数、临时 HTML 文件，以及演示邮箱中的完整发送流程。

### 0.2.1 旧版附件路径修复

若旧版本记录明确包含已移除的二维码附件 `FILE_NOT_FOUND` 打包路径错误，启动时会将该记录修正为发送失败，并仅在时间匹配时解除该回复地址由此次失败产生的冷却。原邮件处理标识仍保留，不自动重发；可以发送新的测试来信。真正超时或未知送达结果的记录不会解除保护。当前默认模板不再包含二维码或附件。

```sh
npm run test:packaged-send
```

此回归检查会启动打包应用，从 `app.asar` 读取默认模板后，通过独立操作系统进程读取实际传给 CLI 的临时正文并核对内容与清理结果。检查不发送邮件。

### 0.2.2 立即检查与明确失败的手动重试

「立即检查」会使用已保存的设置检查新邮件，并重试同一邮件此前**明确未发出**的准备失败（包括旧版附件路径错误）。定时轮询仍不重试处理过的邮件。每次尝试有独立标识；若手动重试出现网络超时或送达不明，后续点击也不会绕过去重再次发送。已发送、普通跳过和送达结果不明的邮件均不重发。

手动重试仍要求自动回复已开启、邮件时间在启用后、当前收件人和安全规则匹配、没有其他有效的发件人冷却。点击发生在定时检查期间时，会等本轮完成后再执行手动重试检查。界面显示本轮扫描、已回复、启用前、已处理和规则跳过等计数，避免只更新时间却没有解释。

## 应用图标

图标使用 Kubai Icons 的线性风格 `mail`（邮件）图标（24 网格、线宽 2）：暖纸色 `#F9F6EF` 圆角底，深珊瑚色 `#D2613F` 线条信封，无填充、渐变与投影。`assets/icon.svg` 为可编辑源文件（内嵌 Kubai 导出的 24 网格图标），`icon.png` 为 1024×1024 透明底图，另提供 macOS `icon.icns` 和 Windows `icon.ico`。打包配置与运行时 Dock / 窗口均已指定图标。

在 macOS 修改 SVG 后运行 `npm run icons:generate`，即可通过 Electron 渲染和系统工具重新生成各尺寸图标，再执行 `npm run pack` 打包。

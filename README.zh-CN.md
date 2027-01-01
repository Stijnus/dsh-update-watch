# dsh-update-watch

[English](./README.md) · [中文](./README.zh-CN.md)

[![npm](https://img.shields.io/npm/v/dsh-update-watch)](https://www.npmjs.com/package/dsh-update-watch)
[![npm provenance](https://img.shields.io/badge/npm%20provenance-SLSA%20v1-brightgreen)](https://www.npmjs.com/package/dsh-update-watch)
[![test](https://github.com/Stijnus/dsh-update-watch/actions/workflows/test.yml/badge.svg)](https://github.com/Stijnus/dsh-update-watch/actions/workflows/test.yml)
[![license](https://img.shields.io/npm/l/dsh-update-watch)](LICENSE)
[![topic](https://img.shields.io/badge/topic-dsh--plugin-blue)](https://github.com/topics/dsh-plugin)

为 **DeepSeek Harness** 插件提供后台更新检查，并通过浮动提示提供 **更新**、**全部更新**、实时进度、构建脚本授权、持久忽略和提示隐藏后的右下角小更新图标。桌面端还会同步显示内置的 **DeepSeek Harness 更新器** 状态。

**当前版本：[npm 最新版](https://www.npmjs.com/package/dsh-update-watch)** · [安装或更新](#安装) · [English](./README.md)

## 演示

![带插件更新和 Harness 更新器行的浮动 Update watch 提示](https://raw.githubusercontent.com/Stijnus/dsh-update-watch/main/docs/preview.svg)

<sub>浮动提示示意图：插件更新行带“更新”按钮，以及桌面端独有的 DeepSeek Harness 更新行。</sub>

## 快速开始

```sh
dsh plugin --profile web add dsh-update-watch
```

重启 Harness，或在 Web 界面刷新页面。Update Watch 会在启动后、按间隔、窗口重新获得焦点或恢复在线时，以及已安装插件变化后进行检查。发现新版本时，右下角会显示浮动提示。

## 功能

- **后台插件检查** — 启动后约 2.5 秒首次检查；默认每 10 分钟（可选 5/10/30/60 分钟）、窗口获得焦点或重新可见、恢复在线以及插件变化后检查。
- **浮动提示** — 列出每个插件当前版本与最新可安装版本。**更新** 会安装指定版本，并显示宿主步骤：检查 npm、移除旧版本、安装新版本，失败时恢复旧版本。
- **全部更新** — 逐个更新就绪的插件并报告成功数量。有错误或等待构建脚本授权的行会等待单独处理；失败会停止批次并保留该行供重试。
- **构建脚本授权** — 失败时列出待批准的脚本，并直接提供 **允许构建脚本并重试**。
- **清晰的结果** — 拒绝、移除失败、保留旧版本、恢复旧版本、恢复失败、待批准构建脚本、需要重启以及结果未知都有各自的提示。
- **忽略与更新图标** — **不再提示** 会记住当前版本，直到出现更新版本才重新提示；这些忽略在重新加载后仍有效。错误/授权行只在当前窗口隐藏，重新加载后会回来。提示隐藏或被忽略但仍有更新等待时，右下角会出现带数字的小更新图标，点击可重新打开提示。
- **桌面端 Harness 更新行** — 桌面端会在提示中同步显示 **DeepSeek Harness 更新**：可用版本、下载百分比、校验、安装、就绪、失败与暂停状态，以及当前渠道（正式版 / 开发版 / 每日构建）。同一行也会出现在 **设置 → 通用 → 版本与更新**。**打开更新器** 打开桌面更新器对话框；Update Watch 不会自行下载或安装 Harness。空闲和检查中状态默认隐藏，可用调试开关显示。
- **正式版渠道兼容性检查** — 每个已启用的配置插件都会按 `engines.dsh`（或 DSH 对等依赖范围）对照正式版渠道当前发布的构建检查，而不只检查正在运行的开发版构建。**设置 → 通用 → 版本与更新** 会显示所有已启用插件是否支持当前正式版，并提供 **重新检查**。只有候选版本已发布的清单同样接受该正式版时才会提供插件更新；无法验证的候选仍会保留。
- **切换渠道前警告** — 桌面端 Update Watch 的 **更新渠道** 行会替换内置选择器，并在保存变更前检查目标渠道的构建。若已选插件拒绝该构建，会在确认框中列出插件及其未满足的要求；**仍然切换** 继续，**取消** 保持渠道不变。无法读取更新源或配置时也会先弹出确认，不会静默切换。Nightly 仍需通过点击当前版本五次解锁后才会出现。
- **通知设置** — 可分别开关浮动提示、隐藏时的小更新图标，以及调试用的空闲/检查中 Harness 状态。所有设置都保存在 `localStorage`。
- **插件页** — Update Watch 自己的插件页新增 **设置** 标签，复用与 设置 → 通用 → 版本与更新 相同的后台检查和通知设置；右侧版本栏中的 **最新发布** 卡片显示 npm 状态、**重新检查**、上次检查时间和最新版本。卡片只链接到发布页，不会为本地链接副本提供替换动作。
- **中英文界面** — 所有提示均有中英文版本，并提供显示元数据、图标和功能示意图。

## 安装

需要 DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0`、Node `>=22.18.0`，支持 Web 或桌面端。

### 通过插件页安装

打开 **插件 → 安装插件**，输入 `dsh-update-watch` 并安装。如未启用，请在 **插件** 页打开 **更新监视**。

### 通过 CLI 安装

```sh
dsh plugin --profile <name> add dsh-update-watch
```

将 `<name>` 替换为你的配置名（`web` 或其他配置）。此包依赖 `semver` 进行 DSH 版本范围匹配。

### 本地目录

在 **插件 → 安装插件 → 绝对本地目录** 选择目录，或使用 `plugin_manager` 的 `install_bundle`（`target` 为目录路径）。应用打开期间，客户端改动通过 Client HMR 自动重载。

## 使用

### 更新插件

提示中的每一行显示插件标题（或包名）、当前版本和最新可安装版本。点击 **更新** 安装该版本。更新期间该行会显示宿主当前步骤（检查、移除、安装、恢复），并且提示在完成前禁止忽略。

当有多个就绪更新时会出现 **全部更新**；它逐个处理并在第一个失败处停止，把错误保留在对应行。

### 构建脚本与失败

当 pnpm 拦截构建脚本时，失败行会列出脚本名并提供 **允许构建脚本并重试**。失败时会保留或恢复旧版本并说明结果；如果恢复本身失败，会提示插件可能已被卸载并链接到 **打开插件页**。需要重启的结果会保持显示直到被忽略。

### 忽略与重新打开

**不再提示** 会记住当前就绪版本，直到该插件出现更新版本。提示隐藏或被忽略但仍有更新等待时，右下角会显示小更新图标，点击即可重新打开提示。错误或授权行在重新加载后会重新出现，避免丢失提示。

### 桌面端 Harness 更新

桌面端由内置更新器负责检查、下载和安装。Update Watch 会在提示以及 **设置 → 通用 → 版本与更新** 中同步其状态：**打开更新器** 调用桌面更新器对话框，并显示当前渠道（正式版 / 开发版 / 每日构建）。同一区域的 **更新渠道** 行由 Update Watch 以更低的列表插槽优先级覆盖内置行：选择器调用同一个桌面 `channels` 桥，并在切换前执行下面所述的正式版兼容性预检。空闲和检查中状态默认隐藏，只有打开 **显示空闲/检查中的 Harness 状态** 调试开关后才显示。Web 没有桌面桥，因此不会出现这些行。

## 设置

打开 **设置 → 通用 → 版本与更新**，找到 Update Watch 的设置行：

- **显示空闲/检查中的 Harness 状态** — 调试选项：当 DeepSeek Harness 更新器处于空闲或检查状态时也显示其状态行（默认关闭）。
- **后台检查插件更新** — 开关自动检查（默认开启）。
- **检查频率** — 5、10、30 或 60 分钟（默认 10 分钟），立即生效。
- **包含预发布版本** — 当最新兼容预发布版本高于稳定版时提供该版本（默认关闭）。
- **显示浮动更新提示** — 关闭后仅通过小更新图标提示更新（默认开启）。
- **提示隐藏时显示小更新图标** — 提示隐藏或被忽略时保留右下角图标（默认开启）。
- **立即检查** — 即使关闭自动检查也立即向 npm 查询，并在下方显示结果。
- **已忽略的更新** — 有被忽略的更新时出现，可一键重新显示。

设置和持久忽略按浏览器来源保存在 `localStorage` 中；同源打开的窗口会同步变化。

### 插件页

打开 **插件 → 已安装 → 更新监视 → 设置**。此处显示同一套后台检查、检查频率、预发布版本、浮动提示、更新图标以及桌面端 Harness 状态设置。右侧版本栏在原生 **当前版本**、**代码来源** 和 **包名** 信息下方显示 **最新发布** 卡片，包含 npm 状态、**上次检查于 HH:MM**、**最新版本** 和 **重新检查** 按钮。**重新检查** 调用宿主路由 `GET /update-watch/version?refresh=1`；宿主会缓存成功结果五分钟，并依次查询 `https://registry.npmjs.org` 与 `https://registry.npmmirror.com`。卡片显示已是最新版本、有新版本、领先于 npm 版本、尚未发布到 npm 或无法检查更新，并链接到 GitHub 发布页，不会为本地链接副本提供更新动作。主设置列中不会重复显示这张卡片。

## 工作原理

客户端通过宿主 `pluginManager` 读取已安装配置包，对所有宿主标记为 `update: 'registry'` 的包调用 `listVersions`，保留声明了 bundle、兼容当前 DSH 版本、未废弃且不是预发布（除非开启预发布选项）的最新版本。对每个候选版本（最多连续三个）还会经宿主路由 `/update-watch/compat/candidate` 读取已发布清单，并对照当前正式版构建检查其 `engines.dsh`/DSH 对等依赖；明确不兼容的候选会被跳过，无法验证的候选仍会提供。只有存在这样的版本时才显示提示。

单次检查最长 45 秒，页面卸载时中止；每个插件的查询有独立的 18 秒期限并在超时后取消。查询并发有上限且按插件隔离：网络失败或超时不会丢弃该插件已知的更新，也不会让整个检查失败。开始更新时会取消进行中的检查，旧的库存读数不会把刚刚更新的插件重新加回来。

更新使用与插件页相同的宿主操作 `updateBundle`，并传入列表来源注册表和请求 id，因此 `plugin-manager/update-state` 进度事件能到达对应行。忽略按插件名和版本保存。桌面端 Harness 行订阅 `dshDesktop.updates`（协议版本 1）：`status()` 和 `subscribe()` 提供更新器状态，可选的 `channels` 桥提供当前渠道，**打开更新器** 调用 `open()`。Update Watch 不会自行下载或安装 Harness；缺少桥或协议不匹配时该行不显示。

## 兼容性与限制

- 只检查从注册表以自身包名安装的配置包（`update: 'registry'`）。官方配置包，以及通过 link、路径、Git 提交或 tarball 安装的副本，都不会被内置更新器提供，因此这里也会跳过。
- 正式版渠道报告覆盖当前配置 `package.json` 中声明的已启用 bundle（`dsh.profile.bundles` 与 `dependencies`）。安装自带的官方 bundle 不检查，因为正式版安装会提供自己的副本。
- 正式版构建版本取自已安装桌面应用的 `app-update.yml` 更新源：宿主根据平台和架构读取 `stable-mac.yml`、`stable-linux*.yml` 或 `stable.yml`。纯 Web 配置没有桌面更新源，报告会显示兼容性不可用；选择器仅在桌面端出现。配置清单和更新源结果缓存五分钟（失败结果缓存 30 秒）。
- 切换前警告只是提醒：**仍然切换** 仍会保存所选渠道。它不会修改插件或授予兼容性豁免；内置的启动后兼容性检查仍是新运行时加载时的最终门槛。
- 检查只在 DeepSeek Harness 打开时运行；提示只出现在正在运行的 Web 或桌面页面中。只有点击 **更新** 或 **全部更新** 才会安装。
- 桌面端 Harness 更新行仅在桌面存在，并依赖预加载的协议 1 桥。它只同步宿主状态并打开对话框，不能选择产物、授权安装或绕过宿主确认。
- 宿主更新器显示的 **“Could not check for updates … this application has no packaged update source”** 来自已安装的 DeepSeek Harness 桌面构建，而不是 Update Watch；插件只能显示该状态，无法提供更新源。
- 设置、忽略和提示状态保存在浏览器本地（`localStorage` 键：`dsh-update-watch:settings:v1`、`dsh-update-watch:dismissed:v1`）。

## 隐私

Update Watch 通过宿主插件管理器向你配置的 npm 注册表查询已发布版本信息。打开 Update Watch 自己的插件页时，其版本卡片会通过宿主路由 `GET /update-watch/version` 向公共 npm 注册表查询 `dsh-update-watch` 的最新发布版本。兼容性预检向已安装 `app-update.yml` 中指定的更新源请求所选桌面渠道的元数据；候选检查将候选包名与确切版本发送给列出它的 npm 注册表。不会向其他位置发送插件路径、配置内容、会话数据或设备标识符。桌面端 Harness 行只读取本地预加载更新器状态并调用其 `open()`；插件本身没有分析或遥测，只写入上面两个 `localStorage` 键。

## 开发

`client.js` 是经 Harness 模块加载器加载的普通浏览器 JavaScript；`index.js` 是使包成为 bundle 的小型宿主入口，并回答 `GET /update-watch/version`、`GET /update-watch/compat` 与 `GET /update-watch/compat/candidate`；兼容性辅助模块位于 `lib/compatibility.js`，并使用 `semver` 运行时依赖。没有构建步骤。

```sh
npm test          # 语法检查和 node --test
npm run pack:check
```

测试会在沙箱中加载 `client.js`，用模拟插件管理器和模拟桌面更新器桥驱动共享控制器，渲染提示、更新图标和设置卡片，覆盖版本选择（含跳过不支持正式版的候选）、失败分类、部分查询失败、超时、持久化、通知设置、更新/批准/全部更新/需要注意的行流程、提示与设置中的 Harness 更新镜像、渠道行的正式版状态、阻止警告、取消/确认与无法验证的警告、忽略图标、文案和插槽注册。插件页测试覆盖复用的设置表单与摘要、右侧栏挂载与清理、所有版本状态、**重新检查** 刷新、中英文文案以及与其他 bundle 的隔离。宿主测试覆盖 semver 范围判定、配置 bundle 选择、更新源命名与解析、缓存、候选注册表回退以及三个仅所有者可用的 GET 路由。清单测试检查 bundle patch、导出、locale、详情示意图和元数据。

## 验证

1. 运行 `npm test` 和 `npm pack --dry-run`。
2. 将包安装到桌面端或 Web 配置，打开 **插件 → 已安装**，确认 **更新监视** 处于启用状态。
3. 打开 **设置 → 通用 → 版本与更新**，确认 Update Watch 设置行和 **立即检查** 存在。
4. 当 npm 上有更新的注册表插件版本时点击 **更新**，确认成功、需要重启或失败详情。如果桌面更新器报告状态，检查 **DeepSeek Harness 更新** 行和 **打开更新器**。
5. 在桌面端确认 **更新渠道** 行报告所有已启用插件是否支持当前正式版；在存在不兼容插件时切换到正式版应显示警告列表，**取消** 应保持已保存渠道不变。
6. 打开 **插件 → 更新监视 → 设置**，确认同一设置表单、右侧栏中的 **最新发布** 卡片以及 **重新检查**、上次检查时间和最新版本；点击 **重新检查** 确认时间更新。

### 端到端更新测试

`verify/e2e-update.cjs` 在**使用者配置**（从 npm 安装，而非 link）中通过无头 Chrome 驱动真实 Web 界面，完整验证已发布更新的路径，不使用任何 mock：

1. 在该配置中安装一个插件的旧版注册表副本，例如在 npm `latest` 为 `0.5.2` 时执行 `dsh plugin --profile web add dsh-workspace-status@0.5.1`，然后 `dsh web --port 3102` 启动并从日志复制带令牌的 URL。
2. 用配置目录、包名和目标版本运行脚本：

   ```sh
   node verify/e2e-update.cjs --url 'http://127.0.0.1:3102/?token=…' \
     --profile ~/.dsh/profiles/web --name dsh-workspace-status --to 0.5.2 \
     --from 0.5.1 --out .verification/e2e-update/report.json \
     --screenshots .verification/e2e-update
   ```

脚本会关闭 Preview 提示，等待更新提示中的 **Update <name> to <to>** 按钮，点击它，等待成功消息，并检查配置清单和已安装包。退出码 0 表示提示出现、更新安装完成且配置中为目标版本。需要 Google Chrome 和 `playwright-core`（从仓库解析，或通过 `--playwright-core <dir>` / `PLAYWRIGHT_CORE` 指定）；`--headed` 会显示浏览器窗口。`npm run test:e2e -- <args>` 运行同一脚本。

## 卸载

```sh
dsh plugin --profile <profile> remove dsh-update-watch
```

在桌面端也可在 **插件** 中移除配置包。提示、图标和设置行会随之消失；上面提到的两个 `localStorage` 键会在清除站点数据前保留。

## 更新日志

见 [CHANGELOG.md](https://github.com/Stijnus/dsh-update-watch/blob/main/CHANGELOG.md)。

## 贡献

欢迎提交 issue 和 pull request。报告问题时请包含 Harness 版本、插件版本、问题出现在提示/图标/设置行/桌面 Harness 镜像中的哪一部分，以及复现步骤；请勿包含会话内容。

## 更多 Stijnus 的 DSH 插件

安装方式相同：`dsh plugin add <name>`。

| 插件 | 功能 |
| --- | --- |
| [`dsh-composer-predictions`](https://github.com/Stijnus/dsh-composer-predictions) | 输入框 Tab 自动补全：回复后建议、草稿续写、候选切换。 |
| [`dsh-composer-snippets`](https://github.com/Stijnus/dsh-composer-snippets) | 可复用的提示词、命令和示例片段，从 `/` 菜单或触发词插入。 |
| [`dsh-prompt-rewrite`](https://github.com/Stijnus/dsh-prompt-optimizer) | 将草稿改写为结构化提示词，替换前可预览。 |
| [`dsh-workspace-studio`](https://github.com/Stijnus/dsh-workspace-studio) | 可折叠侧边栏分区、后台 AI 整理器和会话跨工作区移动。 |
| [`dsh-workspace-status`](https://github.com/Stijnus/dsh-workspace-status) | 工作区状态标记、已置顶会话区和仅置顶通知。 |
| [`dsh-skills-studio`](https://github.com/Stijnus/dsh-skills-studio) | 设置中的 Skills 页：查看注册表、安装、编辑和校验 `SKILL.md`。 |
| [`dsh-rev-eng`](https://github.com/Stijnus/dsh-rev-eng) | 用于逆向应用和构建原生 Mac 应用的 REA / BAMA 技能包。 |
| [`dsh-moodboard`](https://github.com/Stijnus/dsh-moodboard) | 视觉参考板和风格指南，生成或重设计 UI 前由代理读取。 |
| [`dsh-ds-kanban`](https://github.com/Stijnus/dsh-ds-kanban) | 基于会话、目标和子代理的实时看板。 |
| [`dsh-local-router`](https://github.com/Stijnus/dsh-local-router) | 本地优先的模型路由：默认云端，只有规则匹配时使用本地模型。 |

## 许可证

MIT

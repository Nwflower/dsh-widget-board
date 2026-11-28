# dsh-widget-board

[English](README.en.md)

DeepSeek Harness 的组件看板：一页可以拖动、缩放的卡片，每张卡片是一个小组件。组件由你或会话里的 agent 写成三份文件，也可以由其他插件提供。

**[在线演示](https://nwflower.github.io/dsh-widget-board/)** · [安装](#安装) · [写一个组件](#写一个组件) · [给插件提供方](#给插件提供方)

<p align="center">
  <img src="docs/images/board-light.png" alt="浅色下的组件看板" width="49%">
  <img src="docs/images/board-dark.png" alt="深色下的组件看板" width="49%">
</p>

<hr>

## 三份文件

`widget.json` 写名字与尺寸，加 `index.html`、`style.css`，需要脚本时加 `main.js`。内置组件、你自己写的、agent 生成的，都是这一种格式。写完文件，卡片出现在组件库里。

<hr>

## 一个沙箱

每次运行都在自己的沙箱 iframe 里：严格 CSP，没有网络与 cookie，与宿主只经 MessagePort 桥通信。授权绑在组件内容的哈希上，改一个字节就要重新点一次允许。

<hr>

## 几个入口

| 侧栏的「看板」 | 切换看板标签，拖动与整理卡片；第一次打开时已铺好默认看板 |
|---|---|
| 标签上的更多按钮 | 给这块看板改名或删掉它；右键标签是同一张菜单，不切换当前看板 |
| 排列模式 | 在自由布局与整齐行列之间切换；整齐行列按保存顺序逐行排，同排等高 |
| 加号菜单 | 新建卡片、添加组件、整理、刷新、切换排列；添加打开从底部上拉的组件库与市场面板 |
| 创建卡片与编辑内容 | 按模板新建便签、清单、链接组、日期倒计时、课程与待办或本地图片卡；卡片上的编辑按钮直接改内容 |
| 卡片齿轮 | 改组件的 props，填凭据，查看并授权数据源与权限 |
| 编辑组件源码 | 按需加载 CodeMirror；默认另存为用户组件并可应用到当前卡片，更新全部实例需要明确选择并核对版本 |
| 源码草稿与预览 | 保存、恢复和删除草稿；预览使用真实沙箱，动作、能力调用及通知不产生正式副作用 |
| 导出与导入 | 单组件导出为 `.dshw`（仅含组件源码与类型资源）；整块看板导出为 `.dshboard`（format2 为 gzip 压缩 JSON，含引用的本地图片、实例与组标识及排列元数据，勾选「带上数据」时保留正文与状态，导入先校验全部资源再建板，兼容读取 format1） |
| 会话工具与操作卡片 | agent 列出组件、写组件、放卡、推数据；`widget_show` 在回答里当场画一张，支持一键固定到右侧栏或弹出浮窗。在 DeepSeek Harness 0.2.3+ 中，开启个性化推荐后 agent 可在回答末尾附带操作卡片，用户确认后直接添加到看板 |
| 右侧栏固定与浮窗 | 在右侧栏引导页或会话面板、内联卡片与操作卡片上，可将任意看板小组件固定到右侧栏或以独立浮窗常驻，停靠状态随会话恢复 |
| 会话面板分栏 | 在对话侧边会话面板的「组件看板」分栏中速览当前看板小组件、查看卡片数、在右侧栏或浮窗中打开，并在面板收起时显示未读提醒圆点 |
| `widgetBoard` 服务 | 其他插件注册组件、数据源、动作、宿主能力与市场 |

<hr>

## 安装

要求 DeepSeek Harness `>= 0.2.3-alpha.3` 与 Node.js `^24.22.3 || >= 26.13.1`。

```sh
dsh plugin add dsh-widget-board
```

pnpm 拦下依赖的构建脚本时，按它提示的 `allowBuilds` 允许后重试。仓库里不带 `lib/`，从 GitHub 安装时需要包在安装时自己构建一次：`dsh plugin add github:Nwflower/dsh-widget-board`。

从本仓库开发：

```sh
npm install
npm run build
dsh plugin add <本仓库路径>
```

<hr>

## 写一个组件

在 `$DSH_HOME/widget-board/widgets/<id>/` 下建一个目录：

```text
widget.json     名字、尺寸、props、数据源、凭据
index.html      画面
style.css       样式，只用运行时套件的令牌
main.js         可选
samples.json    可选，每个尺寸族的样例
scripts         可选，按顺序排在 main.js 之前的额外脚本
vendor/         可选，随组件发布的第三方库（各自的许可照原样保留）
```

保存后宿主重读组件库，在线页面上的卡片换成新版本。

<hr>

### 盒子

看板给卡片定尺寸。运行时把内容盒归成两档：`data-box-width` 是 `narrow`、`regular`、`wide`，`data-box-height` 是 `short`、`regular`、`tall`，并给出 `--w-w`、`--w-h`、`--w-cols`。`defaultBox` 是加卡片时的默认盒子，`minBox` 是下限。

### 外观

间距与字号取 `--w-space-*`、`--w-type-*`；状态色取 `--w-tone-ok`、`--w-tone-warn`、`--w-tone-danger`、`--w-tone-idle`，配一行 `.w-sr` 读屏文字。布局原语是 `.w-frame`、`.w-actions`、`.w-scroll`，按档位隐藏用 `.w-hide-short`、`.w-hide-narrow`。

### 动效

翻面、磁吸、全息由运行时套件处理指针与键盘，组件只写画面。最外层加 `.t-flip-card` 与 `data-t-flip`，里面放 `.t-flip-card__inner`，两面各一个 `.t-flip-card__face`，背面再加 `.t-flip-card__back`；磁吸用 `.t-magnetic` 与 `data-t-magnetic`，全息用 `.t-holo` 与 `data-t-holo`。`flip-card`、`magnetic-card`、`holographic-card` 三个内置组件是可复制的示例。

### 数据与调用

`source` 写 `提供方:名字` 时点名插件注册的数据源；数据源声明了 `subscribe` 的，卡片可见时由它持续推数据，其余按 manifest 的 `refresh` 取。要按需再读一个源，把它写进 `sources`，用能力 `widget-board:data.read` 读，读回来的数据不改写卡片。`credentials` 让设置弹窗出现密钥输入框，值由宿主的凭据服务保存，组件读不到。在 manifest 里声明能力后经 `widget.call(id, args)` 调用，参数与结果按 JSON Schema 校验；参数可以整个省略，不声明参数的能力不传也行。握手时还带来 `widget.capabilityMetadata`：每一项能力的标题、说明、参数与结果 schema、权限，以及现在可不可用。内置组件「今日宜休」就是这么拿到的账号：「凭据」里填一个 `GITHUB_TOKEN`，卡上列出自己维护的仓库里还开着的 issue，用户名不用另填；点一行就在新标签页里打开那一条。

内置的「最近 Token 用量」卡绑定插件注册的 `widget-board:session.usage` 数据源：卡片可见时它先推一份当下的快照，之后每来一条带用量的会话事件再推一份，另有一条 10 秒的节奏；卡片离开视口就停，卡片自己也不计时。改它的 `scope` 会按新窗口退订重订。「今天」与「全部」把 dsh-usage 记下的历史用量与本插件启动之后的事件合在一起，标题旁标出「历史 dsh-usage」；dsh-usage 没装或读不出来时保留实时读数与空态，标成「历史未接入」或「历史不可用」，不拿零值冒充历史。「所选会话」不合并历史，标成「仅实时」。历史只给今天与全部的合计和四项分项，最近一次调用与走势始终来自实时事件：这段时间只有历史用量时，卡片照旧显示总量与分项，不显示最近一次调用。

组件自己不能导航，也不弹窗。要把链接开出去，用 `widget.open(url)` 交给包着它的页面，写在点击处理里；地址限 `http` 与 `https`。

本地图片以实例媒体引用保存：在「创建卡片」中选择图片模板，上传不超过 10MiB 的静态 PNG、JPEG 或 WebP，填写 alt、说明与焦点，宿主去除元数据并转换为受限 WebP。组件声明 `widget-board:media.read` 后可用 `await widget.readMedia('background', { signal })` 取得 Blob，创建的对象 URL 由组件在暂停、替换和卸载时释放。媒体整理通过人工调用 `POST api/widget-board/media/collect` 清除超过 24 小时、没有实例或有效上传 ticket 引用的资源。

内置的校园事务卡支持看板内提醒与 CSV/ICS 文件交换：新卡默认提前 24 小时与到期提醒，可改选仅到期、提前 1 或 72 小时或关闭，全天事项在事项时区 09:00 提醒；只在看板打开、卡片运行时每分钟检查，离屏暂停、恢复补查，退出 DSH 后停止，先保存去重记录再合并通知，保存失败会提示并停止该轮通知，多窗口可能分别提醒。展开管理界面的「CSV / ICS 文件交换」可选择 UTF-8 文件，确认字段映射、目标时区和重复项处理并支持逐行修正或跳过，单文件最多 2MiB、10000 个候选，单卡最多 100 项和 64KiB 状态；导出可筛选事项类型及完成状态，CSV 标准模板仅含演示数据，完整备份使用看板包。

<hr>

## 给插件提供方

宿主半边与浏览器半边各发布一个 cordis 服务 `widgetBoard`。两侧都报版本与功能清单：`service.apiVersion` 是主版本，`service.supportedApiVersions` 是旧入口接受的版本（2 与 3），`service.features` 与 `service.supports(name)` 说明这一侧现在有没有某一项。

新写的提供方走 `registerProvider({ apiVersion: 3, provider, features })`，拿回一个把手，组件目录、数据源、动作、能力与市场都经它挂上：

| 宿主侧把手 | 做什么 |
|---|---|
| `registerWidgets({ directory })` | 挂一个组件目录，读一次 |
| `registerDataSource()` | 挂数据源，卡片绑定后取数据 |
| `registerAction()` | 挂动作 |
| `registerCapability()` | 挂宿主能力，组件经 `widget.call` 调用 |
| `registerMarketProvider()` | 挂一个市场，交出条目与取包函数 |
| `dispose()` | 把这个提供方留下的全部注册一次撤下 |

浏览器侧的把手上是 `registerNativeWidget({ id, component })`，登记一个与组件库同 id 的 React 组件，对上之后由它渲染。子注册不写版本与提供方名，由把手注入。

既有提供方继续用 `registerWidgetType`、`registerDataSource`、`registerAction`、`registerCapability`、`registerMarketProvider`，注册时带版本 2 或 3 都行。同一侧同一个提供方包名只有一个活动把手，新旧入口不能混用；`dispose` 之后可以重新注册。

`features` 是用途声明，不改变这一侧提供什么：`capabilityMetadata`、`eventData`、`marketProvider`、`pushData` 四项按侧给出，缺的项按项降级。

新把手挂的组件目录、市场组件与原生组件的 id 必须写成 `<作者域>.<名字>`；本地组件与旧入口继续用扁平 id，已经装好的组件不改名。

一次读取、一次动作与一次能力调用最多等 15 秒（能力可以声明 1 到 25 秒），每个提供方同时 8 个调用，占满时立即返回错误而不排队。宿主按提供方记录注册数、失败、超时与现在是否可用，设置页的看板那一节列出这张表；卡片照自己的故障显示原因。

提供方跨包时取类型：

```ts
import type { WidgetBoardClientService } from 'dsh-widget-board/service'
```

`dsh-widget-board/provider` 是纯值 SDK，构造并校验注册要用的入参对象。运行时不值导入本插件、不加 `dsh.client.external`。插件停用或卸载时，它注册的组件、数据源、动作、能力、市场与授权一起撤下，已放着的卡片保留并显示不可用；装回来就恢复。

完整规则见 [docs/provider.md](docs/provider.md)。

<hr>

## 状态

开发中，0.1.6 已发布到 npm，现已全面跟进 DeepSeek Harness 0.2.3-alpha.3（升级至 React 19.3 客户端运行时，支持右侧栏固定与浮窗、会话面板分栏与自绘状态角标、回答下方操作卡片、新版侧栏行尾徽标、插件图标与双语元信息、同步配置、SQLite 会话持久化用量统计与只读工具并发执行）。独立组件库页面与组件版本历史回退仍在规划中。

## 许可

MIT

# AGENTS.md

`dsh-widget-board` 是 DeepSeek Harness 的组件看板插件：侧栏一个入口、中栏一页可拖拽缩放的卡片看板，卡片是小组件。组件由用户或会话里的 agent 编写，也可以由其他插件提供；同一个组件能放在看板上、内联在会话里、固定到右侧栏。插件只画在宿主交给它的表面上，不覆盖宿主的 DOM（D1）。

全局结构与跨模块不变量在 [ARCHITECTURE.md](ARCHITECTURE.md)。方向记在 [docs/adr/](docs/adr/README.md)，每页写背景、决定、后果与重审条件；改动触及哪条就先读哪条，代码注释引用的编号就是这些文件名。宿主接入面的核实记录在 [docs/host-surfaces.md](docs/host-surfaces.md)。实施次序与完成判据在 [docs/PLAN.md](docs/PLAN.md)，全部完成后删除该文件；动效组件那条支线的方案在 [docs/PLAN-motion.md](docs/PLAN-motion.md)，同为一次性文档。

## 写作规则

- 没有要求比较时，不用「不是 X 而是 Y」「用 X 代替 Y」这类对照句式。
- 方案一次想全、一次写完，不写成「先做一版再观察调整」。确实需要多个方案时，各自独立并列，不排成由保守到激进的档次。
- 搜索与排查中排除掉的结果不列举、不汇报。
- 回答不写开场白，不写总结。
- 代码标识保留英文原名，不自造缩写；描述具体操作用完整的动宾短语。
- 中文回答使用两个字以上的完整词语（崩溃、终止、判定、推断、抛出、挂起、卡死），不用单字缩写；「落地」「钉死」「对齐」「栈」这类行话禁用。

## 行为红线

- 需要的库直接导入，不用 try/catch 包住导入；新的例外在导入旁边写明理由（D11）。
- 不主动进入计划模式。
- 不用 Git 回滚代码。用户说「回滚」时，用编辑工具手工恢复到之前的状态。
- 不读写系统临时目录；中间产物放 `.debug/`（已被 gitignore）。
- 用户给出网页链接时，开工前读完全文；发现某个库用错时，先重读该链接全文。
- 不为避开依赖而重造轮子（D2）。
- 快速失败：错误在发生处抛出，不吞掉、不静默回退。只有隔离一处失败、或注释写明为何可以停在那里时才允许捕获（D11）。
- 不写 mock、假实现，不做只为让测试通过的变通。
- 用户随时可能撤回或修改你的改动：继续编辑一个文件前重新读它，基于最新状态工作，不把用户删掉的内容加回去。
- 用户中途问别的事，能答就立即回答，然后回到原任务，不留半截活。
- 修正文档或代码里的错误时，不留错误的痕迹。
- 每个功能实现并迭代到能用为止，不停在第一版让用户去试。
- 不在命令行内联长的多行脚本；脚本写进 `.debug/` 再运行。
- 新逻辑、文案、规则用编辑工具写。跨文件的机械变换（移动、改名、改路径、语法迁移）可以写脚本：脚本放 `.debug/`，事后整份读 diff 并通过检查；脚本不写新逻辑。
- 成熟的文件格式不手写解析器，用库或避免解析。zip 用 fflate，JSON Schema 用 Ajv。
- 以问号结尾的用户消息是问题：只回答问题，不附带更好的做法，不反问，不写「随时可以开始」。
- 用户指出错误后，从「那一处是错的」这个前提继续，不复述原因。
- 输出保持干净的终态：回复、代码、注释与提交说明不带早先错误或修正过程的痕迹。
- 冲突时的优先级：用户当前指令 > 仓库现有代码 > 本文件 > `docs/`。被当前指令推翻的约定是否写回文档，由用户决定。
- 会话期间不中断、不重启用户正在运行的 DSH 服务。需要宿主做验证时另起实例，使用 `.debug/` 下自己的 `DSH_HOME`，并在本会话内停掉自己启动的每个进程。

## 原则

- 结构性改动先读它触及的 ADR，不与之矛盾。推翻一个方向时先写取代它的 ADR，写明被取代的编号（D14）。
- 一项改动够格成为 ADR 的门槛见 D14：一次性的动作写进 `docs/changes/` 与提交说明，能由工具执行的规则写进 lint 或构建检查，ADR 只记录约束未来改动、且代码与测试承载不了的理由。编号永久有效，被取代的编号作废、不复用。
- 公开文档（双语 README、CHANGELOG）不出现决策编号。
- 本地调试脚本、截图与中间产物放 `.debug/`，不提交。草稿在任务结束时删除；值得保留的探针改写成 `packages/testing/` 里的场景（D13）。
- 组件编写格式是公开契约（D7）：内置组件与用户组件同一种格式，内置组件不享有用户组件拿不到的能力。

## 停止线

硬性停止：一触发就停，不先判断值不值得。

- 一个源文件接近 750 行：停止往里加功能，在它所在的目录内按职责提出拆分方案，等用户确认；确认之前该文件只修缺陷。
- 同一处宿主查询或同一种写法出现第二遍：停下，把它移进共享层（宿主访问放进 `packages/contracts` 登记的访问器）。
- 以上两条在 `scripts/` 的 lint 建立之后由检查执行（D2）。

## 约定

### 宿主接入

- 插件只通过宿主扩展点接入：插槽、服务、事件、路由（D1）。不写宿主选择器，不在插件自己的根节点之外查询文档。
- 宿主插槽名、服务名、事件名与它们读成的形状只在 `packages/contracts` 写一次（D1）。
- 宿主服务可能缺席时，用可选链与类型判断表达「没有这个服务」，并在界面或工具结果里给出可见的说法（D11）。

### 组件

- 一个组件一个目录：`widget.json`、`index.html`、`style.css`、可选的 `main.js`、`samples.json`，可选资源（D7）。新增内置组件只新增 `packages/widgets/<id>/`。
- 组件只经运行时的 `window.widget` 与外界交互；不联网，不访问父页面（D3）。
- 组件样式只用运行时套件的令牌与原语，时长、曲线、层级从令牌读（D10）。
- 每个尺寸族都要在 `samples.json` 里有样例；尺寸矩阵按它渲染（D13）。

### CSS

- 令牌只有一份来源：`packages/contracts/tokens.json`。外壳样式与运行时套件读同一份（D10）。
- 浅色与深色都要可读；视觉改动由用户在两种配色下核对。
- 外壳元素写语义属性 `data-dsh-widget-*`，供皮肤插件定位。

### 注释

注释只写读者保持代码正确所需要的东西：为什么写成这样、依赖的宿主契约、要紧的顺序、改了会坏什么。一到三行为常。不复述代码，不叙述改动过程，不记测量值与发布历史。有理由的方向写进 `docs/adr/`，注释引用编号（`D16`）。

### 临时工作树

- `.debug/` 下借主树 `node_modules`（目录链接）的临时工作树，用 `node scripts/worktree.mjs remove .debug/<名字>` 收掉：`git worktree remove` 在 Windows 上会跟着链接走，把链接指向的目录递归删掉，`node_modules` 那一跳删下去是主树自己的，再下一跳是 npm 工作区链接指向的 `packages/*`。删除工作树的命令只允许出现在这个脚本里，`scripts/lint.mjs` 盯着。

## 参考来源

- 宿主源码：全局安装的 `@deepseek-ai/dsh`，包在其 `node_modules/@deepseek-ai/` 下，类型声明在各包的 `lib/types/`。方案核实时的宿主版本是 0.2.3-alpha.3。
- 任务看板插件（面板注册、工具注册、扩展契约的先例）：上游 `https://github.com/zhu1090093659/dsh-web` 的 `packages/dsh-task-board`；本机有一份只读副本在 `D:\DSH\dsh-claude-style\.debug\dsh-web\packages\dsh-task-board`。
- 检查与工具脚本（lint、jscpd、verify、ADR 索引、changelog、AGENTS 命令表）照搬 `D:\DSH\dsh-claude-style\scripts\` 与 `packages/testing/`，按本仓库的包结构改写。
- 视觉参考：`https://transitions.dev/studio.html?id=cWqA5gXWQV9`，组件是 HTML、CSS、JS 三份文件，动效原语用类名声明，时长从根节点的 CSS 变量读。

## 命令

<!-- commands:start — 由 npm run agents 写出，不要手改 -->

| 命令 | 做什么 |
|---|---|
| `npm install` | 开发依赖：TypeScript、esbuild、jscpd、Vitest、Playwright 与 React 的类型；安装时 `prepare` 顺带构建一次 |
| `npm run build` | 写出宿主半边、浏览器半边、组件运行时与内置组件，类型检查是其中一步 |
| `npm run dev` | 构建读到的东西一改就重新构建 |
| `npm run host` | 一个装了本仓库的临时 dsh web 实例，以及它上面的一个浏览器页面 |
| `npm run demo` | 构建演示页：插件真实的看板加一个只读的浏览器端宿主，产物是一个可以直接放上静态托管的目录 |
| `npm run demo:check` | 演示页的验收：把 `npm run demo` 的产物放在静态服务器的子路径下，在浏览器里走一遍 |
| `npm run market` | 组件市场原型：索引校验、打包与 Pages 产物 |
| `npm run lint` | 不需要构建就能查的规则 |
| `npm test` | 单元层单独跑一遍，也就是云端任务跑它的方式：Vitest，node 环境 |
| `npm run smoke` | 在真实的临时宿主上走一遍插件自己的表面 |
| `npm run matrix` | 组件尺寸矩阵：在真实临时宿主里把每个组件放进代表性的盒子，检查排版 |
| `npm run docs:index` | 从各决策文件生成 docs/adr/README.md |
| `npm run docs:check` | 提交的 ADR 索引与决策文件不一致时失败；云端任务跑这一条 |
| `npm run changelog` | 把 docs/changes/ 里待发布的条目组装成 CHANGELOG.md 的 [Unreleased] 段 |
| `npm run changelog:check` | 提交的 `[Unreleased]` 段与 `docs/changes/` 不一致时失败；云端任务跑这一条 |
| `npm run agents` | 从 `package.json` 与每个脚本自己的头部写出这张表 |
| `npm run agents:check` | AGENTS.md 的命令表与 `package.json` 不一致时失败；云端任务跑这一条 |
| `npm run verify` | 测试的唯一入口 |

<!-- commands:end -->

## 改动流程

1. 改 `packages/*/src/` 与 `packages/widgets/`，不碰 `lib/`。
2. 构建，在真实宿主上看效果：浏览器验证先走宿主的浏览器工具（`browser_navigate`、`browser_snapshot`、`browser_screenshot`、`browser_console`、`browser_network`）；这些工具缺席时用 `packages/testing/` 里的场景；整轮判定与云端任务由 Playwright 跑（`npm run smoke`、`npm run demo:check`、`npm run matrix`）。测试只有一个入口（D13）。
3. 视觉改动由用户在浅色与深色下核对。
4. 同步文档：双语 README 一起改；行为变化在 `docs/changes/` 加一个文件，由脚本生成 CHANGELOG 的 `[Unreleased]` 段；方向变化按 D14 写成 ADR 并重新生成索引。

## Git 与发布

- 约定式提交前缀（`feat(scope):`、`fix(scope):`、`refactor(scope):`、`docs(scope):`、`chore(release):` …）；提交标题与正文用中文；一次提交一个逻辑改动，不提交 WIP，不夹带无关改动；移动与逻辑改动分开提交。
- 只有用户要求时才提交或推送。
- `lib/` 是构建产物，从不提交（D2）。

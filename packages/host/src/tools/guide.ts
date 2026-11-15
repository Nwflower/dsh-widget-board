/**
 * 虚拟 skill `widget-authoring` 的正文（D9）。
 *
 * 模型加载这条 skill 之后要能直接写出一个合格的组件：目录格式、manifest 的字段、运行时接口、盒子
 * 契约、套件里的类与令牌，以及几个容易踩空的地方。正文按 D7、D10、D16、D20 写，是这几条决定的
 * 面向作者的投影；决定本身不在这里改。
 */

/** 编写指南的正文。 */
export const WIDGET_AUTHORING_GUIDE = `# 写一个看板组件

看板上每张卡片是一个沙箱里的小组件：一个目录，三份文件。宿主按内容哈希给版本，改动之后自动重载。本节与其它任务无关，只在用户点名看板、卡片、组件，或要改的卡片已经在看板上时才用得到。

看板归用户所有：未经请求不新增、删除、重排卡片，也不改既有卡片的 props 或数据源、不向它推数据；改既有卡片之前先用 \`widget_board\` 读回现状，改完再读回确认，翻面组的两张卡共享一个组 id，移除任意一面会连同另一面一起移除。

## 工具都在工具表里

七个工具都已经在工具表里，直接调用即可，不需要先点名：

- \`widget_catalog\`：列组件库里的组件类型与它们的声明；读不出来的目录也列出来并写明原因。
- \`widget_define\`：写下或覆盖组件，写完自动重载并自检。
- \`widget_place\`：往看板放一张卡，或改一张卡的位置、大小、props 与数据源；放卡与改卡是同一个工具。
- \`widget_remove\`：移除一张卡；卡片属于翻面组时整组一起移除。
- \`widget_push\`：给一张卡推数据。
- \`widget_show\`：在回答里内联显示一个组件。
- \`widget_board\`：读看板上的卡片，拿到卡片 id。

换数据源之后卡片按那个源自己的方式取数据：提供方给它声明了 \`subscribe\` 的源，在卡片可见时持续推；其余按 manifest 的 \`refresh\`，省略时只在人按刷新或工具读时读一次。卡片离开视口就不再有数据，回来时重新开始。

\`widget_catalog\` 的 \`expose\` 参数仍然接受，但它只是记账：工具表不会因为点名而改变（会话中途改工具表会让前缀缓存整体作废，代价是整段提示重新计费）。

## 目录

\`\`\`
<id>/
  widget.json    必需
  index.html     必需，标记片段（不是整页）
  style.css      必需
  main.js        可选，组件的行为
  samples.json   可选，每个尺寸族的样例 props 与 data
  assets/        可选，图片与字体
\`\`\`

\`<id>\` 要匹配 \`^[a-z][a-z0-9-]{1,39}$\`。用户与 agent 写的组件放在 \`$DSH_HOME/widget-board/widgets/<id>/\`。

## widget.json

\`\`\`json
{
  "id": "my-widget",
  "title": { "zh": "我的组件", "en": "My widget" },
  "description": { "zh": "一句话", "en": "One line" },
  "author": "agent",
  "version": "0.1.0",
  "sizes": ["s", "m"],
  "props": { "type": "object", "properties": { "label": { "type": "string" } } },
  "data": { "type": "object", "required": ["n"], "properties": { "n": { "type": "number" } } },
  "source": "plugin-name:source-id",
  "credentials": [{ "ref": "DEEPSEEK_API_KEY", "label": { "zh": "DeepSeek 密钥", "en": "DeepSeek key" }, "required": true }],
  "capabilities": ["plugin-name:some-capability"],
  "actions": [{ "id": "plugin-name:action-id", "label": { "zh": "跑", "en": "Run" } }],
  "libs": ["marked"],
  "text": {
    "hint": { "zh": "提示", "en": "Hint" },
    "props.title.label": { "zh": "标题", "en": "Title" },
    "props.title.hint": { "zh": "显示在卡片上", "en": "Shown on the card" }
  },
  "minBox": { "w": 1, "h": 10 },
  "defaultBox": { "w": 1, "h": 22 }
}
\`\`\`

- \`sizes\`：\`s\`、\`m\`、\`l\`、\`wide\`、\`xl\`、\`hero\`、\`expanded\`、\`inline\`、\`rail\`。看板这一处只用到位置与盒子，尺寸族给会话内联与右侧栏用。
- \`props\`、\`data\` 与可选的 \`state\` 是 JSON Schema。\`data\` 用来校验数据源读回来的数据，不合格的不会写进卡片；创建卡片与编辑内容弹窗按 \`props\`、\`data\`、\`state\` 的 schema 生成表单。
- \`source\` 是默认数据源的名字；要别人装的插件提供，写 \`提供方:名字\`。
- \`credentials\` 声明组件要用的凭据：\`ref\` 是环境变量名，\`label\` 与 \`description\` 显示在设置弹窗里。**密钥只放这里，不写进 props 或 state**；值由宿主的凭据服务保存，组件读不到它。
- \`source\` 写 \`"http"\` 时，再用 \`request\` 给出宿主代发的请求。\`url\` 与 \`body\` 里的 \`{名字}\` 在每次读取时换成卡片 props 里的同名值，没有时换成 props schema 给这个属性写的 \`default\`；\`method\` 省略时是 \`GET\`，\`headers\` 与 \`body\` 随请求一起发出去。\`auth\` 写 \`{ credential, scheme }\`，\`scheme\` 是 \`bearer\`、\`basic\` 或 \`header\`，写 \`header\` 时另用 \`header\` 指出请求头的名字；\`credential\` 必须是 \`credentials\` 里声明过的一项，值由宿主拼进请求头，组件读不到。主机必须列在 \`permissions.hosts\` 里。返回的 JSON 原样作为 \`data\` 交给组件，解析与映射由组件自己的脚本做。\`request.cacheMs\` 可选：给了就让宿主按这个毫秒数缓存同一个地址的响应。每次请求都记进卡片设置的日志，凭据不在里面。
- \`refresh\`：刷新策略，省略时按需；\`{"mode": "interval", "everyMs": 5000}\` 让卡片在看着的时候按间隔读，\`everyMs\` 不小于 1000。数据源声明了 \`subscribe\` 时不走这一条，按订阅推。
- \`sources\`：额外允许读的数据源名（字符串数组）。默认源 \`source\` 总可读；组件要用 \`widget-board:data.read\` 按需读别的源时把它列在这里，没列的在读取之前就被拒绝。
- \`actions\` 里写插件动作的全名。**没有声明的动作一律被拒绝**；要权限的动作还要有人在卡片上给出授权之后才跑得起来。
- \`capabilities\` 里写宿主能力的全名（例如 \`dsh.account.balance\`）。**没有声明的调用一律被拒绝**；能力的参数与返回值按提供方声明的 JSON Schema 校验，要权限的能力同样先要一份授权。调用时参数可以整个省略：声明了 input schema 的能力按一个空对象校验，没声明 schema 时提供方收到 \`undefined\`。读这张卡的数据源用 \`widget-board:data.read\`：不带参数读卡片绑定的那个，要读别的源先把名字写进 \`sources\`；读回来的数据不改写卡片。读实例绑定的本地媒体用 \`widget-board:media.read\`，在脚本里调 \`await widget.readMedia(role, { signal })\` 拿到 Blob。读当前登录的 DSH 账号余额就用 \`dsh.account.balance\`，不需要 API key；读某个 GitHub 账号创建的 issue 用 \`github.issues\`，它按卡片上配的 \`GITHUB_TOKEN\` 认账号。
- 设置弹窗的配置一节按 \`props\` schema 出控件：字符串、数值、布尔与字符串枚举各出对应的输入，对象与数组只说明要用 JSON 工具写。只声明这张卡用得上的字段；字段的中英文名字与说明写进 \`text\` 的 \`props.<字段>.label\` 与 \`props.<字段>.hint\`；枚举字段的每个值再写一条 \`props.<字段>.<值>\`，选项里显示它，而不是 schema 里的原值。
- 两个可选的 \`format\`：\`"city"\` 把字符串字段当城市名，控件旁边多一个「定位」按钮，保存时先把名字解析成坐标，\`fills\` 再把解析出的双语地名、纬度与经度写到它指出的 props 上（\`{"place": "place", "latitude": "latitude", "longitude": "longitude"}\`）；\`"hidden"\` 的字段不出控件，留给这类派生值，人不能直接改。
- \`libs\`：\`marked\`、\`highlight\`、\`three\` 由宿主内联进这份文档，组件里直接用全局名（\`marked\`、\`hljs\`、\`THREE\`）；只有声明了的组件付这份体积。
- \`scripts\`：组件目录里的额外脚本，按顺序在 \`main.js\` 之前内联，与它共用同一个全局作用域。一份 \`main.js\` 写到太长时用它按职责拆开，例如把绘图与交互分开。
- \`minBox\` 是这张卡缩到多小还排得下；低于它的缩放会被停在下限。
- \`defaultBox\` 是加卡片时的默认盒子，按内容量给：图表、表格与 Markdown 用两列，数字、翻转、磁吸用一列偏矮。省略时是一列宽、22rem 高。

## 运行时：window.widget

\`\`\`js
widget.props            // manifest 的 props 实例值，只读快照
widget.onProps(fn)      // props 变了
widget.data             // 数据源读回来的数据
widget.onData(fn)
widget.state            // 宿主上存下来的界面状态，切走再回来还在
widget.setState(patch)  // 合并一份状态进宿主；对象只合并一层
widget.onState(fn)
widget.size             // { w, h, family, placement, cols }
widget.onSize(fn)
widget.paused           // 卡片被暂停了：离开视口
widget.onPause(fn)      // 暂停状态变了；计时器与逐帧绘制在这里停下与恢复
widget.action(id, payload)   // 发出 manifest 里声明过的动作
widget.call(capability, args) // 调用 manifest 里声明过的宿主能力，返回 Promise
widget.capabilities     // 声明过、宿主现在解析得到的能力名；先看它再决定要不要调
widget.capabilityMetadata // 每一项能力的标题、说明、参数与结果 schema、权限，以及现在可不可用
widget.readMedia(role, { signal }) // 读取实例绑定的本地图片 Blob（需声明 widget-board:media.read）
widget.open(url)        // 请宿主在新标签页打开一个网页（http 或 https）
widget.t(key)           // manifest 的 text 里的一条文案，按当前语言
widget.fit()            // 把内容高度报给宿主（内联显示时用）
widget.reportError(err) // 把失败原因写在这张卡上
\`\`\`

组件在 iframe 里跑，拿不到网络、cookie 与父页面。要数据就声明数据源（要网上的数据用 \`"http"\`，见上面 \`request\`），要动手就声明动作，需要参数、返回值或取消就声明能力并调 \`widget.call\`；能力的失败原因会原样回给组件。

组件自己不能导航：链接用 \`widget.open(url)\` 交给包着它的页面去开，而且必须写在点击处理里——浏览器只认跟在用户操作后面的那一次打开。地址限 \`http\` 与 \`https\`，其余一律不开。

\`setState\` 由父页面合并：同一个 250 毫秒窗口里的几条补丁合成一次提交，暂停、页面隐藏与卸载时立即提交。状态有额度（一张卡 64KB，一块看板 1MB），超出的写入会被拒绝并在卡片上显示原因；不要拿它存动画帧或大块数据。

## 盒子契约

卡片的盒子由用户拖动与缩放给出，组件按盒子排版：

- 根节点上有 \`data-box-width\`：\`narrow\`（<320px）、\`regular\`、\`wide\`（≥600px）。
- 根节点上有 \`data-box-height\`：\`short\`（<260px）、\`regular\`、\`tall\`（≥360px）。
- 还有 \`data-placement\`（\`board\`、\`inline\`、\`rail\`、\`expanded\` 或 \`preview\`）与 \`data-size\`。
- 内联显示（会话里的 \`widget_show\`）按内容给高度：用 \`widget.fit()\` 把内容高度报上去，回答里就占那么高；看板上的卡片高度由用户给，这条消息不参与。

矮盒子里收掉次要信息，窄盒子里换排版。用套件里的 \`.w-hide-short\`、\`.w-hide-narrow\` 更省事。

两个方向独立取值，所以一张卡要同时照顾五种常见的盒子：

- **宽矮**（宽 ≥600px、高 <260px）：横向读。标题留在左边，主要内容占右边或按列铺开；主要读数按宽度放大、按高度收住。不要出现左边一小块、右边一大片空白。
- **窄高**（宽 <320px、高 ≥360px）：纵向节奏。内容在垂直方向铺开（居中、分组或两端对齐），不要挤在顶部、下面空一半；字号按宽度定，不因为高度富余就无限放大。
- **正方**（宽高相近）：上下结构照旧，保证装得下。
- **常规**（320 到 600px 宽、260 到 360px 高）：最常见的单列卡片，最容易看到，不许退化。
- **全宽**（1280px 左右）：内容要真的用到宽度，别把一份单列排版拉到整条。

套件里给这几档准备了一个原语：\`.t-data--split\`，加在 \`.t-data\` 上，宽盒子里标题区挪到左边一列、正文放右边并排，窄与正方盒子保持上下结构；适合「标题 + 一块内容」的卡。大字读数没有共用类：每张卡按内容自己定 \`clamp()\`，下界够读、上界不顶破盒子，中间由 \`vw\` 与 \`vh\` 一起约束。

## 样式

只用令牌，不写字面值：\`var(--w-space-md)\`、\`var(--w-type-title)\`、\`var(--w-radius-card)\`、\`var(--w-color-fg)\`、\`var(--w-motion-base)\` 等。宿主令牌（\`--dsw-*\`）由外壳解析成字面值推进来，也可以直接用。

数据卡共用 \`.t-data\` 的标题区：\`.t-data__title\` 写标题；\`.t-data__kicker\` 与 \`.t-data__meta\` 只在有事实可写时出现（范围、来源、条数、最新值），空着就自己隐藏。不要用编号或装饰性全大写标签，微标签最小 12px，数字用 \`tabular-nums\`。

状态色读套件的 \`--w-tone-ok\`、\`--w-tone-warn\`、\`--w-tone-danger\`、\`--w-tone-idle\`，不要自己写颜色。状态不能只靠颜色表达：再放一个 \`.w-sr\` 的读屏文字。

套件提供布局原语：\`.w-frame\`（居中的最大内容宽度）、\`.w-actions\`（等宽操作行）、\`.w-scroll\`（纵向滚动区）、\`.w-chip\`、\`.w-meter\`、\`.w-fit\`。

## 容易踩空的地方

- 内容不能撑高卡片：卡片的高度是用户定的。超出时自己滚动或收掉次要信息。
- 组件文档只允许 \`index.html\`、\`style.css\`、\`main.js\` 三份文件；图片与字体写 \`{{asset:相对路径}}\`，宿主把它换成 \`data:\` 地址。
- 消息有长度与频率上限：状态补丁要小，不要每秒发很多条；\`setState\` 本身会被合并，但状态总量有额度。
- 沙箱里没有 \`fetch\`、没有 \`localStorage\`；状态用 \`widget.setState\`。
- 密钥放 \`credentials\`，不放 \`props\` 或 \`state\`：后两者会进看板文件、导出包与工具结果，也不会出现在设置弹窗的密码框里。
- 组件的**内容哈希**就是版本：改一个字符，之前给的授权与固定版本都不再匹配。

## 示例组件

组件库的「示例」区有一组只讲一个关键点的写法样例，源码短到一次读完。\`widget_catalog\` 按 \`source: "example"\` 列出它们，条目带目录路径，直接按目录读 \`widget.json\`、\`index.html\`、\`style.css\`、\`main.js\` 与 \`samples.json\`。

| 想学什么 | 看哪个示例 |
|---|---|
| 最小目录与 manifest | \`example-basic\` |
| props schema、设置弹窗、\`defaultBox\` 与 \`minBox\` | \`example-props\` |
| data schema、样例数据与空态 | \`example-data\` |
| \`setState\`、\`onState\`、暂停与恢复 | \`example-state\` |
| manifest 的 \`actions\`、按钮与失败原因 | \`example-action\` |
| 盒子契约：\`data-box-width\`、\`data-box-height\`、窄与矮的排版 | \`example-size\` |
| \`{{asset:相对路径}}\` 与资源 | \`example-asset\` |
`

/**
 * 宿主服务的契约（D1）：名字与它们读成的形状只在这里写一次。
 *
 * 出处是 `@deepseek-ai/dsh-host-webserver` 的 `WebRoute` 与 `@deepseek-ai/dsh-client-connection` 的
 * `HostConnectionHandle` 类型声明；这些包不是本仓库的依赖，所以形状在这里按宿主实际用到的部分记
 * 一次，宿主半边只从这里读。服务可能缺席时由调用方给出可见的说法（D11）。
 */

/** 宿主交到路由里的请求，只记本插件用到的字段。 */
export interface HostRequest {
  method?: string
  url?: string
  headers: Record<string, string | string[] | undefined>
  socket?: { remoteAddress?: string }
  /** 请求体按块读：`for await` 拿到的每一块，POST 的状态写在里面。 */
  [Symbol.asyncIterator](): AsyncIterator<string | Uint8Array>
  /** 客户端断开时取消在途调用（D24）；测试替身可以没有这一项。 */
  on?(event: 'aborted', listener: () => void): unknown
  off?(event: 'aborted', listener: () => void): unknown
  readonly aborted?: boolean
}

/** 宿主交到路由里的响应。 */
export interface HostResponse {
  writeHead(status: number, headers?: Record<string, string>): unknown
  end(body?: string | Uint8Array): unknown
  /** 一条已经开始的响应用它继续写（SSE）；一次性响应不必用。 */
  write?(chunk: string): unknown
  /** 订阅响应自身的关闭，用来把长连接的观众摘掉。 */
  on?(event: 'close', listener: () => void): unknown
  off?(event: 'close', listener: () => void): unknown
  readonly writableEnded?: boolean
  readonly destroyed?: boolean
}

/** 请求体读完后断连只关闭响应；三种提供方调用共用这一份取消与清理规则（D31）。 */
export async function withRequestSignal<T>(request: HostRequest, response: HostResponse, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  const abort = (): void => { controller.abort() }
  const closed = (): void => { if (response.writableEnded !== true) abort() }
  request.on?.('aborted', abort)
  response.on?.('close', closed)
  try {
    if (request.aborted || response.destroyed && response.writableEnded !== true) abort()
    return await work(controller.signal)
  } finally {
    request.off?.('aborted', abort)
    response.off?.('close', closed)
  }
}

/** 一条路由：`exact` 逐字匹配，`prefix` 匹配它本身与它下面的一切。 */
export interface HostRoute {
  kind: 'exact' | 'prefix'
  path: string
  /** 路由准入策略；宿主缺省按 `required` 处理，认证通过后向 `handler` 传入 `peer`。 */
  auth?: 'anonymous' | 'required' | 'deny'
  handler: (req: HostRequest, res: HostResponse, peer?: unknown) => void | Promise<void>
}

/**
 * 宿主的 web 服务：注册一条路由，返回解除注册的函数。
 *
 * `getOrigin()` 是本机客户端访问的根地址（例如 `http://127.0.0.1:3080`），宿主在端口绑定之前或
 * 没有 URL 形式时抛出；旧宿主可能没有这一项，用到它的地方按缺席处理（D11）。
 */
export interface HostWebServer {
  register(route: HostRoute): () => void
  getOrigin?: () => string
}

/** 宿主的请求来源检查与认证：放行时给出 `peer`，拒绝时给出状态码。 */
export interface HostConnection {
  admit(request: {
    method?: string
    url: string
    headers: Record<string, string | readonly string[] | undefined>
  }): { peer: unknown } | { rejection: 401 | 403 }
}

/**
 * 从宿主上下文取出 web 服务。
 *
 * 宿主半边声明了 `inject: ['webServer']`，cordis 因此只在这项服务出现之后才调用 `apply`（D1）。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns web 服务。
 */
export function webServerOf(context: unknown): HostWebServer {
  return (context as { webServer: HostWebServer }).webServer
}

/**
 * 宿主凭据服务里设置弹窗要用的那一面（D27）：查状态、写值、移除值。
 *
 * 形状按 `dsh-credentials` 的 `CredentialProvider` 记一次；值的品牌只在宿主侧编译期存在，这里用
 * 字符串接收，运行时按普通字符串传。`describe` 永远不回值。
 */
export interface HostCredentials {
  describe(ref: string): Promise<{ configured: boolean, source?: string, writable: boolean }>
  /**
   * 读出当前的值与它来自哪一层。只有宿主半边发请求时用它：值进了插件的进程就不再交给界面，
   * 设置弹窗读的仍是 `describe`（D27）。
   */
  resolve(ref: string): Promise<{ value: string, source: string } | undefined>
  set(ref: string, value: string): Promise<void>
  unset(ref: string): Promise<void>
}

/**
 * 宿主的凭据服务；部署里没有安装它时是 `undefined`，设置弹窗据此给出可见的说法（D11）。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 凭据服务，或 `undefined`。
 */
export function credentialsOf(context: unknown): HostCredentials | undefined {
  const get = (context as { get?: (name: string) => unknown }).get
  if (get === undefined) return undefined
  return get.call(context, 'credentials') as HostCredentials | undefined
}

/**
 * 宿主的请求栅栏；部署里没有这项服务时是 `undefined`，此时只放行本机回环（D3）。
 *
 * 读服务属性要在插件上声明过 `inject`，所以走 `get` 这条「可能没有」的路。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 栅栏，或 `undefined`。
 */
export function connectionOf(context: unknown): HostConnection | undefined {
  const get = (context as { get?: (name: string) => unknown }).get
  if (get === undefined) return undefined
  const connection = get.call(context, 'connection')
  return connection as HostConnection | undefined
}

/**
 * 一次账户查询的界面身份（D24）；宿主据此生成 Platform 请求头，里面没有 token。
 *
 * 形状按 `dsh-deepseek-account` 的 `AccountClientMetadata` 记一次；本插件只在宿主半边调用它。
 */
export interface AccountClientMetadata {
  /** 发起调用的界面版本。 */
  version: string
  /** 当前界面语言；Platform 只取主语言标签。 */
  locale: string
  /** 本地时间减 UTC 的秒数，东八区是 28800。 */
  timezoneOffsetSeconds: number
}

/** 一个充值钱包或赠送钱包的余额；十进制字符串保留服务端精度。 */
export interface AccountWallet {
  currency: 'CNY' | 'USD'
  balance: string
}

/** 一次余额查询的结果；失败与成功分开，失败时不带钱包。 */
export type AccountBalance =
  | { status: 'ready', value: readonly AccountWallet[], bonusWallets: readonly AccountWallet[] }
  | { status: 'failed' }

/**
 * 宿主的 DeepSeek 账户服务里余额查询的一面（D24）。
 *
 * 形状按 `ctx.deepseekAccount` 的 `getBalance` 记一次；这是 Host 侧服务，浏览器与组件都拿不到
 * token。部署里没有这项服务、或账号未登录时，调用方要给出可见的说法（D11）。
 */
export interface HostAccount {
  /** 查一次充值钱包与赠送钱包；未登录或查询期间账号变化时是 `null`。 */
  getBalance(client: AccountClientMetadata): Promise<AccountBalance | null>
}

/**
 * 宿主的 DeepSeek 账户服务；没有安装时是 `undefined`。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 账户服务，或 `undefined`。
 */
export function accountOf(context: unknown): HostAccount | undefined {
  const get = (context as { get?: (name: string) => unknown }).get
  if (get === undefined) return undefined
  return get.call(context, 'deepseekAccount') as HostAccount | undefined
}

/**
 * 宿主的设置服务里本插件用到的两件事：读全部入口、按入口写一处（D29）。
 *
 * 形状按 `dsh-settings` 的 `SettingsForms.describe` 与 `SettingsForms.update` 记一次；`value` 是这一
 * 行生效后的配置，`revision` 是写入时用来做比较交换的版本号。
 */
export interface HostSettingsDescriptor {
  /** 配置入口的 id，例如 `ui-theme`。 */
  ns: string
  /** 这一份配置的修订号。 */
  revision: number
  /** 生效后的配置值。 */
  value?: unknown
}

/** 宿主的设置服务；没有安装时是 `undefined`。 */
export interface HostSettings {
  describe(): HostSettingsDescriptor[]
  update(ns: string, patch: Record<string, unknown>, expectedRevision?: number): Promise<void>
}

/**
 * 宿主的设置服务。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 设置服务，或 `undefined`。
 */
export function settingsOf(context: unknown): HostSettings | undefined {
  const get = (context as { get?: (name: string) => unknown }).get
  if (get === undefined) return undefined
  return get.call(context, 'settings') as HostSettings | undefined
}

/** 宿主的会话服务名；数据源按它读活着的会话（D1、D24）。 */
export const HOST_SESSIONS_SERVICE = 'sessions'

/** 宿主的会话查询服务名；用量汇总按它读取单个会话的事件日志（D1、D24）。 */
export const HOST_SESSION_QUERY_SERVICE = 'sessionQuery'

/** 宿主的会话持久化服务名；用量汇总按它枚举全部已持久化会话（兼容 JSONL 与 SQLite 后端，D1、D24）。 */
export const HOST_SESSION_PERSISTENCE_SERVICE = 'sessionPersistence'

/** 宿主广播每条会话事件的 cordis 事件名。 */
export const HOST_SESSION_EVENT = 'session/event'

/** 宿主会话查询服务里用量汇总用到的两个读取入口。 */
export interface HostSessionQuery {
  observeSession?(
    id: string,
    options?: { projectionMode?: 'all' | 'none' },
  ): Promise<{ events: unknown, [Symbol.dispose]?(): void, dispose?(): void }>
  readSession?(id: string): Promise<{ events?: unknown } | null | undefined>
}

/** 宿主会话持久化服务列表返回的轻量元数据快照（不读取完整事件日志）。 */
export interface HostSessionPersistenceSnapshot {
  readonly header: { readonly id: string }
  readonly revision: string
  readonly eventCount?: number
  readonly sizeBytes?: number
}

/** 宿主会话持久化服务里用量汇总用到的枚举入口。 */
export interface HostSessionPersistence {
  list(options?: { readonly signal?: AbortSignal }): Promise<readonly HostSessionPersistenceSnapshot[]>
}

/**
 * 宿主的会话查询服务；部署里没有安装时返回 `undefined`（D11）。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 会话查询服务，或 `undefined`。
 */
export function sessionQueryOf(context: unknown): HostSessionQuery | undefined {
  const query = optionalHostService<HostSessionQuery>(context, HOST_SESSION_QUERY_SERVICE)
  if (query === undefined || typeof query !== 'object' || query === null) return undefined
  if (typeof query.observeSession !== 'function' && typeof query.readSession !== 'function') return undefined
  return query
}

/**
 * 宿主的会话持久化服务；旧宿主或未安装该服务时返回 `undefined`（D11）。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 会话持久化服务，或 `undefined`。
 */
export function sessionPersistenceOf(context: unknown): HostSessionPersistence | undefined {
  const persistence = optionalHostService<Partial<HostSessionPersistence>>(context, HOST_SESSION_PERSISTENCE_SERVICE)
  return persistence !== undefined && typeof persistence.list === 'function'
    ? persistence as HostSessionPersistence
    : undefined
}

/**
 * 宿主的会话服务里用量数据源用到的那一面。
 *
 * 只登记 `list`：它会话日志之外的读取入口（按序号取事件、整份快照）一律不用——用量只从启动之后的
 * 实时事件累计（D24 的实时用量数据源）。
 */
export interface HostSessions {
  /**
   * 此刻活着的会话；每个只取 id 与它创建时的工作目录。
   *
   * `header.cwd` 是会话创建时的绝对目录；宿主没有这一项时它缺席，读它的地方按缺席处理（D11）。
   */
  list(): Array<{ id: string, header?: { cwd?: string } }>
}

/**
 * 宿主的会话服务；没有安装时是 `undefined`，用量数据源据此给出可见的说法（D11）。
 *
 * `list()` 回的是活着的会话，已结束的会话不在其中；数据源只按它的数量判断「有没有会话」。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 会话服务，或 `undefined`。
 */
export function sessionsOf(context: unknown): HostSessions | undefined {
  const get = (context as { get?: (name: string) => unknown }).get
  if (get === undefined) return undefined
  return get.call(context, HOST_SESSIONS_SERVICE) as HostSessions | undefined
}

/** 宿主的工作区登记表名；数据源按它读工作区目录（D1）。 */
export const HOST_WORKSPACE_REGISTRY_SERVICE = 'workspaceRegistry'

/**
 * 宿主的工作区登记表里本插件用到的那一面。
 *
 * `list()` 回宿主开着的工作区与它们的目录。宿主没有这一项服务时是 `undefined`，调用方据此给出
 * 可见的说法（D11）。
 */
export interface HostWorkspaceRegistry {
  /** 此刻开着的工作区；每个带它的 id 与目录。 */
  list(): Array<{ id: string, path: string }>
}

/**
 * 宿主的工作区登记表。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 工作区登记表，或 `undefined`。
 */
export function workspaceRegistryOf(context: unknown): HostWorkspaceRegistry | undefined {
  const get = (context as { get?: (name: string) => unknown }).get
  if (get === undefined) return undefined
  return get.call(context, HOST_WORKSPACE_REGISTRY_SERVICE) as HostWorkspaceRegistry | undefined
}

/**
 * 一次调用的 token 结算，字段名沿用宿主的 `TokenUsage`。
 *
 * `inputTokens` 与 `outputTokens` 都在时直接相加；宿主给了 `totalTokens` 就用它。
 */
export interface HostTokenUsage {
  inputTokens: number
  outputTokens: number
  totalTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  reasoningTokens?: number
}

/**
 * 一条会话事件里本插件读到的那几个字段（D1）。
 *
 * 消息正文、工具结果与会话标题不在其中：用量数据源只统计 token，不读会话内容。
 */
export interface HostSessionEvent {
  /** 事件类型；用量只认 `assistant/message`。 */
  type: string
  /** 会话内的单调序号：同一会话里同一个序号就是同一条事件。 */
  seq: number
  /** Unix 毫秒。 */
  time: number
  /** `assistant/message` 的结算；适配器没有报告用量时整项缺席。 */
  data?: { usage?: HostTokenUsage }
}

/** 事件交回的那一个会话；用它的 id 与它创建时的工作目录。 */
export interface HostSessionRef {
  id: string
  /** 会话创建时的工作目录；宿主没有这一项时它缺席（D11）。 */
  header?: { cwd?: string }
}

/**
 * 订阅宿主的会话事件。
 *
 * `global: true` 让同一个订阅看到全部会话：宿主按作用域筛选分发，不带这一项时只收到本上下文进入过
 * 的会话。看板所有页面共用一个订阅，卡片只是读它（D24）。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @param listener - 每条新事件调用一次。
 * @returns 退订函数。
 */
export function onSessionEvent(
  context: unknown,
  listener: (session: HostSessionRef, event: HostSessionEvent) => void,
): () => void {
  const on = (context as { on?: (event: string, listener: unknown, options?: { global?: boolean }) => unknown }).on
  // 订阅是实时用量的必需项：没有它就永远只有空读数，别让它安静地退化成 no-usage（D11、D24）。
  if (typeof on !== 'function') {
    throw new Error(`宿主的上下文没有 on，订阅不了 ${HOST_SESSION_EVENT}；实时用量需要宿主的事件接口`)
  }
  const off = on.call(context, HOST_SESSION_EVENT, listener, { global: true })
  // 退订函数也必须有：拿不到它，这条订阅就撤不下来，拆除时会一直留着（D11）。
  if (typeof off !== 'function') {
    throw new Error(`宿主的 on 没有为 ${HOST_SESSION_EVENT} 返回退订函数；这条订阅撤不下来`)
  }
  return off as () => void
}

/**
 * 按可选依赖挂载一段宿主副作用：缺少 `ctx.inject` 时直接跳过，卸载时同时回收子作用域与副作用（D11）。
 *
 * @param context - 宿主或浏览器上下文。
 * @param deps - 要等待的服务名列表。
 * @param callback - 依赖就绪后执行，可返回一个释放函数。
 * @returns 统一的释放函数。
 */
export function injectOptional(
  context: unknown,
  deps: readonly string[],
  callback: (scoped: unknown) => (() => void) | void,
): () => void {
  if (typeof context !== 'object' || context === null) return () => {}
  const inject = (context as { inject?: (services: readonly string[], fn: (scoped: unknown) => void) => unknown }).inject
  if (typeof inject !== 'function') return () => {}
  const disposers: Array<() => void> = []
  let disposed = false
  const fork = inject.call(context, deps, (scoped: unknown) => {
    const release = callback(scoped)
    if (typeof release !== 'function') return
    if (disposed) {
      release()
      return
    }
    const effect = (scoped as { effect?: (fn: () => () => void) => unknown }).effect
    if (typeof effect === 'function') {
      effect.call(scoped, () => release)
    } else {
      disposers.push(release)
    }
  }) as { dispose?: () => void } | undefined
  return () => {
    if (disposed) return
    disposed = true
    if (typeof fork?.dispose === 'function') fork.dispose()
    for (const release of disposers.splice(0).reverse()) release()
  }
}

/** 从宿主上下文可选读取一项服务：服务缺席时返回 `undefined`（D11）。 */
function optionalHostService<T>(context: unknown, name: string): T | undefined {
  if (typeof context !== 'object' || context === null) return undefined
  const get = (context as { get?: (key: string) => unknown }).get
  if (typeof get !== 'function') return undefined
  return get.call(context, name) as T | undefined
}

/** 宿主的工作目录服务名：记录经 worktree 等宿主操作切换后的会话当前目录（DSH 0.2.3）。 */
export const HOST_WORKING_DIRECTORY_SERVICE = 'workingDirectory'

/** 宿主的工作目录服务里本插件用到的那一面。 */
export interface HostWorkingDirectory {
  /** 读取该会话已提交的当前工作目录（不碰磁盘）。 */
  get(session: unknown): string
}

/**
 * 宿主的工作目录服务；旧宿主或未安装该服务时返回 `undefined`（D11）。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 工作目录服务，或 `undefined`。
 */
export function workingDirectoryOf(context: unknown): HostWorkingDirectory | undefined {
  const service = optionalHostService<Partial<HostWorkingDirectory>>(context, HOST_WORKING_DIRECTORY_SERVICE)
  return service !== undefined && typeof service.get === 'function' ? service as HostWorkingDirectory : undefined
}

/**
 * 浏览器侧从 Host 同步过来的单个 volatile 配置引用（DSH 0.2.3 `@deepseek-ai/dsh-client-config`）。
 *
 * `get()` 读取当前冻结值；`getSnapshot`/`subscribe` 兼容 `useSyncExternalStore`。字段可能读到
 * `undefined`（例如旧宿主或非 owner Peer 未下发该值），读取方每次都提供默认值。
 */
export interface SyncedConfigRef<T> {
  get(): T | undefined
  getSnapshot?(): T | undefined
  subscribe?(listener: () => void): () => void
}

/** 组件看板浏览器半边从 Host 同步过来的实时配置。 */
export interface WidgetBoardSyncedConfig {
  readonly enabled?: SyncedConfigRef<boolean>
}

/**
 * 读一个浏览器侧同步配置项；宿主未下发或引用缺席时返回回退值（D11）。
 *
 * @param ref - 同步配置引用（或普通值）。
 * @param fallback - 缺席时的默认值。
 * @returns 当前生效的值。
 */
export function readSyncedConfig<T>(ref: SyncedConfigRef<T> | T | undefined, fallback: T): T {
  if (ref === undefined) return fallback
  if (typeof ref === 'object' && ref !== null && typeof (ref as { get?: unknown }).get === 'function') {
    const value = (ref as SyncedConfigRef<T>).get()
    return value === undefined ? fallback : value
  }
  return ref as T
}

/** 浏览器端模块加载器服务里用来判断宿主是否托管 `meta.stylesheets` 的那一面（DSH 0.2.3）。 */
export interface HostClientModules {
  activeRecords?(): readonly unknown[]
  subscribeModules?(listener: () => void): () => void
}

/**
 * 浏览器端模块加载器服务；旧宿主或演示页中不存在时返回 `undefined`（D11）。
 *
 * @param context - 浏览器根上下文。
 * @returns 模块加载器服务，或 `undefined`。
 */
export function clientModulesOf(context: unknown): HostClientModules | undefined {
  return optionalHostService<HostClientModules>(context, 'modules')
}

/** 浏览器端布局控制器服务（`ctx.layout`）里本插件用到的那一面。 */
export interface HostClientLayout {
  readonly panelInfo?: {
    getSnapshot(): { readonly activePanelId: string | null }
    subscribe(listener: () => void): () => void
  }
  /** 选中中栏全局面板，或传入 `null` 回到当前会话。 */
  selectPanel(panelId: string | null): void
}

/**
 * 浏览器端布局控制器；缺席时返回 `undefined`（D11）。
 *
 * @param context - 浏览器根上下文。
 * @returns 布局控制器，或 `undefined`。
 */
export function layoutOf(context: unknown): HostClientLayout | undefined {
  const layout = optionalHostService<Partial<HostClientLayout>>(context, 'layout')
  return layout !== undefined && typeof layout.selectPanel === 'function' ? layout as HostClientLayout : undefined
}

/** 浏览器端语言注册表（`ctx.locale`）里本插件用到的那一面。 */
export interface HostClientLocale {
  register(ns: string, dicts: Record<string, Record<string, string>>): () => void
  getLocale?(): { readonly active: string }
}

/**
 * 浏览器端语言服务；缺席时返回 `undefined`（D11）。
 *
 * @param context - 浏览器根上下文。
 * @returns 语言服务，或 `undefined`。
 */
export function localeOf(context: unknown): HostClientLocale | undefined {
  const locale = optionalHostService<Partial<HostClientLocale>>(context, 'locale')
  return locale !== undefined && typeof locale.register === 'function' ? locale as HostClientLocale : undefined
}

/** 右侧栏打开资源或正文的目标宿主：停靠在右栏或弹出为独立浮窗。 */
export type SidebarRightDestination = 'sidebar' | 'float'

/** 右侧栏引导页里的一个入口卡片声明（`icon` 须为图标组件函数，而非已构造的元素对象）。 */
export interface HostSidebarRightGuideEntry {
  readonly id: string
  readonly order: number
  readonly title: () => string
  readonly description?: () => string
  readonly icon?: (props: { readonly size?: number }) => unknown
}

/** 右侧栏标签页类型的静态定义（出处：`dsh-client-ui-sidebar-right`）。 */
export interface HostSidebarRightTabDefinition {
  readonly id: string
  readonly kind: string
  readonly multiple?: boolean
  readonly keepMounted?: boolean
  readonly patterns?: readonly string[]
  readonly priority?: 'extension' | 'builtin' | 'fallback'
  readonly canOpen?: (address: string) => boolean
  readonly title: (address: string) => string
  readonly guide?: readonly HostSidebarRightGuideEntry[]
}

/** 右侧栏标签页类型注册表（`ctx.sidebarRightTabs`）。 */
export interface HostSidebarRightTabs {
  register(definition: HostSidebarRightTabDefinition): () => void
}

/** 右侧栏导航控制器（`ctx.sidebarRight`）。 */
export interface HostSidebarRight {
  readonly mounted?: {
    getSnapshot(): string | undefined
    subscribe(listener: () => void): () => void
  }
  openResource(address: string, options?: {
    readonly kind?: string
    readonly params?: unknown
    readonly destination?: SidebarRightDestination
    readonly preferNewPane?: boolean
    readonly revealIfOpened?: boolean
  }): void
  openTab(kind: string, options?: {
    readonly params?: unknown
    readonly preferNewPane?: boolean
    readonly revealIfOpened?: boolean
  }): void
  isExpanded?(): boolean
  toggleExpanded?(): void
}

/**
 * 右侧栏标签页类型注册表；宿主未加载右侧栏时返回 `undefined`（D11）。
 *
 * @param context - 浏览器根上下文。
 * @returns 标签页类型注册表，或 `undefined`。
 */
export function sidebarRightTabsOf(context: unknown): HostSidebarRightTabs | undefined {
  const tabs = optionalHostService<Partial<HostSidebarRightTabs>>(context, 'sidebarRightTabs')
  return tabs !== undefined && typeof tabs.register === 'function' ? tabs as HostSidebarRightTabs : undefined
}

/**
 * 右侧栏导航控制器；宿主未加载右侧栏时返回 `undefined`（D11）。
 *
 * @param context - 浏览器根上下文。
 * @returns 右侧栏控制器，或 `undefined`。
 */
export function sidebarRightOf(context: unknown): HostSidebarRight | undefined {
  const sidebar = optionalHostService<Partial<HostSidebarRight>>(context, 'sidebarRight')
  return sidebar !== undefined && typeof sidebar.openResource === 'function' && typeof sidebar.openTab === 'function'
    ? sidebar as HostSidebarRight
    : undefined
}

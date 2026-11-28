/**
 * 宿主操作卡片契约（D1、D9）：`@deepseek-ai/dsh-action-cards` 与 `@deepseek-ai/dsh-client-ui-action-cards` 的服务接缝。
 *
 * 模型加载推荐技能后，可在最终回答末尾写出 `action-card` 代码块，向用户提议往看板放置一张卡片；
 * 只有用户点击卡片上的操作按钮后才真正写入看板，结果记入会话日志并回传给模型。宿主缺少此服务时
 * 插件照常运行（D11）。
 */

/** 操作卡片的动作名：向看板放置一张提议的卡片。 */
export const WIDGET_BOARD_PLACE_ACTION = 'widget_board_place'

/** 受宿主「个性化推荐」开关控制的推荐技能名。 */
export const WIDGET_RECOMMENDATIONS_SKILL_NAME = 'widget-board-recommendations'

/** 浏览器端操作卡片正文注册给 `ctx.locale` 的字典命名空间。 */
export const ACTION_CARD_LOCALE_NS = 'widgetBoardActionCard'

/** 操作卡片里可以携带的简单字段表。 */
export type ActionCardFields = Readonly<Record<string, unknown>>

/** 宿主解析出的一张操作卡片提议。 */
export interface HostActionCardProposal {
  readonly cardId: string
  readonly turn: number
  readonly action: string
  readonly title: string
  readonly brief: string
  readonly details: unknown
}

/** 宿主记录的一条卡片决定。 */
export interface HostActionCardDecision {
  readonly cardId: string
  readonly action: string
  readonly phase: string
  readonly data?: ActionCardFields
}

/** 一次用户操作卡片后的宿主结果。 */
export type HostActionCardResult =
  | { readonly status: 'accepted' }
  | { readonly status: 'settled', readonly decision: HostActionCardDecision }
  | { readonly status: 'refused', readonly reason: string }
  | { readonly status: 'unconfirmed', readonly reason?: string }

/** 会话里操作卡片投影的视图。 */
export interface HostActionCardView {
  readonly proposals: Readonly<Record<string, HostActionCardProposal>>
  readonly decisions: Readonly<Record<string, HostActionCardDecision>>
}

/** 一次提议放置看板卡片的 `details` 载荷。 */
export interface WidgetPlaceActionDetails {
  /** 要放置的组件 id。 */
  readonly widget: string
  /** 可选目标看板 id；省略时放到当前选中的看板。 */
  readonly board?: string
  /** 可选初始 props。 */
  readonly props?: Record<string, unknown>
  /** 可选初始 data。 */
  readonly data?: unknown
  /** 可选宽度（列数）。 */
  readonly w?: number
  /** 可选高度（rem）。 */
  readonly h?: number
}

/** 供 Host 与 Client 两侧操作卡片共用的校验结果。 */
export type SafeParseResult<T> =
  | { readonly success: true, readonly data: T }
  | { readonly success: false, readonly error: string }

/** 判断是否为普通 JSON 对象。 */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 校验并归一化 `widget_board_place` 卡片的 `details` 载荷。
 *
 * Host 与 Client 两侧共用这一份判定：不依赖外部校验库，规则只有一份。
 *
 * @param input - 卡片代码块中的 `details` 字段。
 * @returns 通过时返回规范化后的载荷，失败时返回原因。
 */
export function parseWidgetPlaceActionDetails(input: unknown): SafeParseResult<WidgetPlaceActionDetails> {
  if (!isPlainRecord(input)) return { success: false, error: 'details 必须是对象' }
  const widget = typeof input.widget === 'string' ? input.widget.trim() : ''
  if (widget === '') return { success: false, error: 'details.widget 必须是非空字符串' }
  if (input.board !== undefined && (typeof input.board !== 'string' || input.board.trim() === '')) {
    return { success: false, error: 'details.board 必须是非空字符串' }
  }
  if (input.props !== undefined && !isPlainRecord(input.props)) {
    return { success: false, error: 'details.props 必须是对象' }
  }
  if (input.w !== undefined && (typeof input.w !== 'number' || !Number.isInteger(input.w) || input.w < 1 || input.w > 12)) {
    return { success: false, error: 'details.w 必须是 1 到 12 的整数' }
  }
  if (input.h !== undefined && (typeof input.h !== 'number' || !Number.isFinite(input.h) || input.h < 4 || input.h > 80)) {
    return { success: false, error: 'details.h 必须是 4 到 80 之间的有限数' }
  }
  return {
    success: true,
    data: {
      widget,
      ...(typeof input.board === 'string' ? { board: input.board.trim() } : {}),
      ...(input.props === undefined ? {} : { props: input.props }),
      ...(input.data === undefined ? {} : { data: input.data }),
      ...(input.w === undefined ? {} : { w: input.w }),
      ...(input.h === undefined ? {} : { h: input.h }),
    },
  }
}

/** 符合宿主 `ActionCardKind.details` 的校验器包装。 */
export const WIDGET_PLACE_ACTION_SCHEMA = {
  safeParse: parseWidgetPlaceActionDetails,
}

/** 宿主 `ctx.actionCards` 注册一个卡片种类的选项。 */
export interface HostActionCardKind<Details> {
  readonly action: string
  readonly details: { safeParse(input: unknown): SafeParseResult<Details> }
  readonly verbs: Readonly<Record<string, { readonly global?: true, readonly writes?: true }>>
  readonly openPhases?: readonly string[]
  readonly statusGuidance?: string
  readonly statusFields?: readonly string[]
  reconcile?(agent: HostActionCardAgent, proposal: Omit<HostActionCardProposal, 'details'> & { readonly details: Details }): Promise<void>
  act(
    agent: HostActionCardAgent,
    proposal: Omit<HostActionCardProposal, 'details'> & { readonly details: Details },
    verb: string,
    payload: ActionCardFields | undefined,
  ): Promise<HostActionCardResult>
}

/** 宿主交给种类处理器的活跃根 Agent 引用。 */
export interface HostActionCardAgent {
  readonly id: string
  readonly session: unknown
}

/** 宿主 `ctx.skills.registerProvider` 的技能条目候选。 */
export interface HostSkillCandidate {
  readonly name: string
  readonly description: string
  readonly invocation: { readonly modelInvocable: boolean, readonly userInvocable: boolean }
  readonly source: string
  readonly provider: string
}

/** 宿主 `ctx.actionCards` 服务里本插件用到的那几项。 */
export interface HostActionCardsService {
  register<Details>(kind: HostActionCardKind<Details>): () => void
  record(agent: HostActionCardAgent, decision: HostActionCardDecision): void
  view(session: unknown): HostActionCardView
  skillProvider?(
    candidate: HostSkillCandidate,
    get: (name: string) => Promise<(HostSkillCandidate & { readonly content: string }) | undefined>,
  ): (control: unknown) => unknown
}

/** 宿主 `ctx.skills` 可选的动态 provider 注册能力。 */
export interface HostSkillsProviderService {
  registerProvider?(factory: (control: unknown) => unknown): () => void
}

/** 浏览器端操作卡片正文组件收到的属性（来自 `ui-action-cards`）。 */
export interface ClientActionCardBodyProps {
  readonly proposal: HostActionCardProposal
  readonly decision: HostActionCardDecision | undefined
  readonly sessionId: string
  readonly summary: unknown
  readonly fallback: unknown
  readonly Folded?: unknown
  readonly act: (verb: string, payload?: ActionCardFields) => Promise<HostActionCardResult | undefined>
  readonly t: (key: string, params?: Record<string, string>) => string
}

/** 浏览器端 `ctx.actionCards` 服务里本插件用到的方法。 */
export interface ClientActionCardsService {
  register(descriptor: {
    readonly action: string
    readonly locale: string
    readonly Body: unknown
  }): () => void
}

/** 从上下文读取对象形态的可选宿主服务；缺少 `get` 或结果不是对象时返回 `undefined`。 */
function serviceObjectOf<T>(context: unknown, name: string): Partial<T> | undefined {
  if (typeof context !== 'object' || context === null) return undefined
  const get = (context as { get?: (key: string) => unknown }).get
  if (typeof get !== 'function') return undefined
  const service = get.call(context, name)
  return typeof service === 'object' && service !== null ? service as Partial<T> : undefined
}

/**
 * 从宿主上下文取出操作卡片服务；部署里没有安装时为 `undefined`（D11）。
 *
 * @param context - 宿主上下文。
 * @returns Host 侧操作卡片服务，或 `undefined`。
 */
export function hostActionCardsOf(context: unknown): HostActionCardsService | undefined {
  const candidate = serviceObjectOf<HostActionCardsService>(context, 'actionCards')
  if (candidate === undefined) return undefined
  if (typeof candidate.register !== 'function' || typeof candidate.record !== 'function' || typeof candidate.view !== 'function') {
    return undefined
  }
  return candidate as HostActionCardsService
}

/**
 * 从宿主上下文取出支持动态 provider 的技能服务；缺失时返回 `undefined`（D11）。
 *
 * @param context - 宿主上下文。
 * @returns 技能服务，或 `undefined`。
 */
export function skillsProviderOf(context: unknown): HostSkillsProviderService | undefined {
  const candidate = serviceObjectOf<HostSkillsProviderService>(context, 'skills')
  return candidate !== undefined && typeof candidate.registerProvider === 'function'
    ? candidate as HostSkillsProviderService
    : undefined
}

/**
 * 从浏览器上下文取出操作卡片正文注册表；没有安装时为 `undefined`（D11）。
 *
 * @param context - 浏览器根上下文。
 * @returns Client 侧操作卡片服务，或 `undefined`。
 */
export function clientActionCardsOf(context: unknown): ClientActionCardsService | undefined {
  const candidate = serviceObjectOf<ClientActionCardsService>(context, 'actionCards')
  return candidate !== undefined && typeof candidate.register === 'function'
    ? candidate as ClientActionCardsService
    : undefined
}

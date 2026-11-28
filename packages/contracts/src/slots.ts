/**
 * 宿主插槽的契约（D1）：名字、注册选项与服务的形状只在这里写一次。
 *
 * 出处是 `dsh-client-ui-sidebar` 与 `dsh-client-ui-layout` 的 `client/contract` 类型声明，
 * 以及在真实宿主上注册成功的任务看板（`packages/dsh-task-board/src/client/native-panel.tsx`）。
 * 这些包不是本仓库的依赖，所以形状在这里记一次，浏览器半边只从这里读；真实宿主上的注册由
 * `packages/testing/smoke.cjs` 验证。
 */

/** 侧栏的全局面板行：外壳画按钮、标签、高亮与收起后的图标栏，插件只画图标。 */
export const SIDEBAR_PANELLIST_SLOT = 'sidebar.panellist'

/** 侧栏全局面板行的行尾区域：展开态排在标题之后、取消固定按钮之前；折叠窄栏画在图标右上角。 */
export const SIDEBAR_PANELLIST_TRAILING_SLOT = 'sidebar.panellist.trailing'

/** 中栏页面：只在该面板被选中时挂载。 */
export const MAIN_SLOT = 'main'

/** 右侧栏标签页正文：按 `SidebarRightTabDefinition.id` 键控分派，停靠与浮窗共用。 */
export const SIDEBAR_RIGHT_TAB_SLOT = 'sidebar.right.pane.tab'

/** 右侧栏标签页芯片标题：按 `SidebarRightTabDefinition.id` 键控分派。 */
export const SIDEBAR_RIGHT_TAB_TITLE_SLOT = 'sidebar.right.pane.tab.title'

/** 会话面板分栏列表（DSH 0.2.3）：渲染在对话视图侧边层中，可由用户拖动排序。 */
export const SESSION_PANEL_SECTION_SLOT = 'conversation.session.panel.section'

/** 会话面板分栏标题尾部内容（例如计数），以分栏 id 为键；悬停标题行时让位给拖动图标。 */
export const SESSION_PANEL_SECTION_ACTIONS_SLOT = 'conversation.session.panel.section.actions'

/** 会话面板开关角上的状态圆点列表（面板隐藏时提示待关注事项）。 */
export const SESSION_PANEL_INDICATOR_SLOT = 'conversation.session.panel.indicator'

/** 会话面板分栏长列表的共享收起控件 Component Factory。 */
export const SESSION_PANEL_FOLD_FACTORY = 'conversation.session.panel.fold'

/**
 * 设置页里的一节（D21）。
 *
 * 这一节由设置外壳声明，只在侧栏的「设置」那一行挂载期间存在，所以注册要经 `inject` 等它出现。
 * 一次只挂载导航选中的那一节，组件收到的 `close` 用来关掉设置面板。
 */
export const SETTINGS_SECTION_SLOT = 'settings.section'

/**
 * 会话里一次工具调用的视图（D9）：按线上工具名分派，任何名字都能注册。
 *
 * 注册已占用的键会替换原先的视图；没注册的那些用具名工具行。视图收到的 owner 属性带
 * `callId`、`toolName` 与按阶段区分的 `{ phase, block }`，`block` 在结果阶段带这次调用的
 * `content`、`isError` 与 `meta`（工具自己投影的载荷）。
 */
export const TOOL_VIEW_SLOT = 'tool.call.toolview'

/** 一次工具调用视图的注册选项。 */
export interface ToolViewRegistration {
  name: typeof TOOL_VIEW_SLOT
  /** 线上工具名；写错了永远不会被派发。 */
  key: string
}

/** 设置页里一节的注册选项。 */
export interface SettingsSectionRegistration {
  name: typeof SETTINGS_SECTION_SLOT
  /** 这一节的 id，同时是导航里选中的那一项。 */
  id: string
  order?: number
  label?: SlotLabel
}

/** 标签可以是函数：外壳每次读它都重新调用，语言切换因此不需要重新注册。 */
export type SlotLabel = string | (() => string)

/** 面板行的注册选项。图标组件收到 `{ size, active }`，只画图形。 */
export interface PanelRowRegistration {
  name: typeof SIDEBAR_PANELLIST_SLOT
  id: string
  order?: number
  label?: SlotLabel
}

/** 侧栏面板行尾内容的注册选项（与面板行使用相同 id）。 */
export interface PanelTrailingRegistration {
  name: typeof SIDEBAR_PANELLIST_TRAILING_SLOT
  id: string
}

/**
 * 宿主 `ui-renderer` 向所有 Slot 挂载点注入的标准属性（DSH 0.2.3-alpha.3，D1）。
 *
 * 所有字段均标为可选，以兼容静态演示页与未提供这些服务的测试替身（D11）。
 */
export interface SlotStandardProps {
  readonly useTheme?: () => unknown
  readonly useMediaQuery?: (query: string) => boolean
  readonly useMobile?: () => boolean
  readonly useDocumentPortal?: () => unknown
  readonly useDocumentViewport?: () => unknown
}

/** 侧栏面板行尾组件收到的宿主属性。 */
export interface PanelTrailingProps extends SlotStandardProps {
  /** 侧栏是否处于展开态；收起窄栏时只给图标角留出几个像素。 */
  readonly wide: boolean
  /** 该面板当前是否在中栏选中。 */
  readonly active: boolean
}

/** 中栏页面的注册选项。 */
export interface PanelPageRegistration {
  name: typeof MAIN_SLOT
  key: string
}

/** 右侧栏标签页正文或标题的注册选项。 */
export interface SidebarRightTabSlotRegistration {
  name: typeof SIDEBAR_RIGHT_TAB_SLOT | typeof SIDEBAR_RIGHT_TAB_TITLE_SLOT
  /** 与 `SidebarRightTabDefinition.id` 一致。 */
  key: string
}

/** 右侧栏标签页在运行时经 `useTabInfo()` 读到的状态（出处：`dsh-client-ui-sidebar-right`）。 */
export interface SidebarRightTabInfo {
  readonly sidebar: {
    readonly expanded: boolean
    readonly fullscreen: boolean
  }
  readonly panel: {
    readonly id: string
    readonly isFloating: boolean
  }
  readonly tab: {
    readonly id: string
    readonly kind: string
    readonly contentId: string
    readonly title: string
    readonly visible: boolean
    readonly navigation: {
      readonly address: string
      readonly params: unknown
      readonly revision: number
    }
    readonly signal: AbortSignal
    /** 宿主当前语言与平台下的刷新快捷键描述，可透传给 `aria-keyshortcuts`。 */
    readonly refreshShortcut?: {
      readonly aria: string
      readonly display: string
    }
    readonly actions: {
      bindCommands(commands: { readonly refresh?: () => void }): () => void
      openResource(address: string, options?: {
        readonly paneId?: string
        readonly preferNewPane?: boolean
        readonly revealIfOpened?: boolean
        readonly replaceTab?: boolean
        readonly destination?: 'sidebar' | 'float'
        readonly params?: unknown
      }): void
      openTab(kind: string, options?: {
        readonly paneId?: string
        readonly preferNewPane?: boolean
        readonly revealIfOpened?: boolean
        readonly replaceTab?: boolean
        readonly params?: unknown
      }): void
      close(): void
    }
  }
}

/** 右侧栏标签页正文与标题组件收到的运行时 hook。 */
export interface SidebarRightTabSlotProps extends SlotStandardProps {
  readonly useTabInfo: () => SidebarRightTabInfo
  readonly sessionId?: string
}

/** 会话面板分栏的注册选项。 */
export interface SessionPanelSectionRegistration {
  name: typeof SESSION_PANEL_SECTION_SLOT
  id: string
  order?: number
  label: SlotLabel
}

/** 会话面板分栏标题尾部内容的注册选项。 */
export interface SessionPanelSectionActionsRegistration {
  name: typeof SESSION_PANEL_SECTION_ACTIONS_SLOT
  /** 目标分栏的 id。 */
  key: string
}

/** 会话面板开关提醒圆点的注册选项。 */
export interface SessionPanelIndicatorRegistration {
  name: typeof SESSION_PANEL_INDICATOR_SLOT
  id: string
  order?: number
}

/** 会话面板共享折叠行 Component Factory 的输入属性。 */
export interface SessionPanelFoldProps {
  readonly expanded: boolean
  readonly label: string
  readonly name: string
  readonly onToggle: () => void
}

/** 会话面板分栏组件收到的宿主属性。 */
export interface SessionPanelSectionProps extends SlotStandardProps {
  readonly presentation: 'docked' | 'overlay'
  readonly dismissOverlay: () => void
  readonly sessionId?: string
  readonly renderFactorySlot?: (name: string, props: unknown) => unknown
}

/** 会话面板开关提醒圆点组件收到的宿主属性。 */
export interface SessionPanelIndicatorProps extends SlotStandardProps {
  readonly panelShown: boolean
}

/**
 * 工具视图收到的那几项（`ToolCallOwnerProps` 里本插件读的部分）。
 *
 * `preparing` 时参数可能还不完整；`start` 时调用已经发出、结果未到；`result` 时 `block` 带着
 * 渲染给模型的内容、失败状态与工具存进会话日志的 `meta`——实时与重放两条路上都是同一份。
 */
export type ToolViewProps = {
  callId: string
  toolName: string
} & (
  | { phase: 'preparing', block: unknown }
  | { phase: 'start', block: unknown }
  | {
    phase: 'result'
    block: {
      isError: boolean
      content: readonly { type: string, text?: string }[]
      meta?: unknown
    }
  }
)

/** 设置页里一节收到的宿主能力：关掉设置面板。 */
export interface SettingsSectionProps extends SlotStandardProps {
  close: () => void
}

/**
 * 插槽服务（`ctx.slots`）。
 *
 * `inject` 的回调只在宿主声明过那个插槽之后运行，加载顺序因此不影响注册；宿主没有那个插槽时
 * 回调不运行，插件就不出现，而不是把整个界面挂掉。回调返回的释放函数随插件卸载。
 */
export interface SlotsService {
  inject(slot: string, callback: () => () => void): () => void
  register(options: PanelRowRegistration, component: unknown): () => void
  register(options: PanelTrailingRegistration, component: unknown): () => void
  register(options: PanelPageRegistration, component: unknown): () => void
  register(options: SettingsSectionRegistration, component: unknown): () => void
  register(options: ToolViewRegistration, component: unknown): () => void
  register(options: SidebarRightTabSlotRegistration, component: unknown): () => void
  register(options: SessionPanelSectionRegistration, component: unknown): () => void
  register(options: SessionPanelSectionActionsRegistration, component: unknown): () => void
  register(options: SessionPanelIndicatorRegistration, component: unknown): () => void
}

/**
 * 从宿主上下文取出插槽注册表。
 *
 * 浏览器半边在插件上声明了 `inject: ['slots']`，cordis 因此只在这项服务出现之后才调用 `apply`；
 * 服务缺席时插件停在 pending，宿主启动时的检查报出它在等哪一项（D11）。所以这里直接读。
 *
 * @param context - 宿主交给插件 `apply` 的上下文。
 * @returns 插槽注册表。
 */
export function slotsOf(context: unknown): SlotsService {
  return (context as { slots: SlotsService }).slots
}

import type { SlotLabel } from './slots'

/** 侧栏面板行与中栏页面共用的面板 id：行的 `id` 与页面的 `key` 是同一个值。 */
export const WIDGET_BOARD_PANEL_ID = 'widget-board'

/** 侧栏里的排位。已占用的：插件页 0、定时任务 10、任务看板 20。 */
export const PANEL_ORDER = 30

/**
 * 设置页里那一节的 id 与排位（D21）：全部看板的改名、移除与选中在这里各有一份，列表比标签条好扫。
 *
 * 标签条上另有每块看板自己的更多按钮与右键菜单，两处调同一份管理动作。
 */
export const SETTINGS_SECTION_ID = 'widget-board'

/** 设置页里那一节的排位。 */
export const SETTINGS_SECTION_ORDER = 30

/** 设置页里那一节的标签。 */
export const SETTINGS_SECTION_LABEL: SlotLabel = () => '看板'

/**
 * 侧栏行的标签。外壳每次读它都重新调用，所以语言切换不需要重新注册。
 */
export const PANEL_LABEL: SlotLabel = () => '看板'

/** 右侧栏「看板速览」页面标签页的实现 id 与类型名（D1）。 */
export const WIDGET_BOARD_RIGHT_TAB_ID = 'dsh-widget-board/board'
export const WIDGET_BOARD_RIGHT_TAB_KIND = 'widget-board'

/** 右侧栏单张卡片查看器标签页的实现 id 与类型名（D1）。 */
export const WIDGET_CARD_RIGHT_TAB_ID = 'dsh-widget-board/card'
export const WIDGET_CARD_RIGHT_TAB_KIND = 'widget-card'

/** 右侧栏单张卡片的资源地址前缀与匹配 glob。 */
export const WIDGET_CARD_RESOURCE_PREFIX = 'dsh-resource://widget-board/card/'
export const WIDGET_CARD_RESOURCE_PATTERN = 'dsh-resource://widget-board/card/**'

/**
 * 拼出一张卡片在右侧栏里的资源地址。
 *
 * @param instanceId - 卡片实例 id。
 * @returns `dsh-resource://widget-board/card/<id>` 地址。
 */
export function widgetCardResourceAddress(instanceId: string): string {
  return `${WIDGET_CARD_RESOURCE_PREFIX}${encodeURIComponent(instanceId)}`
}

/**
 * 从右侧栏卡片资源地址里取出卡片实例 id。
 *
 * @param address - 资源地址。
 * @returns 卡片实例 id；不匹配本插件前缀或为空时返回 `undefined`。
 */
export function widgetCardIdFromAddress(address: string): string | undefined {
  if (!address.startsWith(WIDGET_CARD_RESOURCE_PREFIX)) return undefined
  const raw = address.slice(WIDGET_CARD_RESOURCE_PREFIX.length)
  if (raw === '' || raw.includes('/')) return undefined
  try {
    const decoded = decodeURIComponent(raw).trim()
    return decoded === '' ? undefined : decoded
  } catch {
    // 非法百分号编码按不可识别地址拒绝，不抛给路由分派器（D11）。
    return undefined
  }
}

/** 会话面板里「组件看板」分栏的 id 与排位（排在后台任务 300 之后，D1）。 */
export const SESSION_PANEL_SECTION_ID = 'widget-board'
export const SESSION_PANEL_SECTION_ORDER = 350

/** 会话面板开关上未读提醒圆点的 id 与排位（排在后台任务蓝点 20 之上、forge 红点 100 之下）。 */
export const SESSION_PANEL_INDICATOR_ID = 'widget-board.unread'
export const SESSION_PANEL_INDICATOR_ORDER = 30

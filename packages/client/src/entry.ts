/**
 * 浏览器半边入口（D1、D3、D17）：同步宿主配置、挂载外壳样式表、全页握手中心、侧栏与中栏插槽、
 * 右侧栏停靠/浮窗标签页、会话面板分栏、操作卡片正文、会话工具视图、本地主题切换能力及客户端 `widgetBoard` 服务。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { WidgetBoardSyncedConfig } from '@dsh-widget-board/contracts'
import { PACKAGE_NAME, WIDGET_BOARD_SERVICE_NAME } from '@dsh-widget-board/contracts'
import { registerActionCards } from './action-cards'
import { createClientService } from './native'
import { installFrameHost } from './page-frames'
import { registerPanel } from './panel'
import { registerSessionPanel } from './session-panel'
import { registerSidebarRight } from './sidebar-right'
import { ensureStyle } from './style'
import { bindSyncedConfig } from './synced-config'
import { installThemeCapability } from './theme-switch'
import { registerToolView } from './toolview'

/** 加载器按这个 id 把这份导出交给宿主的浏览器半边。 */
export const name = PACKAGE_NAME

/**
 * 插件读的宿主服务。cordis 只允许读声明过的服务，未声明时读属性会直接抛出；声明之后它等到
 * 服务出现才调用 `apply`，服务一直不出现时插件停在 pending，宿主启动时的检查会报出在等哪一项。
 */
export const inject = ['slots']

/**
 * 浏览器半边：同步配置、样式表、面板、右侧栏、会话面板、操作卡片、工具视图及 `widgetBoard` 服务（D17）。
 *
 * @param ctx - 浏览器半边的根上下文。
 * @param config - 宿主由 Host 侧 `.volatile()` 字段自动同步下发的配置（旧宿主可能省略）。
 */
export function apply(ctx: Context, config?: WidgetBoardSyncedConfig): void {
  ctx.effect(() => bindSyncedConfig(config), 'widget-board: synced config')
  ctx.effect(() => ensureStyle(ctx), 'widget-board: stylesheet')
  // 握手中心整页共用：看板、右侧栏、会话工具视图与自检都经它握手（D3）。
  ctx.effect(() => installFrameHost(), 'widget-board: page frame host')
  ctx.effect(() => registerPanel(ctx), 'widget-board: sidebar row and board page')
  // 右侧栏停靠与浮窗小组件（DSH 0.2.3；旧宿主缺少该服务时静默跳过）。
  ctx.effect(() => registerSidebarRight(ctx), 'widget-board: right sidebar tabs')
  // 会话面板分栏、计数与开关提醒角标（DSH 0.2.3；旧宿主缺少该插槽时静默跳过）。
  ctx.effect(() => registerSessionPanel(ctx), 'widget-board: session panel')
  // 回答下方的操作卡片正文（DSH 0.2.3；旧宿主缺少该服务时静默跳过）。
  ctx.effect(() => registerActionCards(ctx), 'widget-board: action cards')
  // 会话里 `widget_show` 与 `widget_define` 的结果直接画出组件（D9）。
  ctx.effect(() => registerToolView(ctx), 'widget-board: tool views')
  // 主题能力在浏览器侧接管：组件按下开关时，整页的新配色从卡片里的那一点展开（D29）。
  ctx.effect(() => installThemeCapability(ctx), 'widget-board: theme capability')
  // 原生组件的登记处先于面板提供：提供方在启动早期就能注册，登记项随插件卸载撤下。
  const provide = (ctx as { provide?: (name: string, value: unknown) => void }).provide
  if (typeof provide === 'function') provide.call(ctx, WIDGET_BOARD_SERVICE_NAME, createClientService())
}

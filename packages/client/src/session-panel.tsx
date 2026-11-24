/**
 * 会话面板分栏与未读提醒角标（DSH 0.2.3 `dsh-client-ui-session-panel`，D1）：
 * - `conversation.session.panel.section`：列出当前看板上的小组件，点击在右侧栏打开，支持浮窗打开与跳转看板；
 * - `conversation.session.panel.section.actions`：在分栏标题尾部显示只读卡片数；
 * - `conversation.session.panel.indicator`：面板收起且存在未读通知时，在开关角点亮状态圆点。
 */
import { createElement, useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {
  SessionPanelFoldProps,
  SessionPanelIndicatorProps,
  SessionPanelSectionProps,
} from '@dsh-widget-board/contracts'
import {
  SESSION_PANEL_FOLD_FACTORY,
  SESSION_PANEL_INDICATOR_ID,
  SESSION_PANEL_INDICATOR_ORDER,
  SESSION_PANEL_INDICATOR_SLOT,
  SESSION_PANEL_SECTION_ACTIONS_SLOT,
  SESSION_PANEL_SECTION_ID,
  SESSION_PANEL_SECTION_ORDER,
  SESSION_PANEL_SECTION_SLOT,
  layoutOf,
  sidebarRightOf,
  slotsOf,
} from '@dsh-widget-board/contracts'
import { t } from './copy'
import { BoardGlyph, useNotificationBadge } from './panel-trailing'
import {
  activeBoardOf,
  cardDisplayTitle,
  openBoardPanel,
  openCardInRightSidebar,
  useLiveWorkspace,
} from './workspace-live'

/** 默认展示的最大卡片行数；至少能折叠 2 行时才出现收起控件。 */
const VISIBLE_LIMIT = 5
const MIN_FOLD_COUNT = 2

/** 会话面板分栏正文：无卡片或插件停用时返回 `null`，面板据此隐藏标题。 */
function SessionPanelSection({
  context,
  presentation,
  dismissOverlay,
  renderFactorySlot,
}: SessionPanelSectionProps & { context: Context }): ReactNode {
  const { enabled, snapshot } = useLiveWorkspace()
  const [expanded, setExpanded] = useState(false)
  const board = activeBoardOf(snapshot)

  const closeIfOverlay = useCallback((): void => {
    if (presentation === 'overlay') dismissOverlay()
  }, [dismissOverlay, presentation])

  const openCard = useCallback((instanceId: string, destination: 'sidebar' | 'float'): void => {
    if (!openCardInRightSidebar(context, instanceId, destination)) {
      openBoardPanel(context)
    }
    closeIfOverlay()
  }, [closeIfOverlay, context])

  const openBoard = useCallback((): void => {
    openBoardPanel(context)
    closeIfOverlay()
  }, [closeIfOverlay, context])

  if (!enabled || board === undefined || board.instances.length === 0) return null

  const canPin = sidebarRightOf(context) !== undefined
  const canOpenBoard = layoutOf(context) !== undefined
  const foldable = board.instances.length >= VISIBLE_LIMIT + MIN_FOLD_COUNT
  const visible = foldable && !expanded ? board.instances.slice(0, VISIBLE_LIMIT) : board.instances
  const hiddenCount = board.instances.length - visible.length
  const foldLabel = expanded
    ? t('sessionPanelShowLess')
    : t('sessionPanelShowMore').replace('{n}', String(hiddenCount))
  const foldProps: SessionPanelFoldProps = {
    expanded,
    label: foldLabel,
    name: t('sessionPanelCardsAria'),
    onToggle: () => { setExpanded((previous) => !previous) },
  }
  const hostFold = foldable && typeof renderFactorySlot === 'function'
    ? renderFactorySlot(SESSION_PANEL_FOLD_FACTORY, foldProps) as ReactNode
    : null

  return (
    <div className="dsh-widget-board__session-list" data-dsh-widget-board-session-section="">
      {visible.map((instance) => {
        const widget = snapshot?.widgets[instance.widget]
        const title = cardDisplayTitle(instance, widget)
        return (
          <div
            key={instance.id}
            data-session-panel-row=""
            data-dsh-widget-board-session-card={instance.id}
          >
            <button
              type="button"
              data-row-part="body"
              onClick={() => { openCard(instance.id, 'sidebar') }}
            >
              <span data-row-part="icon"><BoardGlyph size={14} /></span>
              <span data-row-part="content">
                <span data-row-part="lines">{title}</span>
                <span data-row-part="detail">{instance.widget}</span>
              </span>
            </button>
            {canPin
              ? (
                <span data-row-part="menu">
                  <button
                    type="button"
                    className="dsh-widget-board__sidebar-btn"
                    title={t('openFloating')}
                    aria-label={`${title} · ${t('openFloating')}`}
                    onClick={() => { openCard(instance.id, 'float') }}
                  >
                    {t('openFloating')}
                  </button>
                </span>
              )
              : null}
          </div>
        )
      })}
      {foldable
        ? (hostFold ?? (
          <div data-session-panel-row="">
            <button type="button" data-row-part="body" onClick={foldProps.onToggle}>
              <span data-row-part="content">
                <span data-row-part="lines">{foldLabel}</span>
              </span>
            </button>
          </div>
        ))
        : null}
      {canOpenBoard
        ? (
          <div data-session-panel-row="" data-dsh-widget-board-session-open="">
            <button type="button" data-row-part="body" onClick={openBoard}>
              <span data-row-part="icon"><BoardGlyph size={14} /></span>
              <span data-row-part="content">
                <span data-row-part="lines">{t('openBoard')}</span>
                <span data-row-part="detail">{board.title}</span>
              </span>
            </button>
          </div>
        )
        : null}
    </div>
  )
}

/** 分栏标题尾部的只读卡片计数。 */
function SessionPanelSectionActions(): ReactNode {
  const { enabled, snapshot } = useLiveWorkspace()
  const board = activeBoardOf(snapshot)
  if (!enabled || board === undefined || board.instances.length === 0) return null
  return (
    <span className="dsh-widget-board__session-count" data-dsh-widget-board-session-count="">
      {board.instances.length}
    </span>
  )
}

/** 会话面板收起时的未读提醒圆点。 */
function SessionPanelIndicator({ panelShown }: SessionPanelIndicatorProps): ReactNode {
  const { unread, open } = useNotificationBadge()
  if (panelShown || !open) return null
  return (
    <span className="dsh-widget-board__session-indicator" data-dsh-widget-board-session-indicator="">
      <span className="dsh-widget-board__sr-only">
        {t('sessionPanelUnreadLabel').replace('{n}', String(unread))}
      </span>
    </span>
  )
}

/**
 * 向宿主会话面板注册分栏、标题尾部计数与开关提醒圆点；旧宿主缺少这些插槽时静默跳过（D1、D11）。
 *
 * @param ctx - 浏览器半边的根上下文。
 * @returns 释放函数。
 */
export function registerSessionPanel(ctx: Context): () => void {
  const slots = slotsOf(ctx)
  const Section = (props: SessionPanelSectionProps): ReactNode => createElement(SessionPanelSection, { ...props, context: ctx })
  const disposers = [
    slots.inject(SESSION_PANEL_SECTION_SLOT, () => slots.register({
      name: SESSION_PANEL_SECTION_SLOT,
      id: SESSION_PANEL_SECTION_ID,
      order: SESSION_PANEL_SECTION_ORDER,
      label: () => t('sessionPanelTitle'),
    }, Section)),
    slots.inject(SESSION_PANEL_SECTION_ACTIONS_SLOT, () => slots.register({
      name: SESSION_PANEL_SECTION_ACTIONS_SLOT,
      key: SESSION_PANEL_SECTION_ID,
    }, SessionPanelSectionActions)),
    slots.inject(SESSION_PANEL_INDICATOR_SLOT, () => slots.register({
      name: SESSION_PANEL_INDICATOR_SLOT,
      id: SESSION_PANEL_INDICATOR_ID,
      order: SESSION_PANEL_INDICATOR_ORDER,
    }, SessionPanelIndicator)),
  ]
  return () => {
    for (const dispose of disposers.splice(0).reverse()) dispose()
  }
}

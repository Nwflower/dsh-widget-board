/**
 * 右侧栏停靠与浮窗小组件（D1、D3、D16）：
 * - 向 `ctx.sidebarRightTabs` 注册「组件看板速览」与「单张卡片查看器」两个标签页类型；
 * - 引导页展示组件看板入口，单张卡片用 `dsh-resource://widget-board/card/<id>` 寻址，支持
 *   在右侧栏常驻停靠、以独立浮窗打开，并在会话重开后由宿主按资源地址自动恢复。
 */
import { createElement, useCallback, useEffect } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { SidebarRightTabSlotProps } from '@dsh-widget-board/contracts'
import {
  SIDEBAR_RIGHT_TAB_SLOT,
  SIDEBAR_RIGHT_TAB_TITLE_SLOT,
  WIDGET_BOARD_RIGHT_TAB_ID,
  WIDGET_BOARD_RIGHT_TAB_KIND,
  WIDGET_CARD_RESOURCE_PATTERN,
  WIDGET_CARD_RIGHT_TAB_ID,
  WIDGET_CARD_RIGHT_TAB_KIND,
  injectOptional,
  layoutOf,
  sidebarRightTabsOf,
  slotsOf,
  widgetCardIdFromAddress,
  widgetCardResourceAddress,
} from '@dsh-widget-board/contracts'
import tokens from '@dsh-widget-board/contracts/tokens.json'
import { CardSurface } from './card-surface'
import { t } from './copy'
import { frameHostOf } from './page-frames'
import { BoardGlyph } from './panel-trailing'
import { saveInstanceState } from './snapshot'
import { useBoxSize, useTheme } from './view-hooks'
import {
  activeBoardOf,
  cardDisplayTitle,
  findCardInWorkspace,
  openBoardPanel,
  pushCardNotification,
  useLiveWorkspace,
} from './workspace-live'

const TOKENS = tokens as { radius: { card: string }, motion: { fast: string, 'ease-standard': string } }
const STAGE_STYLE = {
  '--w-radius-card': TOKENS.radius.card,
  '--w-motion-fast': TOKENS.motion.fast,
  '--w-motion-ease-standard': TOKENS.motion['ease-standard'],
} as CSSProperties

/** 右侧栏「看板速览」标签页正文：列出当前看板卡片，一键停靠到右侧栏或弹出浮窗。 */
function BoardOverviewTab({ context, useTabInfo }: SidebarRightTabSlotProps & { context: Context }): ReactNode {
  const info = useTabInfo()
  const { enabled, snapshot, failure, reload } = useLiveWorkspace()
  const board = activeBoardOf(snapshot)
  const canOpenBoard = layoutOf(context) !== undefined

  useEffect(() => info.tab.actions.bindCommands({ refresh: reload }), [info.tab.actions, reload])

  const openCard = useCallback((instanceId: string, destination: 'sidebar' | 'float'): void => {
    info.tab.actions.openResource(widgetCardResourceAddress(instanceId), {
      destination,
      revealIfOpened: true,
    })
  }, [info.tab.actions])

  return (
    <section className="dsh-widget-board__sidebar-pane" data-dsh-widget-board-sidebar-board="">
      <header className="dsh-widget-board__sidebar-header">
        <h2 className="dsh-widget-board__sidebar-title">{board?.title ?? t('sidebarGuideTitle')}</h2>
        <div className="dsh-widget-board__sidebar-actions">
          <button
            type="button"
            className="dsh-widget-board__sidebar-btn"
            onClick={reload}
            disabled={!enabled}
            aria-keyshortcuts={info.tab.refreshShortcut?.aria}
          >
            {t('refresh')}
          </button>
          {canOpenBoard
            ? (
              <button type="button" className="dsh-widget-board__sidebar-btn" onClick={() => { openBoardPanel(context) }}>
                {t('openBoard')}
              </button>
            )
            : null}
        </div>
      </header>
      {!enabled
        ? <p className="dsh-widget-board__sidebar-note">{t('boardDisabled')}</p>
        : failure !== null
          ? <p className="dsh-widget-board__sidebar-note">{failure}</p>
          : board === undefined
            ? <p className="dsh-widget-board__sidebar-note">{t('loading')}</p>
            : board.instances.length === 0
              ? <p className="dsh-widget-board__sidebar-note">{t('empty')}</p>
              : (
                <>
                  <p className="dsh-widget-board__sidebar-note">{t('sidebarPickCard')}</p>
                  <ul className="dsh-widget-board__sidebar-list">
                    {board.instances.map((instance) => {
                      const widget = snapshot?.widgets[instance.widget]
                      const title = cardDisplayTitle(instance, widget)
                      return (
                        <li
                          key={instance.id}
                          className="dsh-widget-board__sidebar-card-row"
                          data-dsh-widget-board-sidebar-card={instance.id}
                        >
                          <div className="dsh-widget-board__sidebar-card-meta">
                            <span className="dsh-widget-board__sidebar-card-name">{title}</span>
                            <span className="dsh-widget-board__sidebar-card-sub">{instance.widget}</span>
                          </div>
                          <div className="dsh-widget-board__sidebar-actions">
                            <button
                              type="button"
                              className="dsh-widget-board__sidebar-btn"
                              onClick={() => { openCard(instance.id, 'sidebar') }}
                            >
                              {t('openInSidebar')}
                            </button>
                            <button
                              type="button"
                              className="dsh-widget-board__sidebar-btn"
                              onClick={() => { openCard(instance.id, 'float') }}
                            >
                              {t('openFloating')}
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
    </section>
  )
}

/** 右侧栏单张卡片标签页的芯片标题：跟随当前语言与卡片名称。 */
function CardRightTabTitle({ useTabInfo }: SidebarRightTabSlotProps): ReactNode {
  const info = useTabInfo()
  const { snapshot } = useLiveWorkspace()
  const instanceId = widgetCardIdFromAddress(info.tab.contentId)
  const found = instanceId === undefined ? undefined : findCardInWorkspace(snapshot, instanceId)
  const title = found === undefined ? t('sidebarTabCardTitle') : cardDisplayTitle(found.instance, found.widget)
  return (
    <span className="dsh-widget-board__sidebar-tab-title">
      <BoardGlyph size={14} />
      <span>{title}</span>
    </span>
  )
}

/** 右侧栏单张卡片查看器正文：复用 `CardSurface` 渲染真实沙箱或原生组件，支持停靠与浮窗互切。 */
function CardRightTabBody({ context, useTabInfo }: SidebarRightTabSlotProps & { context: Context }): ReactNode {
  const info = useTabInfo()
  const theme = useTheme(context)
  const frames = frameHostOf()
  const { enabled, snapshot, failure, reload } = useLiveWorkspace()
  const { ref, width, height } = useBoxSize()
  const instanceId = widgetCardIdFromAddress(info.tab.contentId)
  const found = instanceId === undefined ? undefined : findCardInWorkspace(snapshot, instanceId)
  const canOpenBoard = layoutOf(context) !== undefined

  useEffect(() => {
    frames.broadcast(theme)
  }, [frames, theme])

  useEffect(() => info.tab.actions.bindCommands({ refresh: reload }), [info.tab.actions, reload])

  const onState = useCallback(async (id: string, patch: unknown): Promise<void> => {
    await saveInstanceState(id, patch)
  }, [])

  const switchDestination = useCallback((): void => {
    if (instanceId === undefined) return
    info.tab.actions.openResource(widgetCardResourceAddress(instanceId), {
      destination: info.panel.isFloating ? 'sidebar' : 'float',
      revealIfOpened: true,
    })
  }, [info.panel.isFloating, info.tab.actions, instanceId])

  const title = found === undefined ? t('sidebarTabCardTitle') : cardDisplayTitle(found.instance, found.widget)

  return (
    <section
      className="dsh-widget-board__sidebar-pane"
      data-dsh-widget-board-sidebar-widget={instanceId ?? ''}
      data-dsh-widget-board-view=""
    >
      <header className="dsh-widget-board__sidebar-header">
        <h2 className="dsh-widget-board__sidebar-title">{title}</h2>
        <div className="dsh-widget-board__sidebar-actions">
          {instanceId === undefined
            ? null
            : (
              <button type="button" className="dsh-widget-board__sidebar-btn" onClick={switchDestination}>
                {info.panel.isFloating ? t('openInSidebar') : t('openFloating')}
              </button>
            )}
          {canOpenBoard
            ? (
              <button type="button" className="dsh-widget-board__sidebar-btn" onClick={() => { openBoardPanel(context) }}>
                {t('openBoard')}
              </button>
            )
            : null}
        </div>
      </header>
      {!enabled
        ? <p className="dsh-widget-board__sidebar-note">{t('boardDisabled')}</p>
        : failure !== null
          ? <p className="dsh-widget-board__sidebar-note">{failure}</p>
          : snapshot === null
            ? <p className="dsh-widget-board__sidebar-note">{t('loading')}</p>
            : found === undefined || found.widget === undefined
              ? <p className="dsh-widget-board__sidebar-note">{t('sidebarCardMissing')}</p>
              : (
                <div ref={ref} className="dsh-widget-board__sidebar-stage" style={STAGE_STYLE}>
                  <CardSurface
                    instance={found.instance}
                    widget={found.widget}
                    placement={{
                      id: found.instance.id,
                      x: 0,
                      y: 0,
                      width: width > 0 ? width : 320,
                      height: height > 0 ? height : 260,
                      columns: 1,
                    }}
                    theme={theme}
                    frames={frames}
                    onState={onState}
                    onNotify={pushCardNotification}
                    paused={!info.tab.visible}
                  />
                </div>
              )}
    </section>
  )
}

/**
 * 向宿主右侧栏注册看板速览页与单张卡片查看器；旧宿主或无右侧栏环境自动跳过（D1、D11）。
 *
 * @param ctx - 浏览器半边的根上下文。
 * @returns 释放函数。
 */
export function registerSidebarRight(ctx: Context): () => void {
  return injectOptional(ctx, ['sidebarRightTabs'], (scoped) => {
    const tabs = sidebarRightTabsOf(scoped)
    if (tabs === undefined) return
    const slots = slotsOf(ctx)
    const BoardBody = (props: SidebarRightTabSlotProps): ReactNode => createElement(BoardOverviewTab, { ...props, context: ctx })
    const CardBody = (props: SidebarRightTabSlotProps): ReactNode => createElement(CardRightTabBody, { ...props, context: ctx })
    const disposers = [
      tabs.register({
        id: WIDGET_BOARD_RIGHT_TAB_ID,
        kind: WIDGET_BOARD_RIGHT_TAB_KIND,
        multiple: false,
        keepMounted: false,
        title: () => t('sidebarGuideTitle'),
        guide: [{
          id: 'board',
          order: 40,
          title: () => t('sidebarGuideTitle'),
          description: () => t('sidebarGuideDescription'),
          icon: BoardGlyph,
        }],
      }),
      tabs.register({
        id: WIDGET_CARD_RIGHT_TAB_ID,
        kind: WIDGET_CARD_RIGHT_TAB_KIND,
        multiple: true,
        keepMounted: true,
        patterns: [WIDGET_CARD_RESOURCE_PATTERN],
        priority: 'extension',
        canOpen: (address) => widgetCardIdFromAddress(address) !== undefined,
        title: () => t('sidebarTabCardTitle'),
      }),
      slots.inject(SIDEBAR_RIGHT_TAB_SLOT, () => {
        const offBoard = slots.register({ name: SIDEBAR_RIGHT_TAB_SLOT, key: WIDGET_BOARD_RIGHT_TAB_ID }, BoardBody)
        const offCard = slots.register({ name: SIDEBAR_RIGHT_TAB_SLOT, key: WIDGET_CARD_RIGHT_TAB_ID }, CardBody)
        return () => {
          offCard()
          offBoard()
        }
      }),
      slots.inject(SIDEBAR_RIGHT_TAB_TITLE_SLOT, () => slots.register({
        name: SIDEBAR_RIGHT_TAB_TITLE_SLOT,
        key: WIDGET_CARD_RIGHT_TAB_ID,
      }, CardRightTabTitle)),
    ]
    return () => {
      for (const dispose of disposers.splice(0).reverse()) dispose()
    }
  })
}

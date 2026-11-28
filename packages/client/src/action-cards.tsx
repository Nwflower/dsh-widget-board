/**
 * 浏览器端操作卡片正文（DSH 0.2.3 `@deepseek-ai/dsh-client-ui-action-cards`，D1、D9）：
 * - 注册 `widget_board_place` 提议卡片的交互界面与双语字典；
 * - 用户点击「添加到看板」后由宿主落盘，放置完成后可直接一键固定到右侧栏、浮窗打开或切换看板。
 */
import { createElement, useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { ClientActionCardBodyProps } from '@dsh-widget-board/contracts'
import {
  ACTION_CARD_LOCALE_NS,
  WIDGET_BOARD_PLACE_ACTION,
  clientActionCardsOf,
  injectOptional,
  layoutOf,
  localeOf,
  parseWidgetPlaceActionDetails,
  sidebarRightOf,
} from '@dsh-widget-board/contracts'
import { t as localText } from './copy'
import { openBoardPanel, openCardInRightSidebar } from './workspace-live'

/** 注册给宿主 `ctx.locale` 的操作卡片双语字典。 */
const ACTION_CARD_DICTS: Record<string, Record<string, string>> = {
  zh: {
    place: '添加到看板',
    placing: '正在添加…',
    dismiss: '暂不需要',
    placed: '已添加到看板',
    dismissed: '已忽略该提议',
    failed: '添加失败，可以重试',
    unavailable: '该操作当前不可用',
    transport: '请求未能送达宿主，请稍后重试',
    widget: '组件',
    board: '目标看板',
    activeBoard: '当前看板',
    openInSidebar: '固定到右侧栏',
    openFloating: '浮窗打开',
    openBoard: '打开看板',
  },
  en: {
    place: 'Add to board',
    placing: 'Adding…',
    dismiss: 'Not now',
    placed: 'Added to board',
    dismissed: 'Dismissed',
    failed: 'Could not add; you can retry',
    unavailable: 'This action is currently unavailable',
    transport: 'Could not reach the host; please retry',
    widget: 'Widget',
    board: 'Target board',
    activeBoard: 'Active board',
    openInSidebar: 'Pin to right sidebar',
    openFloating: 'Open floating',
    openBoard: 'Open board',
  },
}

/** 读取宿主注入的翻译函数；测试替身或字典缺失时回退到本地双语文案。 */
function labelOf(
  translate: ((key: string, params?: Record<string, string>) => string) | undefined,
  key: string,
  fallback: string,
): string {
  if (typeof translate !== 'function') return fallback
  const translated = translate(key)
  return translated === '' || translated === key || translated === `${ACTION_CARD_LOCALE_NS}.${key}`
    ? fallback
    : translated
}

/** 提议放置看板卡片的操作卡片正文。 */
function WidgetPlaceActionCardBody({
  context,
  proposal,
  decision,
  summary,
  fallback,
  act,
  t,
}: ClientActionCardBodyProps & { context: Context }): ReactNode {
  const [busy, setBusy] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const parsed = parseWidgetPlaceActionDetails(proposal.details)

  const run = useCallback(async (verb: 'place' | 'dismiss'): Promise<void> => {
    if (busy) return
    setBusy(true)
    setRefusal(null)
    try {
      const result = await act(verb)
      if (result === undefined) {
        setRefusal(labelOf(t, 'transport', localText('actionCardTransportFailed')))
      } else if (result.status === 'refused') {
        setRefusal(result.reason)
      } else if (result.status === 'unconfirmed') {
        setRefusal(result.reason ?? labelOf(t, 'unavailable', localText('actionCardUnavailable')))
      }
    } catch (error) {
      // 操作请求抛出异常时在卡片上呈现可见失败原因，不让单张卡片把对话区域挂掉（D11）。
      setRefusal(error instanceof Error && error.message !== ''
        ? error.message
        : labelOf(t, 'failed', localText('actionCardFailed')))
    } finally {
      setBusy(false)
    }
  }, [act, busy, t])

  if (!parsed.success) return fallback as ReactNode

  const details = parsed.data
  const phase = decision?.phase
  const placedData = phase === 'placed' ? decision?.data : undefined
  const instanceId = typeof placedData?.instanceId === 'string' ? placedData.instanceId : undefined
  const boardTitle = typeof placedData?.boardTitle === 'string' ? placedData.boardTitle : undefined
  const failedError = phase === 'failed' && typeof decision?.data?.error === 'string'
    ? decision.data.error
    : undefined
  const canPin = instanceId !== undefined && sidebarRightOf(context) !== undefined
  const canOpenBoard = layoutOf(context) !== undefined

  return (
    <div
      className="dsh-widget-board__action-card"
      data-dsh-widget-board-action-card={proposal.cardId}
      data-phase={phase ?? 'open'}
    >
      {summary as ReactNode}
      <div className="dsh-widget-board__action-card-meta">
        <span className="dsh-widget-board__action-card-pill">
          {labelOf(t, 'widget', localText('actionCardWidgetLabel'))}
          {': '}
          {details.widget}
        </span>
        <span className="dsh-widget-board__action-card-pill">
          {labelOf(t, 'board', localText('actionCardBoardLabel'))}
          {': '}
          {boardTitle ?? details.board ?? labelOf(t, 'activeBoard', localText('actionCardActiveBoard'))}
        </span>
      </div>

      {phase === 'placed'
        ? (
          <>
            <p className="dsh-widget-board__action-card-status" data-tone="done">
              {labelOf(t, 'placed', localText('actionCardPlaced'))}
            </p>
            {canPin || canOpenBoard
              ? (
                <div className="dsh-widget-board__action-card-actions">
                  {canPin
                    ? (
                      <>
                        <button
                          type="button"
                          className="dsh-widget-board__sidebar-btn"
                          onClick={() => { openCardInRightSidebar(context, instanceId, 'sidebar') }}
                        >
                          {labelOf(t, 'openInSidebar', localText('openInSidebar'))}
                        </button>
                        <button
                          type="button"
                          className="dsh-widget-board__sidebar-btn"
                          onClick={() => { openCardInRightSidebar(context, instanceId, 'float') }}
                        >
                          {labelOf(t, 'openFloating', localText('openFloating'))}
                        </button>
                      </>
                    )
                    : null}
                  {canOpenBoard
                    ? (
                      <button
                        type="button"
                        className="dsh-widget-board__sidebar-btn"
                        onClick={() => { openBoardPanel(context) }}
                      >
                        {labelOf(t, 'openBoard', localText('openBoard'))}
                      </button>
                    )
                    : null}
                </div>
              )
              : null}
          </>
        )
        : phase === 'dismissed'
          ? (
            <p className="dsh-widget-board__action-card-status">
              {labelOf(t, 'dismissed', localText('actionCardDismissed'))}
            </p>
          )
          : (
            <>
              {failedError !== undefined || refusal !== null
                ? (
                  <p className="dsh-widget-board__action-card-status" data-tone="error">
                    {refusal ?? failedError ?? labelOf(t, 'failed', localText('actionCardFailed'))}
                  </p>
                )
                : null}
              <div className="dsh-widget-board__action-card-actions">
                <button
                  type="button"
                  className="dsh-widget-board__action-card-primary"
                  disabled={busy}
                  onClick={() => { void run('place') }}
                >
                  {busy
                    ? labelOf(t, 'placing', localText('actionCardPlacing'))
                    : labelOf(t, 'place', localText('actionCardPlace'))}
                </button>
                <button
                  type="button"
                  className="dsh-widget-board__action-card-secondary"
                  disabled={busy}
                  onClick={() => { void run('dismiss') }}
                >
                  {labelOf(t, 'dismiss', localText('actionCardDismiss'))}
                </button>
              </div>
            </>
          )}
    </div>
  )
}

/**
 * 向浏览器端操作卡片注册表登记正文与语言字典；旧宿主缺少 `actionCards` 服务时跳过（D1、D11）。
 *
 * @param ctx - 浏览器根上下文。
 * @returns 释放函数。
 */
export function registerActionCards(ctx: Context): () => void {
  return injectOptional(ctx, ['actionCards'], (scoped) => {
    const actionCards = clientActionCardsOf(scoped)
    if (actionCards === undefined) return
    const disposers: Array<() => void> = []
    const locale = localeOf(ctx) ?? localeOf(scoped)
    if (locale !== undefined) {
      disposers.push(locale.register(ACTION_CARD_LOCALE_NS, ACTION_CARD_DICTS))
    }
    const Body = (props: ClientActionCardBodyProps): ReactNode => createElement(WidgetPlaceActionCardBody, { ...props, context: ctx })
    disposers.push(actionCards.register({
      action: WIDGET_BOARD_PLACE_ACTION,
      locale: ACTION_CARD_LOCALE_NS,
      Body,
    }))
    return () => {
      for (const dispose of disposers.splice(0).reverse()) dispose()
    }
  })
}

/**
 * 共享的工作区实时快照订阅与跨表面导航辅助（D1、D18）：
 * 右侧栏标签页、会话面板分栏与设置页复用同一条 SSE 与快照状态，避免重复建连接和代码重复。
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type {
  Board,
  BoardEventFrame,
  BoardInstance,
  SidebarRightDestination,
  WidgetNotification,
  WidgetSummary,
  WorkspaceSnapshot,
} from '@dsh-widget-board/contracts'
import {
  WIDGET_BOARD_PANEL_ID,
  layoutOf,
  sidebarRightOf,
  widgetCardResourceAddress,
} from '@dsh-widget-board/contracts'
import { textOf } from './copy'
import { subscribeLive } from './live'
import { mergeEvent, needsSnapshot } from './merge'
import { noticeOf, notificationStore } from './notifications'
import { fetchWorkspace } from './snapshot'
import { isBoardEnabled, subscribeBoardEnabled, useBoardEnabled } from './synced-config'

/** 共享快照存储的状态。 */
interface LiveWorkspaceState {
  readonly snapshot: WorkspaceSnapshot | null
  readonly failure: string | null
}

let state: LiveWorkspaceState = { snapshot: null, failure: null }
const listeners = new Set<() => void>()
let stopLive: (() => void) | null = null
let stopConfig: (() => void) | null = null
let inFlight = false

function emit(): void {
  for (const listener of [...listeners]) listener()
}

function setState(next: LiveWorkspaceState): void {
  state = next
  emit()
}

/** 写入一份已经从宿主读回的新工作区快照。 */
export function applyWorkspaceSnapshot(next: WorkspaceSnapshot): void {
  setState({ snapshot: next, failure: null })
}

/** 写入一次工作区读写的可见错误，保留已有快照。 */
export function setWorkspaceFailure(message: string | null): void {
  setState({ snapshot: state.snapshot, failure: message })
}

/** 重新拉取工作区快照；总开关关闭时跳过请求。 */
export function reloadWorkspaceSnapshot(): void {
  if (!isBoardEnabled() || inFlight) return
  inFlight = true
  fetchWorkspace().then(
    (next) => {
      inFlight = false
      applyWorkspaceSnapshot(next)
    },
    (error: Error) => {
      inFlight = false
      setWorkspaceFailure(error.message)
    },
  )
}

function handleFrame(frame: BoardEventFrame): void {
  if (needsSnapshot(frame)) {
    reloadWorkspaceSnapshot()
    return
  }
  if (state.snapshot === null) return
  setState({ snapshot: mergeEvent(state.snapshot, frame), failure: null })
}

function syncConnection(): void {
  if (listeners.size === 0 || !isBoardEnabled()) {
    stopLive?.()
    stopLive = null
    return
  }
  if (stopLive === null) {
    stopLive = subscribeLive(handleFrame)
    reloadWorkspaceSnapshot()
  }
}

function subscribeWorkspace(listener: () => void): () => void {
  const wasEmpty = listeners.size === 0
  listeners.add(listener)
  if (wasEmpty) {
    stopConfig = subscribeBoardEnabled(syncConnection)
    syncConnection()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopLive?.()
      stopLive = null
      stopConfig?.()
      stopConfig = null
    }
  }
}

/** 供单元测试重置模块级共享状态。 */
export function resetLiveWorkspace(): void {
  stopLive?.()
  stopLive = null
  stopConfig?.()
  stopConfig = null
  listeners.clear()
  inFlight = false
  state = { snapshot: null, failure: null }
}

/**
 * 订阅宿主工作区实时快照：所有挂载中的新表面共用一条 SSE 与一份内存状态。
 */
export function useLiveWorkspace(): {
  readonly enabled: boolean
  readonly snapshot: WorkspaceSnapshot | null
  readonly failure: string | null
  readonly apply: (next: WorkspaceSnapshot) => void
  readonly reload: () => void
  readonly setFailure: (message: string | null) => void
} {
  const enabled = useBoardEnabled()
  const current = useSyncExternalStore(subscribeWorkspace, () => state, () => state)
  const reload = useCallback(() => { reloadWorkspaceSnapshot() }, [])
  return {
    enabled,
    snapshot: current.snapshot,
    failure: current.failure,
    apply: applyWorkspaceSnapshot,
    reload,
    setFailure: setWorkspaceFailure,
  }
}

/** 找出工作区中当前激活的看板。 */
export function activeBoardOf(snapshot: WorkspaceSnapshot | null): Board | undefined {
  if (snapshot === null) return undefined
  return snapshot.boards.find((board) => board.id === snapshot.active) ?? snapshot.boards[0]
}

/** 在全部看板中按实例 id 找到一张卡片、它所在的看板与对应的组件摘要。 */
export function findCardInWorkspace(snapshot: WorkspaceSnapshot | null, instanceId: string): {
  readonly board: Board
  readonly instance: BoardInstance
  readonly widget: WidgetSummary | undefined
} | undefined {
  if (snapshot === null || instanceId === '') return undefined
  for (const board of snapshot.boards) {
    const instance = board.instances.find((item) => item.id === instanceId)
    if (instance !== undefined) {
      return { board, instance, widget: snapshot.widgets[instance.widget] }
    }
  }
  return undefined
}

/** 返回卡片面向用户展示的本地化标题。 */
export function cardDisplayTitle(instance: BoardInstance, widget: WidgetSummary | undefined): string {
  return widget === undefined ? instance.widget : textOf(widget.title)
}

/** 在宿主右侧栏停靠或浮窗中打开一张卡片；宿主未提供右侧栏时返回 `false`。 */
export function openCardInRightSidebar(
  context: unknown,
  instanceId: string,
  destination: SidebarRightDestination,
): boolean {
  const sidebar = sidebarRightOf(context)
  if (sidebar === undefined) return false
  sidebar.openResource(widgetCardResourceAddress(instanceId), {
    destination,
    revealIfOpened: true,
  })
  return true
}

/** 在宿主中栏切换到组件看板；宿主未提供布局控制器时返回 `false`。 */
export function openBoardPanel(context: unknown): boolean {
  const layout = layoutOf(context)
  if (layout === undefined) return false
  layout.selectPanel(WIDGET_BOARD_PANEL_ID)
  return true
}

/** 将一条组件通知推入页面共享通知栏（D7）。 */
export function pushCardNotification(
  instance: BoardInstance,
  widget: WidgetSummary,
  notification: WidgetNotification,
): void {
  const widgetTitle = textOf(widget.title)
  notificationStore.push({
    instanceId: instance.id,
    widgetId: instance.widget,
    widgetTitle,
    ...noticeOf(notification, widgetTitle),
  })
}

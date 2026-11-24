/**
 * 浏览器侧同步配置状态（DSH 0.2.3 `SyncedConfig`）：接收 Host 侧 `.volatile()` 字段的实时下发，
 * 让看板页、设置页、会话面板与右侧栏无需发请求就能同步响应总开关变化。
 */
import { useSyncExternalStore } from 'react'
import type { WidgetBoardSyncedConfig } from '@dsh-widget-board/contracts'
import { readSyncedConfig } from '@dsh-widget-board/contracts'

/** 浏览器半边当前生效的总开关状态；旧宿主未下发配置时默认开启。 */
let currentEnabled = true
const listeners = new Set<() => void>()

function publish(next: boolean): void {
  if (next === currentEnabled) return
  currentEnabled = next
  for (const listener of [...listeners]) listener()
}

/**
 * 绑定宿主通过 `apply(ctx, config)` 传入的同步配置；拆除时恢复默认并退订。
 *
 * @param config - 宿主下发的同步配置对象（旧宿主可能为 `undefined`）。
 * @returns 清理函数。
 */
export function bindSyncedConfig(config: WidgetBoardSyncedConfig | undefined): () => void {
  const ref = config?.enabled
  const sync = (): void => {
    publish(readSyncedConfig(ref, true))
  }
  sync()
  const unsubscribe = typeof ref?.subscribe === 'function' ? ref.subscribe(sync) : undefined
  return () => {
    unsubscribe?.()
    publish(true)
  }
}

/** 读取当前总开关状态。 */
export function isBoardEnabled(): boolean {
  return currentEnabled
}

/** 订阅总开关状态变化。 */
export function subscribeBoardEnabled(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** 在 React 组件中响应式读取总开关状态。 */
export function useBoardEnabled(): boolean {
  return useSyncExternalStore(subscribeBoardEnabled, isBoardEnabled, () => true)
}

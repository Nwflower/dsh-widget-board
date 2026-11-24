/**
 * 侧栏面板行尾徽标与共享图标（D1、D7、D10）：
 * - DSH 0.2.3 的 `sidebar.panellist.trailing` 插槽接管未读通知计数：展开态排在标题之后、悬停时
 *   让位给取消固定按钮，收起窄栏定位于图标右上角。
 * - 行尾区域内不放交互元素，装饰性数字标 `aria-hidden`，可读摘要放在视觉隐藏文本里。
 * - 旧宿主未提供该插槽时，由 `PanelIcon` 维持内嵌徽标回退。
 */
import { useSyncExternalStore } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { PanelTrailingProps } from '@dsh-widget-board/contracts'
import tokens from '@dsh-widget-board/contracts/tokens.json'
import { t } from './copy'
import { notificationStore } from './notifications'

/** 徽标的时长、距离、颜色与曲线读同一份令牌（D10）。 */
const MOTION = (tokens as { motion: Record<string, string> }).motion
const COLOR = (tokens as { color: Record<string, string> }).color
export const BADGE_STYLE = {
  '--w-motion-badge-slide': MOTION['badge-slide'],
  '--w-motion-badge-pop': MOTION['badge-pop'],
  '--w-motion-badge-pop-close': MOTION['badge-pop-close'],
  '--w-motion-badge-fade': MOTION['badge-fade'],
  '--w-motion-badge-fade-close': MOTION['badge-fade-close'],
  '--w-motion-badge-blur': MOTION['badge-blur'],
  '--w-motion-badge-offset-x': MOTION['badge-offset-x'],
  '--w-motion-badge-offset-y': MOTION['badge-offset-y'],
  '--w-motion-ease-smooth': MOTION['ease-smooth'],
  '--w-motion-ease-pop': MOTION['ease-pop'],
  '--w-motion-ease-standard': MOTION['ease-standard'],
  '--w-color-accent': COLOR.accent,
  '--w-color-on-accent': COLOR['on-accent'],
} as CSSProperties

/** 宿主是否已声明并挂载 `sidebar.panellist.trailing` 插槽。 */
let trailingMounted = false
const trailingListeners = new Set<() => void>()

/** 标记宿主行尾插槽的挂载状态；`PanelIcon` 据此决定是否省略内嵌回退徽标。 */
export function setTrailingMounted(mounted: boolean): void {
  if (trailingMounted === mounted) return
  trailingMounted = mounted
  for (const listener of [...trailingListeners]) listener()
}

/** 订阅宿主是否接管了行尾徽标。 */
export function useTrailingMounted(): boolean {
  return useSyncExternalStore(
    (listener) => {
      trailingListeners.add(listener)
      return () => { trailingListeners.delete(listener) }
    },
    () => trailingMounted,
    () => false,
  )
}

/** 从共享通知登记处读出未读数、文案摘要与显示数字。 */
export function useNotificationBadge(): {
  unread: number
  open: boolean
  summary: string
  text: string
} {
  const unread = useSyncExternalStore(notificationStore.subscribe, notificationStore.unread, () => 0)
  const open = unread > 0
  const latest = notificationStore.entries()[0]
  const summary = latest === undefined
    ? `${String(unread)} ${t('unread')}`
    : `${String(unread)} ${t('unread')}：${latest.title}${latest.body === undefined ? '' : ` · ${latest.body}`}`
  const text = open ? (unread > 99 ? '99+' : String(unread)) : ''
  return { unread, open, summary, text }
}

/** 四格看板矢量图形：侧栏入口、右侧栏引导页与标签芯片共用这一份。 */
export function BoardGlyph({ size = 16, active = false }: { size?: number, active?: boolean }): ReactNode {
  return (
    <svg
      className="dsh-widget-board__icon"
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 1.6 : 1.3}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="1.8" y="2.2" width="5.7" height="4.5" rx="1.2" />
      <rect x="8.5" y="2.2" width="5.7" height="7.3" rx="1.2" />
      <rect x="1.8" y="8.7" width="5.7" height="5.1" rx="1.2" />
      <rect x="8.5" y="11.5" width="5.7" height="2.3" rx="1.2" />
    </svg>
  )
}

/**
 * 侧栏行尾徽标：展开态显示标准圆丸，折叠窄栏缩为紧凑角标；未读归零时隐藏不占位。
 *
 * @param props - 宿主传入的展开态与激活态标志。
 */
export function PanelTrailing({ wide }: PanelTrailingProps): ReactNode {
  const { open, summary, text } = useNotificationBadge()
  return (
    <span
      className="dsh-widget-board__trailing-badge"
      style={BADGE_STYLE}
      data-dsh-widget-board-badge=""
      data-open={open ? 'true' : 'false'}
      data-compact={wide ? 'false' : 'true'}
      hidden={!open}
    >
      <span className="dsh-widget-board__badge-dot" aria-hidden="true">{text}</span>
      {open ? <span className="dsh-widget-board__sr-only">{summary}</span> : null}
    </span>
  )
}

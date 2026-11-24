/**
 * 侧栏「看板」入口图标与旧宿主回退徽标（D7、D10）。
 */
import type { ReactNode } from 'react'
import { notificationStore } from './notifications'
import { BADGE_STYLE, BoardGlyph, useNotificationBadge, useTrailingMounted } from './panel-trailing'

/** 侧栏行图标收到的属性：外壳给边长与选中态。 */
export interface PanelIconProps {
  size: number
  active: boolean
}

/**
 * 侧栏行的图形：四块圆角卡片拼成一块看板。
 *
 * 新版宿主通过 `sidebar.panellist.trailing` 托管未读计数徽标，此处只画图标并保留悬停摘要与
 * 点击清零；旧宿主未提供行尾插槽时，图标右上角继续保留内嵌徽标（D1、D7）。
 */
export function PanelIcon({ size, active }: PanelIconProps): ReactNode {
  const { open, summary, text } = useNotificationBadge()
  const trailingMounted = useTrailingMounted()
  return (
    <span
      className="dsh-widget-board__panel-icon"
      style={BADGE_STYLE}
      data-dsh-widget-board-panel-icon=""
      title={open ? summary : undefined}
      onClick={() => { notificationStore.markAllRead() }}
    >
      <BoardGlyph size={size} active={active} />
      {trailingMounted
        ? null
        : (
          <span
            className="dsh-widget-board__badge"
            data-dsh-widget-board-badge=""
            data-open={open ? 'true' : 'false'}
            role="status"
            aria-live="polite"
            aria-label={open ? summary : undefined}
          >
            <span className="dsh-widget-board__badge-dot" aria-hidden="true">{text}</span>
          </span>
        )}
    </span>
  )
}

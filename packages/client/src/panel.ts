/**
 * 宿主插槽注入（D1、D21）：向侧栏面板列表、行尾徽标、主视图与设置页分区注册组件看板的界面入口。
 */
import { createElement } from 'react'
import type { ReactNode } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import {
  MAIN_SLOT,
  PANEL_ORDER,
  SETTINGS_SECTION_ID,
  SETTINGS_SECTION_ORDER,
  SETTINGS_SECTION_SLOT,
  SIDEBAR_PANELLIST_SLOT,
  SIDEBAR_PANELLIST_TRAILING_SLOT,
  WIDGET_BOARD_PANEL_ID,
  slotsOf,
} from '@dsh-widget-board/contracts'
import type { SettingsSectionProps } from '@dsh-widget-board/contracts'
import { BoardPage } from './board'
import { t } from './copy'
import { PanelIcon } from './panel-icon'
import { PanelTrailing, setTrailingMounted } from './panel-trailing'
import { BoardSettings } from './settings'
import { useBoardEnabled } from './synced-config'

/** 看板被宿主配置停用时在中栏呈现的提示，避免无意义拉取路由。 */
function DisabledBoardPage(): ReactNode {
  return createElement(
    'section',
    { className: 'dsh-widget-board__sidebar-pane', 'data-dsh-widget-board-disabled': '' },
    createElement('p', { className: 'dsh-widget-board__sidebar-note' }, t('boardDisabled')),
  )
}

/**
 * 注册侧栏入口、行尾徽标、中栏页面与设置页里的那一节（D21）。
 *
 * 各处注册都经 `inject` 等宿主声明插槽：本插件与外壳的加载顺序因此不影响结果，宿主没有那个
 * 插槽时这一处不出现，界面照常启动。
 *
 * @param ctx - 浏览器半边的根上下文。
 * @returns 释放函数，随插件卸载解除全部注册。
 */
export function registerPanel(ctx: Context): () => void {
  const slots = slotsOf(ctx)
  /** 看板页跟随宿主主题与同步开关；停用时就地提示（D10）。 */
  const Page = (): ReactNode => (
    useBoardEnabled()
      ? createElement(BoardPage, { context: ctx })
      : createElement(DisabledBoardPage)
  )
  /** 设置页同时出现在「设置」与「插件管理详情页」中，透传上下文用于快捷跳回看板。 */
  const Settings = (props: SettingsSectionProps): ReactNode => createElement(BoardSettings, { ...props, context: ctx })
  const disposers = [
    slots.inject(SIDEBAR_PANELLIST_SLOT, () => slots.register({
      name: SIDEBAR_PANELLIST_SLOT,
      id: WIDGET_BOARD_PANEL_ID,
      order: PANEL_ORDER,
      label: () => t('panelTitle'),
    }, PanelIcon)),
    slots.inject(SIDEBAR_PANELLIST_TRAILING_SLOT, () => {
      setTrailingMounted(true)
      const dispose = slots.register({
        name: SIDEBAR_PANELLIST_TRAILING_SLOT,
        id: WIDGET_BOARD_PANEL_ID,
      }, PanelTrailing)
      return () => {
        setTrailingMounted(false)
        dispose()
      }
    }),
    slots.inject(MAIN_SLOT, () => slots.register({
      name: MAIN_SLOT,
      key: WIDGET_BOARD_PANEL_ID,
    }, Page)),
    // 看板的改名、移除与选中在设置页与标签菜单两处都能做（D21），两处调同一份动作。
    slots.inject(SETTINGS_SECTION_SLOT, () => slots.register({
      name: SETTINGS_SECTION_SLOT,
      id: SETTINGS_SECTION_ID,
      order: SETTINGS_SECTION_ORDER,
      label: () => t('panelTitle'),
    }, Settings)),
  ]
  return () => {
    for (const dispose of disposers.splice(0)) dispose()
  }
}

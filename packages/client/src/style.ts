/**
 * 浏览器半边样式表挂载（D10）：合并外壳各模块 CSS 并在插件生命周期内注入文档头部。
 */
import { PACKAGE_NAME } from '@dsh-widget-board/contracts'
import visual from './visual.css'
import badge from './badge.css'
import board from './board.css'
import composer from './composer.css'
import management from './board-management/management.css'
import dock from './dock.css'
import editor from './editor.css'
import editorPanels from './editor-panels.css'
import inline from './inline.css'
import library from './library.css'
import settings from './settings.css'
import source from './composer/source.css'
import tabs from './tabs.css'
import tool from './tool.css'

/** 看板、标签管理、编辑器、创建器与源码面板共用宿主样式表。 */
const sheet = `${board}\n${tabs}\n${management}\n${settings}\n${editor}\n${editorPanels}\n${composer}\n${dock}\n${library}\n${inline}\n${tool}\n${badge}\n${source}`

/**
 * 把本插件的样式表挂进文档头。
 *
 * 返回的清理函数由 `entry.ts` 的 `ctx.effect` 持有，在插件停用或卸载时移除该 `<style>` 元素。
 *
 * @returns 移除这个样式元素的函数。
 */
export function mountStyle(): () => void {
  const element = document.createElement('style')
  element.dataset.plugin = PACKAGE_NAME
  element.dataset.pluginCss = 'widget-board'
  element.textContent = `${sheet}\n${visual}`
  document.head.append(element)
  return () => element.remove()
}

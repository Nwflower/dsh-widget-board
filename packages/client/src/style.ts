/**
 * 浏览器半边样式表挂载（D10）：合并外壳各模块 CSS。
 *
 * DSH 0.2.3 起浏览器模块经 `meta.stylesheets` 由宿主 `ui-renderer` 统一安装 `<style data-plugin data-path>`
 * 并在卸载或热替换时清理；旧宿主与静态演示页没有 `modules.activeRecords` 时，经 `mountStyle()` 手工挂载同一份样式。
 */
import { PACKAGE_NAME, clientModulesOf } from '@dsh-widget-board/contracts'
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
import surfaces from './surfaces.css'
import tabs from './tabs.css'
import tool from './tool.css'

/** 样式在包内的稳定路径：宿主 `DocumentStyles` 与兜底挂载共用同一个 `data-path`。 */
export const CLIENT_STYLESHEET_PATH = 'packages/client/src/style.css'

/** 看板、标签管理、编辑器、创建器、源码面板与扩展表面共用宿主样式表。 */
export const CLIENT_STYLESHEET = `${board}\n${tabs}\n${management}\n${settings}\n${editor}\n${editorPanels}\n${composer}\n${dock}\n${library}\n${inline}\n${tool}\n${badge}\n${source}\n${surfaces}\n${visual}`

/**
 * 把本插件的样式表挂进文档头；用于静态演示页及未实现 `meta.stylesheets` 的旧宿主。
 *
 * @returns 移除这个样式元素的函数。
 */
export function mountStyle(): () => void {
  const element = document.createElement('style')
  element.dataset.plugin = PACKAGE_NAME
  element.dataset.path = CLIENT_STYLESHEET_PATH
  element.textContent = CLIENT_STYLESHEET
  document.head.append(element)
  return () => element.remove()
}

/**
 * 按宿主能力选择样式所有权：DSH 0.2.3 的 `ui-renderer` 已通过 `meta.stylesheets` 托管时不再重复插节点，
 * 否则在插件生命周期内自行挂载与卸载。
 *
 * @param context - 浏览器根上下文。
 * @returns 清理函数。
 */
export function ensureStyle(context: unknown): () => void {
  if (typeof clientModulesOf(context)?.activeRecords === 'function') return () => {}
  return mountStyle()
}

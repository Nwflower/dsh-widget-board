/**
 * 客户端全部宿主表面注册与适配（D1、D21）：
 * 侧栏面板行与行尾徽标、中栏页面、设置页、右侧栏标签页与资源路由、会话面板分栏与提醒角标、
 * 操作卡片正文与语言字典、同步配置以及样式表托管判断。
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import {
  ACTION_CARD_LOCALE_NS,
  MAIN_SLOT,
  PANEL_ORDER,
  SESSION_PANEL_INDICATOR_ID,
  SESSION_PANEL_INDICATOR_ORDER,
  SESSION_PANEL_INDICATOR_SLOT,
  SESSION_PANEL_SECTION_ACTIONS_SLOT,
  SESSION_PANEL_SECTION_ID,
  SESSION_PANEL_SECTION_ORDER,
  SESSION_PANEL_SECTION_SLOT,
  SETTINGS_SECTION_ID,
  SETTINGS_SECTION_ORDER,
  SETTINGS_SECTION_SLOT,
  SIDEBAR_PANELLIST_SLOT,
  SIDEBAR_PANELLIST_TRAILING_SLOT,
  SIDEBAR_RIGHT_TAB_SLOT,
  SIDEBAR_RIGHT_TAB_TITLE_SLOT,
  WIDGET_BOARD_PANEL_ID,
  WIDGET_BOARD_PLACE_ACTION,
  WIDGET_BOARD_RIGHT_TAB_ID,
  WIDGET_BOARD_RIGHT_TAB_KIND,
  WIDGET_CARD_RESOURCE_PATTERN,
  WIDGET_CARD_RIGHT_TAB_ID,
  WIDGET_CARD_RIGHT_TAB_KIND,
  widgetCardIdFromAddress,
  widgetCardResourceAddress,
} from '@dsh-widget-board/contracts'
import { registerActionCards } from '../src/action-cards'
import { registerPanel } from '../src/panel'
import { registerSessionPanel } from '../src/session-panel'
import { registerSidebarRight } from '../src/sidebar-right'
import { ensureStyle } from '../src/style'
import { bindSyncedConfig, isBoardEnabled } from '../src/synced-config'

/** 一次插槽注册留下的记录。 */
interface Registration {
  slot: string
  options: Record<string, unknown>
  component: unknown
}

/** 构造带可选宿主服务与插槽表的测试上下文。 */
function harness(services: Record<string, unknown> = {}): {
  ctx: Context
  registrations: Registration[]
  released: () => number
} {
  const registrations: Registration[] = []
  const releases: Array<() => void> = []
  const slots = {
    inject(_slot: string, callback: () => () => void): () => void {
      return callback()
    },
    register(options: Record<string, unknown>, component: unknown): () => void {
      registrations.push({ slot: String(options.name), options, component })
      const dispose = vi.fn()
      releases.push(dispose)
      return dispose
    },
  }
  const ctx = {
    slots,
    get(name: string): unknown {
      return services[name]
    },
    inject(deps: readonly string[], callback: (scoped: unknown) => void): { dispose: () => void } {
      if (deps.every((dep) => services[dep] !== undefined)) {
        callback(ctx)
      }
      return { dispose: () => {} }
    },
  } as unknown as Context
  return {
    ctx,
    registrations,
    released: () => releases.filter((release) => vi.isMockFunction(release) && release.mock.calls.length > 0).length,
  }
}

describe('面板与行尾徽标注册', () => {
  it('注册侧栏入口、行尾徽标、中栏页面与设置页一节', () => {
    const test = harness()
    registerPanel(test.ctx)
    expect(test.registrations.map((entry) => entry.slot)).toEqual([
      SIDEBAR_PANELLIST_SLOT,
      SIDEBAR_PANELLIST_TRAILING_SLOT,
      MAIN_SLOT,
      SETTINGS_SECTION_SLOT,
    ])
  })

  it('侧栏行、行尾徽标与中栏页面共用同一个面板 id，标签随语言函数求值', () => {
    const test = harness()
    registerPanel(test.ctx)
    const [row, trailing, page, section] = test.registrations
    expect(row?.options.id).toBe(WIDGET_BOARD_PANEL_ID)
    expect(row?.options.order).toBe(PANEL_ORDER)
    expect((row?.options.label as () => string)()).toBe('看板')
    expect(trailing?.options).toEqual({ name: SIDEBAR_PANELLIST_TRAILING_SLOT, id: WIDGET_BOARD_PANEL_ID })
    expect(page?.options).toEqual({ name: MAIN_SLOT, key: WIDGET_BOARD_PANEL_ID })
    expect(section?.options.id).toBe(SETTINGS_SECTION_ID)
    expect(section?.options.order).toBe(SETTINGS_SECTION_ORDER)
    expect((section?.options.label as () => string)()).toBe('看板')
  })

  it('释放时把四处注册都解掉且幂等', () => {
    const test = harness()
    const dispose = registerPanel(test.ctx)
    dispose()
    expect(test.released()).toBe(4)
    dispose()
    expect(test.released()).toBe(4)
  })
})

describe('右侧栏固定与浮窗注册', () => {
  it('缺少 sidebarRightTabs 服务时静默跳过', () => {
    const test = harness()
    const dispose = registerSidebarRight(test.ctx)
    expect(test.registrations).toEqual([])
    dispose()
  })

  it('注册看板速览页与单张卡片查看器，支持资源地址寻址与卸载清理', () => {
    const tabDefs: Array<Record<string, unknown>> = []
    const tabDisposers = [vi.fn(), vi.fn()]
    const sidebarRightTabs = {
      register(def: Record<string, unknown>): () => void {
        const index = tabDefs.push(def) - 1
        return tabDisposers[index] as () => void
      },
    }
    const test = harness({ sidebarRightTabs })
    const dispose = registerSidebarRight(test.ctx)

    expect(tabDefs.map((item) => item.id)).toEqual([WIDGET_BOARD_RIGHT_TAB_ID, WIDGET_CARD_RIGHT_TAB_ID])
    expect(tabDefs[0]?.kind).toBe(WIDGET_BOARD_RIGHT_TAB_KIND)
    expect(Array.isArray(tabDefs[0]?.guide)).toBe(true)
    expect(tabDefs[1]?.kind).toBe(WIDGET_CARD_RIGHT_TAB_KIND)
    expect(tabDefs[1]?.patterns).toEqual([WIDGET_CARD_RESOURCE_PATTERN])
    const canOpen = tabDefs[1]?.canOpen as (addr: string) => boolean
    const addr = widgetCardResourceAddress('card-1')
    expect(canOpen(addr)).toBe(true)
    expect(widgetCardIdFromAddress(addr)).toBe('card-1')
    expect(canOpen('dsh-resource://other/file')).toBe(false)

    expect(test.registrations.map((entry) => [entry.slot, entry.options.key])).toEqual([
      [SIDEBAR_RIGHT_TAB_SLOT, WIDGET_BOARD_RIGHT_TAB_ID],
      [SIDEBAR_RIGHT_TAB_SLOT, WIDGET_CARD_RIGHT_TAB_ID],
      [SIDEBAR_RIGHT_TAB_TITLE_SLOT, WIDGET_CARD_RIGHT_TAB_ID],
    ])

    dispose()
    expect(tabDisposers[0]).toHaveBeenCalledTimes(1)
    expect(tabDisposers[1]).toHaveBeenCalledTimes(1)
    expect(test.released()).toBe(3)
  })
})

describe('会话面板注册', () => {
  it('注册分栏、标题计数与未读提醒圆点，并按契约排位', () => {
    const test = harness()
    const dispose = registerSessionPanel(test.ctx)
    expect(test.registrations.map((entry) => entry.slot)).toEqual([
      SESSION_PANEL_SECTION_SLOT,
      SESSION_PANEL_SECTION_ACTIONS_SLOT,
      SESSION_PANEL_INDICATOR_SLOT,
    ])
    expect(test.registrations[0]?.options.id).toBe(SESSION_PANEL_SECTION_ID)
    expect(test.registrations[0]?.options.order).toBe(SESSION_PANEL_SECTION_ORDER)
    expect((test.registrations[0]?.options.label as () => string)()).toBe('组件看板')
    expect(test.registrations[1]?.options.key).toBe(SESSION_PANEL_SECTION_ID)
    expect(test.registrations[2]?.options.id).toBe(SESSION_PANEL_INDICATOR_ID)
    expect(test.registrations[2]?.options.order).toBe(SESSION_PANEL_INDICATOR_ORDER)
    dispose()
    expect(test.released()).toBe(3)
  })
})

describe('操作卡片客户端注册', () => {
  it('注册卡片正文与双语字典并在卸载时一并释放', () => {
    const disposeCard = vi.fn()
    const disposeLocale = vi.fn()
    const registeredCards: Array<Record<string, unknown>> = []
    const registeredLocales: Array<{ ns: string, dicts: Record<string, Record<string, string>> }> = []
    const test = harness({
      actionCards: {
        register(desc: Record<string, unknown>) {
          registeredCards.push(desc)
          return disposeCard
        },
      },
      locale: {
        register(ns: string, dicts: Record<string, Record<string, string>>) {
          registeredLocales.push({ ns, dicts })
          return disposeLocale
        },
      },
    })

    const dispose = registerActionCards(test.ctx)
    expect(registeredCards).toHaveLength(1)
    expect(registeredCards[0]?.action).toBe(WIDGET_BOARD_PLACE_ACTION)
    expect(registeredCards[0]?.locale).toBe(ACTION_CARD_LOCALE_NS)
    expect(registeredLocales).toHaveLength(1)
    expect(registeredLocales[0]?.ns).toBe(ACTION_CARD_LOCALE_NS)
    expect(Object.keys(registeredLocales[0]?.dicts ?? {})).toEqual(['zh', 'en'])
    expect(typeof registeredLocales[0]?.dicts.zh?.transport).toBe('string')
    expect(typeof registeredLocales[0]?.dicts.en?.transport).toBe('string')

    dispose()
    expect(disposeCard).toHaveBeenCalledTimes(1)
    expect(disposeLocale).toHaveBeenCalledTimes(1)
  })

  it('缺少 actionCards 服务时静默跳过', () => {
    const test = harness()
    const dispose = registerActionCards(test.ctx)
    expect(typeof dispose).toBe('function')
    dispose()
  })
})

describe('同步配置与样式托管判断', () => {
  it('响应宿主 volatile enabled 字段的实时变化，卸载后恢复默认', () => {
    let value = true
    const listeners = new Set<() => void>()
    const stop = bindSyncedConfig({
      enabled: {
        get: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      },
    })
    expect(isBoardEnabled()).toBe(true)
    value = false
    for (const listener of listeners) listener()
    expect(isBoardEnabled()).toBe(false)
    stop()
    expect(isBoardEnabled()).toBe(true)
    expect(listeners.size).toBe(0)
  })

  it('宿主具备 modules.activeRecords 时跳过手动挂载样式', () => {
    const dispose = ensureStyle({
      get: (name: string) => (name === 'modules' ? { activeRecords: () => [] } : undefined),
    })
    expect(typeof dispose).toBe('function')
    dispose()
  })

  it('新表面样式包含行尾徽标隐匿、会话角标自绘与圆形超椭圆配对', () => {
    const css = readFileSync(new URL('../src/surfaces.css', import.meta.url), 'utf8')
    expect(css).toContain('.dsh-widget-board__trailing-badge[hidden]')
    expect(css).toMatch(/\.dsh-widget-board__session-indicator\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;[^}]*border-radius:\s*50%;[^}]*corner-shape:\s*round;[^}]*box-shadow:/s)
    expect(css).toContain('var(--dsh-hairline-width')
  })
})

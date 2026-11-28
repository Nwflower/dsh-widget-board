/**
 * 宿主接入面的契约测试（D1）。
 *
 * 根 manifest 的每一处声明都对着加载器的一个事实：导出路径就是构建写出的文件、浏览器半边声明成
 * web 平台、补丁行的名字就是包名。这些对不上时插件在宿主里静默不出现，页面上不会有任何报错，
 * 所以由测试盯着。
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  HOST_SESSION_EVENT,
  HOST_SESSION_PERSISTENCE_SERVICE,
  HOST_SESSION_QUERY_SERVICE,
  HOST_SESSIONS_SERVICE,
  HOST_WORKING_DIRECTORY_SERVICE,
  HOST_WORKSPACE_REGISTRY_SERVICE,
  MAIN_SLOT,
  SESSION_PANEL_FOLD_FACTORY,
  SESSION_PANEL_INDICATOR_SLOT,
  SESSION_PANEL_SECTION_ACTIONS_SLOT,
  SESSION_PANEL_SECTION_SLOT,
  SETTINGS_SECTION_SLOT,
  SIDEBAR_PANELLIST_SLOT,
  SIDEBAR_PANELLIST_TRAILING_SLOT,
  SIDEBAR_RIGHT_TAB_SLOT,
  SIDEBAR_RIGHT_TAB_TITLE_SLOT,
  TOOL_VIEW_SLOT,
  WIDGET_BOARD_PANEL_ID,
  clientActionCardsOf,
  clientModulesOf,
  connectionOf,
  hostActionCardsOf,
  layoutOf,
  localeOf,
  onSessionEvent,
  readSyncedConfig,
  sessionPersistenceOf,
  sessionQueryOf,
  sessionsOf,
  sidebarRightOf,
  sidebarRightTabsOf,
  skillsProviderOf,
  workingDirectoryOf,
  workspaceRegistryOf,
} from '@dsh-widget-board/contracts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const manifest = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

describe('根 manifest', () => {
  it('两个半边的导出路径就是构建写出的文件', () => {
    expect(manifest.exports['.']).toBe('./lib/host/index.js')
    expect(manifest.exports['./client']).toBe('./lib/client.js')
    expect(path.resolve(ROOT, manifest.main)).toBe(path.resolve(ROOT, manifest.exports['.']))
  })

  it('浏览器半边声明成 web 平台', () => {
    expect(manifest.dsh.client.platform).toBe('web')
  })

  it('引擎与 DSH 兼容性声明位于顶层 engines，peerDependencies 匹配 React 19.3', () => {
    expect(manifest.engines.node).toBe('^24.22.3 || >=26.13.1')
    expect(manifest.engines.dsh).toBe('>=0.2.3-alpha.3')
    expect(manifest.peerDependencies.react).toBe('^19.3.1')
    expect(manifest.peerDependencies['react-dom']).toBe('^19.3.1')
    expect(manifest.dsh.engines).toBeUndefined()
  })

  it('补丁行的名字就是包名', () => {
    const patch = readFileSync(path.join(ROOT, manifest.dsh.bundle.patch), 'utf8')
    expect(patch).toContain(`name: '${manifest.name}'`)
  })

  it('发布的文件里有 lib、补丁、图标与双语展示元信息', () => {
    expect(manifest.icon).toBe('./icon.svg')
    expect(manifest.dsh.manifestVersion).toBe(1)
    expect(manifest.exports['./locale/*.json']).toBe('./locale/*.json')
    expect(manifest.files).toContain('lib')
    expect(manifest.files).toContain('cordis.patch.yml')
    expect(manifest.files).toContain('icon.svg')
    expect(manifest.files).toContain('locale/*.json')
    const zh = JSON.parse(readFileSync(path.join(ROOT, 'locale', 'zh.json'), 'utf8'))
    const en = JSON.parse(readFileSync(path.join(ROOT, 'locale', 'en.json'), 'utf8'))
    expect(typeof zh.meta.title).toBe('string')
    expect(typeof zh.meta.description).toBe('string')
    expect(typeof en.meta.title).toBe('string')
    expect(typeof en.meta.description).toBe('string')
    expect(readFileSync(path.join(ROOT, 'icon.svg'), 'utf8')).toContain('<svg')
  })
})

describe('插槽契约', () => {
  it('面板 id 同时是侧栏行的 id 与中栏页面的 key', () => {
    expect(WIDGET_BOARD_PANEL_ID).toBe('widget-board')
  })

  it('每个插槽名在 docs/host-surfaces.md 里都有出处', () => {
    const doc = readFileSync(path.join(ROOT, 'docs', 'host-surfaces.md'), 'utf8')
    const allSlots = [
      SIDEBAR_PANELLIST_SLOT,
      SIDEBAR_PANELLIST_TRAILING_SLOT,
      MAIN_SLOT,
      SETTINGS_SECTION_SLOT,
      TOOL_VIEW_SLOT,
      SIDEBAR_RIGHT_TAB_SLOT,
      SIDEBAR_RIGHT_TAB_TITLE_SLOT,
      SESSION_PANEL_SECTION_SLOT,
      SESSION_PANEL_SECTION_ACTIONS_SLOT,
      SESSION_PANEL_INDICATOR_SLOT,
      SESSION_PANEL_FOLD_FACTORY,
    ]
    for (const slot of allSlots) expect(doc).toContain(`'${slot}'`)
  })
})

describe('连接服务契约', () => {
  it('服务缺席时读成 undefined，出现时原样交回', () => {
    expect(connectionOf({})).toBeUndefined()
    expect(connectionOf({ get: () => undefined })).toBeUndefined()
    const connection = { admit: () => ({ peer: {} }) }
    expect(connectionOf({ get: (name: string) => (name === 'connection' ? connection : undefined) })).toBe(connection)
  })
})

describe('会话服务与事件契约', () => {
  it('服务名与事件名按宿主的原样登记', () => {
    expect(HOST_SESSIONS_SERVICE).toBe('sessions')
    expect(HOST_SESSION_EVENT).toBe('session/event')
  })

  it('服务缺席时读成 undefined，出现时原样交回', () => {
    expect(sessionsOf({})).toBeUndefined()
    expect(sessionsOf({ get: () => undefined })).toBeUndefined()
    const service = { list: () => [{ id: 'one' }] }
    expect(sessionsOf({ get: (name: string) => (name === HOST_SESSIONS_SERVICE ? service : undefined) })).toBe(service)
  })

  it('会话带着它创建时的工作目录', () => {
    const service = { list: () => [{ id: 'one', header: { cwd: '/repo/one' } }] }
    expect(sessionsOf({ get: () => service })?.list()[0]?.header?.cwd).toBe('/repo/one')
    const bare = { list: () => [{ id: 'two' }] }
    expect(sessionsOf({ get: () => bare })?.list()[0]?.header?.cwd).toBeUndefined()
  })

  it('事件订阅按全局范围建立，退订用宿主给的那一个函数', () => {
    const seen: { event: string, listener: unknown, options: unknown }[] = []
    let stopped = 0
    const off = (): void => { stopped += 1 }
    const context = {
      on(event: string, listener: unknown, options: unknown) {
        seen.push({ event, listener, options })
        return off
      },
    }
    const listener = (): void => {}
    const dispose = onSessionEvent(context, listener)
    expect(seen).toEqual([{ event: 'session/event', listener, options: { global: true } }])
    dispose()
    expect(stopped).toBe(1)
  })

  it('缺少事件接口或退订函数时在发生处抛出', () => {
    expect(() => onSessionEvent({}, () => {})).toThrow(/没有 on/)
    expect(() => onSessionEvent({ on: () => undefined }, () => {})).toThrow(/退订函数/)
  })
})

describe('工作区登记表契约', () => {
  it('服务名按宿主的原样登记', () => {
    expect(HOST_WORKSPACE_REGISTRY_SERVICE).toBe('workspaceRegistry')
  })

  it('服务缺席时读成 undefined，出现时原样交回', () => {
    expect(workspaceRegistryOf({})).toBeUndefined()
    expect(workspaceRegistryOf({ get: () => undefined })).toBeUndefined()
    const registry = { list: () => [{ id: 'one', path: '/repo/one' }] }
    const context = { get: (name: string) => (name === HOST_WORKSPACE_REGISTRY_SERVICE ? registry : undefined) }
    expect(workspaceRegistryOf(context)).toBe(registry)
    expect(workspaceRegistryOf(context)?.list()[0]?.path).toBe('/repo/one')
  })
})

describe('DSH 0.2.3 新宿主服务契约', () => {
  it('workingDirectoryOf、clientModulesOf、layoutOf 与 localeOf 按可选契约读写', () => {
    expect(HOST_WORKING_DIRECTORY_SERVICE).toBe('workingDirectory')
    expect(workingDirectoryOf({})).toBeUndefined()
    const wd = { get: () => '/repo/wt' }
    expect(workingDirectoryOf({ get: (k: string) => (k === 'workingDirectory' ? wd : undefined) })).toBe(wd)

    const modules = { activeRecords: () => [] }
    expect(clientModulesOf({ get: (k: string) => (k === 'modules' ? modules : undefined) })).toBe(modules)

    const layout = { selectPanel: () => {} }
    expect(layoutOf({ get: (k: string) => (k === 'layout' ? layout : undefined) })).toBe(layout)
    expect(layoutOf({ get: () => ({}) })).toBeUndefined()

    const locale = { register: () => () => {} }
    expect(localeOf({ get: (k: string) => (k === 'locale' ? locale : undefined) })).toBe(locale)
  })

  it('右侧栏与操作卡片服务访问器只接受形状齐全的服务对象', () => {
    const tabs = { register: () => () => {} }
    const right = { openResource: () => {}, openTab: () => {} }
    const hostCards = { register: () => () => {}, record: () => {}, view: () => ({ proposals: {}, decisions: {} }) }
    const clientCards = { register: () => () => {} }
    const skills = { registerProvider: () => () => {} }
    const ctx = {
      get(key: string) {
        if (key === 'sidebarRightTabs') return tabs
        if (key === 'sidebarRight') return right
        if (key === 'skills') return skills
        return undefined
      },
    }
    expect(sidebarRightTabsOf(ctx)).toBe(tabs)
    expect(sidebarRightOf(ctx)).toBe(right)
    expect(skillsProviderOf(ctx)).toBe(skills)
    expect(hostActionCardsOf({ get: () => hostCards })).toBe(hostCards)
    expect(hostActionCardsOf({ get: () => ({ register: () => () => {} }) })).toBeUndefined()
    expect(clientActionCardsOf({ get: () => clientCards })).toBe(clientCards)
  })

  it('sessionQueryOf 与 sessionPersistenceOf 按可选契约读写', () => {
    expect(HOST_SESSION_QUERY_SERVICE).toBe('sessionQuery')
    expect(HOST_SESSION_PERSISTENCE_SERVICE).toBe('sessionPersistence')
    expect(sessionQueryOf({})).toBeUndefined()
    expect(sessionQueryOf({ get: () => ({}) })).toBeUndefined()
    const query = { observeSession: async () => ({ events: [] }) }
    expect(sessionQueryOf({ get: (k: string) => (k === 'sessionQuery' ? query : undefined) })).toBe(query)

    expect(sessionPersistenceOf({})).toBeUndefined()
    expect(sessionPersistenceOf({ get: () => ({}) })).toBeUndefined()
    const persistence = { list: async () => [] }
    expect(sessionPersistenceOf({ get: (k: string) => (k === 'sessionPersistence' ? persistence : undefined) })).toBe(persistence)
  })

  it('readSyncedConfig 同时兼容同步引用对象、原始值与缺席回退', () => {
    expect(readSyncedConfig(undefined, true)).toBe(true)
    expect(readSyncedConfig(false, true)).toBe(false)
    expect(readSyncedConfig({ get: () => false }, true)).toBe(false)
    expect(readSyncedConfig({ get: () => undefined }, true)).toBe(true)
  })
})

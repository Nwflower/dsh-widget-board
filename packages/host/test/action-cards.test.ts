/**
 * 宿主侧操作卡片能力测试（DSH 0.2.3 `actionCards`，D1、D9）：
 * - `parseWidgetPlaceActionDetails` 的正常载荷与非法输入拒绝；
 * - `registerActionCards` 注册卡片种类与个性化推荐技能 provider；
 * - 用户点击放置后写入看板、记录决定、幂等防重入以及失败重试。
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type {
  HostActionCardDecision,
  HostActionCardKind,
  WidgetPlaceActionDetails,
} from '@dsh-widget-board/contracts'
import {
  WIDGET_BOARD_PLACE_ACTION,
  WIDGET_RECOMMENDATIONS_SKILL_NAME,
  parseWidgetPlaceActionDetails,
} from '@dsh-widget-board/contracts'
import { registerActionCards } from '../src/action-cards'
import { createVersionStore } from '../src/blobs'
import { openDrafts } from '../src/drafts/store'
import { openGrants } from '../src/grants'
import { loadLibrary } from '../src/library'
import { createLive } from '../src/live'
import { createMarketRegistry } from '../src/market'
import { createMediaStore } from '../src/media/store'
import { createPreviews } from '../src/preview/store'
import { createProviderHealth } from '../src/provider-health'
import { createRequestLog } from '../src/request-log'
import type { RouteContext } from '../src/routes'
import { createSelfChecks } from '../src/selfcheck'
import { createRegistries } from '../src/sources'
import { createToolContext } from '../src/tools'
import { openWorkspace } from '../src/workspace'

const ROOT_DIR = path.resolve(import.meta.dirname, '..', '..', '..')
const WIDGETS_DIR = path.join(ROOT_DIR, 'packages', 'widgets')
const DEBUG_DIR = path.join(ROOT_DIR, '.debug')
const tempDirs: string[] = []

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

/** 构造隔离磁盘工作区与完整工具上下文，用于验证真实写入链。 */
async function createTestToolContext(): Promise<ReturnType<typeof createToolContext>> {
  await mkdir(DEBUG_DIR, { recursive: true })
  const dir = await mkdtemp(path.join(DEBUG_DIR, 'wb-action-cards-'))
  tempDirs.push(dir)
  const library = await loadLibrary([{ dir: WIDGETS_DIR, source: 'builtin' }])
  const live = createLive(new Map())
  const workspace = await openWorkspace(dir, library.records, (event) => { live.notify(event) })
  const grants = await openGrants(path.join(dir, 'grants.json'))
  const health = createProviderHealth()
  const sources = createRegistries(health)
  const route: RouteContext = {
    workspace,
    records: library.records,
    broken: library.broken,
    library: library.summary,
    versions: createVersionStore(path.join(dir, 'blobs')),
    live,
    sources,
    grants,
    requests: createRequestLog(),
    market: createMarketRegistry(),
    selfChecks: createSelfChecks(),
    drafts: await openDrafts(path.join(dir, 'drafts')),
    previews: createPreviews(),
    userDir: path.join(dir, 'widgets'),
    marketDir: path.join(dir, 'market'),
    reload: async () => {},
    health,
    media: createMediaStore(),
    admit: () => true,
  }
  return createToolContext(route, async (change, options) => (
    await workspace.save(workspace.activeId(), change, options)
  ), async () => {})
}

describe('parseWidgetPlaceActionDetails', () => {
  it('规范化合法的放置提议载荷', () => {
    const parsed = parseWidgetPlaceActionDetails({
      widget: ' todo ',
      board: ' main ',
      props: { title: '本周事项' },
      data: { items: [] },
      w: 2,
      h: 12,
    })
    expect(parsed).toEqual({
      success: true,
      data: {
        widget: 'todo',
        board: 'main',
        props: { title: '本周事项' },
        data: { items: [] },
        w: 2,
        h: 12,
      },
    })
  })

  it('拒绝非法字段形状与越界尺寸', () => {
    expect(parseWidgetPlaceActionDetails(null).success).toBe(false)
    expect(parseWidgetPlaceActionDetails({ widget: '' }).success).toBe(false)
    expect(parseWidgetPlaceActionDetails({ widget: 'todo', board: '   ' }).success).toBe(false)
    expect(parseWidgetPlaceActionDetails({ widget: 'todo', props: ['not-object'] }).success).toBe(false)
    expect(parseWidgetPlaceActionDetails({ widget: 'todo', w: 13 }).success).toBe(false)
    expect(parseWidgetPlaceActionDetails({ widget: 'todo', w: 1.5 }).success).toBe(false)
    expect(parseWidgetPlaceActionDetails({ widget: 'todo', h: 2 }).success).toBe(false)
  })
})

describe('registerActionCards', () => {
  it('注册操作卡片与推荐技能，点击放置后把卡片落盘并支持幂等与失败记录', async () => {
    const toolContext = await createTestToolContext()
    let registeredKind: HostActionCardKind<WidgetPlaceActionDetails> | undefined
    const decisions: Record<string, HostActionCardDecision> = {}
    const disposeKind = vi.fn()
    const disposeSkill = vi.fn()
    let capturedSkillGetter: ((name: string) => Promise<{ name: string, content: string } | undefined>) | undefined

    const services: Record<string, unknown> = {
      actionCards: {
        register(kind: HostActionCardKind<WidgetPlaceActionDetails>) {
          registeredKind = kind
          return disposeKind
        },
        record(_agent: unknown, decision: HostActionCardDecision) {
          decisions[decision.cardId] = decision
        },
        view() {
          return { proposals: {}, decisions }
        },
        skillProvider(
          _candidate: unknown,
          get: (name: string) => Promise<{ name: string, content: string } | undefined>,
        ) {
          capturedSkillGetter = get
          return () => ({ kind: 'provider' })
        },
      },
      skills: {
        registerProvider: vi.fn(() => disposeSkill),
      },
    }

    const ctx = {
      get: (name: string) => services[name],
      inject(deps: readonly string[], callback: (scoped: unknown) => void) {
        if (deps.every((dep) => services[dep] !== undefined)) callback(ctx)
        return { dispose: () => {} }
      },
    } as unknown as Context

    const dispose = registerActionCards(ctx, toolContext)
    expect(registeredKind?.action).toBe(WIDGET_BOARD_PLACE_ACTION)

    const skill = await capturedSkillGetter?.(WIDGET_RECOMMENDATIONS_SKILL_NAME)
    expect(skill?.name).toBe(WIDGET_RECOMMENDATIONS_SKILL_NAME)
    expect(skill?.content).toContain(WIDGET_BOARD_PLACE_ACTION)

    const agent = { id: 'agent-1', session: { id: 'session-1' } }
    const beforeCount = toolContext.route.workspace.active().instances.length

    const first = await registeredKind!.act(agent, {
      cardId: 'card-ok',
      turn: 1,
      action: WIDGET_BOARD_PLACE_ACTION,
      title: '添加待办卡片',
      brief: '跟踪本次升级待办',
      details: { widget: 'todo', w: 2, h: 12 },
    }, 'place', undefined)

    expect(first.status).toBe('settled')
    if (first.status !== 'settled') throw new Error('expected settled')
    expect(first.decision.phase).toBe('placed')
    expect(typeof first.decision.data?.instanceId).toBe('string')
    expect(toolContext.route.workspace.active().instances.length).toBe(beforeCount + 1)

    // 同一张卡片重复点击保持幂等，不再追加第二张。
    const duplicate = await registeredKind!.act(agent, {
      cardId: 'card-ok',
      turn: 1,
      action: WIDGET_BOARD_PLACE_ACTION,
      title: '添加待办卡片',
      brief: '跟踪本次升级待办',
      details: { widget: 'todo', w: 2, h: 12 },
    }, 'place', undefined)
    expect(duplicate).toEqual(first)
    expect(toolContext.route.workspace.active().instances.length).toBe(beforeCount + 1)

    // 未知组件记录 failed，不污染看板。
    const missing = await registeredKind!.act(agent, {
      cardId: 'card-missing',
      turn: 2,
      action: WIDGET_BOARD_PLACE_ACTION,
      title: '添加不存在的组件',
      brief: '验证失败态',
      details: { widget: 'does-not-exist' },
    }, 'place', undefined)
    expect(missing.status).toBe('settled')
    if (missing.status !== 'settled') throw new Error('expected settled')
    expect(missing.decision.phase).toBe('failed')
    expect(toolContext.route.workspace.active().instances.length).toBe(beforeCount + 1)

    // 未声明动词直接拒绝。
    const refused = await registeredKind!.act(agent, {
      cardId: 'card-bad-verb',
      turn: 3,
      action: WIDGET_BOARD_PLACE_ACTION,
      title: '无效动词',
      brief: '验证拒绝',
      details: { widget: 'todo' },
    }, 'unknown', undefined)
    expect(refused.status).toBe('refused')

    dispose()
    expect(disposeKind).toHaveBeenCalledTimes(1)
    expect(disposeSkill).toHaveBeenCalledTimes(1)
  })
})

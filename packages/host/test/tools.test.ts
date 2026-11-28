/**
 * 面向会话的工具（D9）：工具的定义、参数校验与它们对看板的改动。
 *
 * 这一层不碰真实宿主：路由上下文用替身，写入链是内存里的一次替换。判的是工具自己的行为——名字与
 * 描述齐全、参数是合法的 JSON Schema、坏输入被拒绝并说明原因、放卡与推数据真的改了看板。
 */
import { mkdir, mkdtemp, readFile, rm, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import Ajv from 'ajv'
import type { Board, BoardEvent, BoardValue, DefineValue, ShowValue, ToolCall, WidgetRoot, WidgetSkillRegistration, WidgetToolRegistration } from '@dsh-widget-board/contracts'
import { WIDGET_TOOL_NAMES, ToolRefusal } from '@dsh-widget-board/contracts'
import type { RouteContext } from '../src/routes'
import { createRequestLog } from '../src/request-log'
import { createMarketRegistry } from '../src/market'
import { createProviderHealth } from '../src/provider-health'
import { createSelfChecks } from '../src/selfcheck'
import { loadLibrary } from '../src/library'
import type { WidgetRecord } from '../src/library'
import { createToolContext, OPTIONAL_TOOLS, registerTools, toolRegistrations } from '../src/tools'
import { WIDGET_AUTHORING_GUIDE } from '../src/tools/guide'
import { dataError } from '../src/schema'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map(async (dir) => { await rm(dir, { recursive: true, force: true }) }))
})

/** 一个组件记录。 */
function record(id: string, extra: Partial<WidgetRecord['manifest']> = {}): WidgetRecord {
  return {
    manifest: {
      id,
      title: { zh: id, en: id },
      version: '0.1.0',
      sizes: ['s'],
      data: { type: 'object', required: ['n'], properties: { n: { type: 'number' } } },
      ...extra,
    },
    source: 'builtin',
    dir: `/widgets/${id}`,
    hash: id.padEnd(64, 'a').slice(0, 64),
    files: new Map([['index.html', Buffer.from('<p></p>')], ['style.css', Buffer.from('p{}')]]),
  }
}

/** 一张看得见的空看板。 */
function emptyBoard(id = 'board', title = '看板'): Board {
  return { version: 2, id, title, revision: 0, layoutRevision: 0, instances: [] }
}

/** 一套替身：看板在内存里，写入链是同步的一次替换。 */
function harness(options: { records?: WidgetRecord[], roots?: WidgetRoot[], boards?: Board[] } = {}) {
  const records = new Map((options.records ?? [record('stat'), record('chart')]).map((entry) => [entry.manifest.id, entry]))
  const boards = new Map((options.boards ?? [emptyBoard()]).map((board) => [board.id, board]))
  const active = 'board'
  const events: BoardEvent[] = []
  const saveBoard = async (
    boardId: string,
    change: (current: Board) => Board,
    opts: { layoutChanged?: boolean, event: (next: Board, id: string) => BoardEvent },
  ): Promise<Board> => {
    const current = boards.get(boardId)
    if (current === undefined) throw new Error(`没有这块看板：${boardId}`)
    const next = {
      ...change(current),
      revision: current.revision + 1,
      layoutRevision: current.layoutRevision + (opts.layoutChanged === true ? 1 : 0),
    }
    boards.set(boardId, next)
    events.push(opts.event(next, boardId))
    return next
  }
  const workspace = {
    activeId: () => active,
    active: () => boards.get(active) as Board,
    list: () => [...boards.values()],
    has: (id: string) => boards.has(id),
    board: (id: string) => {
      const board = boards.get(id)
      if (board === undefined) throw new Error(`没有这块看板：${id}`)
      return board
    },
    findInstance: (id: string) => {
      for (const board of boards.values()) {
        const instance = board.instances.find((candidate) => candidate.id === id)
        if (instance !== undefined) return { board, instance }
      }
      return undefined
    },
    save: saveBoard,
    setActive: async () => undefined,
  }
  const context = {
    records,
    entries: [...records.values()].map((entry) => ({
      id: entry.manifest.id,
      source: entry.source,
      title: entry.manifest.title,
      sizes: entry.manifest.sizes,
      hash: entry.hash,
    })),
    library: { records, entries: [], errors: [] },
    roots: options.roots ?? [{ dir: '/home/widgets', source: 'user' as const }],
    versions: { remember: async () => undefined, get: async () => undefined },
    get board() { return boards.get(active) as Board },
    workspace,
    save: async () => { throw new Error('未替换') },
    live: {
      assets: { tokensCss: '', suiteCss: '', runtimeJs: '', libs: {} },
      revision: 0,
      subscribe: () => undefined,
      publish: () => undefined,
      notify: () => undefined,
      close: () => undefined,
    },
    connection: undefined,
    refresh: async () => undefined,
    sources: {
      registerDataSource: () => () => undefined,
      registerAction: () => () => undefined,
      hasDataSource: (id: string) => id === 'demo:count',
      resolveDataSource: (id: string) => (id === 'demo:count'
        ? { registration: { apiVersion: 2, provider: 'demo', id, read: () => ({ n: 7 }) }, provider: 'demo' }
        : undefined),
      resolveAction: () => undefined,
      readSource: async () => ({ n: 7 }),
      runAction: async () => null,
      namesOf: () => ({ dataSources: [], actions: [], capabilities: [] }),
      listCapabilities: () => ['demo:count'],
      // 提供方数据不合组件 schema 时按提供方记一次失败（D31）：这一层也要有一份真的健康记录。
      health: createProviderHealth(),
    },
    requests: createRequestLog(),
    market: createMarketRegistry(),
    marketDir: '/home/market-widgets',
    grants: {
      all: () => [],
      has: () => false,
      grant: async (input: { kind: 'action' | 'source', hash: string, id: string, widget: string }) => ({ key: 'k', ...input, at: 'now' }),
      revoke: async () => false,
      forget: async () => 0,
    },
    // 自检要等在线页面交回报告；这一层没有页面，等一小会儿就给出 unverified。
    selfChecks: createSelfChecks(20),
  } as unknown as RouteContext
  const save = async (
    change: (current: Board) => Board,
    opts: { layoutChanged?: boolean, event: (next: Board) => BoardEvent },
  ): Promise<Board> => await saveBoard(active, change, { ...opts, event: (next) => opts.event(next) })
  const toolContext = createToolContext(context, save, async () => undefined)
  const tools = new Map(toolRegistrations(toolContext).map((tool) => [tool.name, tool]))
  return { context, events, tools, toolContext }
}

/** 一次调用的身份：自检按它对上会话页面（D9）。 */
const CALL = { callId: 'call-1', signal: new AbortController().signal }

/** 取一个工具；没有时抛出。调用身份省略时用 {@link CALL}。 */
function toolOf(harnessed: ReturnType<typeof harness>, name: string): Omit<WidgetToolRegistration, 'execute'> & {
  execute(args: unknown, exec?: ToolCall): Promise<unknown>
} {
  const tool = harnessed.tools.get(name)
  if (tool === undefined) throw new Error(`没有工具 ${name}`)
  return { ...tool, execute: async (args, exec = CALL) => await tool.execute(args, exec) }
}

/**
 * 作者域 id 用例自己写的夹具：这一份不进 `roots`（那条清理走递归删除），下面按写过的文件逐个删除。
 */
const authorDomainRoots: string[] = []

/** 一个夹具根目录：`.debug/` 下自己的子目录，不碰系统临时目录。 */
function authorDomainRoot(): string {
  const dir = join(process.cwd(), '.debug', 'tests', `tools-author-domain-${String(process.pid)}-${String(Date.now())}`)
  authorDomainRoots.push(dir)
  return dir
}

/** 路径本来就不在时跳过：测试在写出文件之前失败也会走到清理。 */
async function removeIfPresent(remove: () => Promise<unknown>): Promise<void> {
  try {
    await remove()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

afterEach(async () => {
  // 先删两份组件目录里的文件，再从最深的一层往上 rmdir：不做递归删除（根 AGENTS）。
  for (const root of authorDomainRoots.splice(0)) {
    const dirs = [join(root, 'user', 'weather'), join(root, 'market', 'nwflower.clock')]
    for (const dir of dirs) {
      for (const name of ['widget.json', 'index.html', 'style.css']) await removeIfPresent(async () => await unlink(join(dir, name)))
    }
    for (const dir of [...dirs, join(root, 'user'), join(root, 'market'), root]) await removeIfPresent(async () => await rmdir(dir))
  }
})

/**
 * 在 `root` 下写一个真的组件目录；组件库的读取要经过文件系统。
 *
 * @param root - 来源目录。
 * @param name - 目录名。
 * @param id - manifest 里的组件 id。
 */
async function widgetDir(root: string, name: string, id: string): Promise<void> {
  const dir = join(root, name)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'widget.json'), JSON.stringify({ id, title: { zh: id, en: id }, version: '0.1.0', sizes: ['s'] }), 'utf8')
  await writeFile(join(dir, 'index.html'), '<p></p>', 'utf8')
  await writeFile(join(dir, 'style.css'), 'p{}', 'utf8')
}

describe('工具的定义', () => {
  it('七个工具的名字与描述齐全', () => {
    const harnessed = harness()
    expect([...harnessed.tools.keys()].sort()).toEqual(Object.values(WIDGET_TOOL_NAMES).sort())
    for (const tool of harnessed.tools.values()) {
      expect(tool.description.length).toBeGreaterThan(20)
      expect(tool.parameters.type).toBe('object')
    }
  })

  it('编写指南列出全部七个工具，名字与工具表一致', () => {
    const names = Object.values(WIDGET_TOOL_NAMES)
    expect(names).toHaveLength(7)
    for (const name of names) expect(WIDGET_AUTHORING_GUIDE).toContain(`\`${name}\``)
  })

  it('每个工具的 parameters 都是合法的 JSON Schema，且与描述一起能被编译', () => {
    const ajv = new Ajv({ strict: false })
    for (const tool of harness().tools.values()) {
      expect(() => ajv.compile(tool.parameters), tool.name).not.toThrow()
    }
  })

  it('每个工具都能渲染自己的返回值', async () => {
    const harnessed = harness()
    const catalog = await toolOf(harnessed, WIDGET_TOOL_NAMES.catalog).execute({})
    expect(toolOf(harnessed, WIDGET_TOOL_NAMES.catalog).output.render(undefined, catalog)[0]?.type).toBe('text')
    const board = await toolOf(harnessed, WIDGET_TOOL_NAMES.board).execute({})
    expect(toolOf(harnessed, WIDGET_TOOL_NAMES.board).output.render(undefined, board)[0]?.text).toContain('看板')
  })

  it('每个工具都声明了返回值的 schema 与一个纯渲染', () => {
    for (const tool of harness().tools.values()) {
      expect(tool.output.schema, tool.name).toBeTypeOf('object')
      expect(typeof tool.output.render, tool.name).toBe('function')
    }
  })
})

describe('widget_catalog', () => {
  it('点名之后工具进入启用集合，回读的名单按次序给出', async () => {
    const harnessed = harness()
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.catalog).execute({ expose: [WIDGET_TOOL_NAMES.place, WIDGET_TOOL_NAMES.define] })
    expect((value as { enabled: string[] }).enabled).toEqual([WIDGET_TOOL_NAMES.define, WIDGET_TOOL_NAMES.place])
    expect([...harnessed.toolContext.enabled].sort()).toEqual([WIDGET_TOOL_NAMES.catalog, WIDGET_TOOL_NAMES.define, WIDGET_TOOL_NAMES.place].sort())
    // 第二次点名只加不减：之前的两个与这次的 push 都在。
    const again = await toolOf(harnessed, WIDGET_TOOL_NAMES.catalog).execute({ expose: [WIDGET_TOOL_NAMES.push] })
    expect((again as { enabled: string[] }).enabled).toEqual([WIDGET_TOOL_NAMES.define, WIDGET_TOOL_NAMES.place, WIDGET_TOOL_NAMES.push])
  })

  it('不点名时名单是空的', async () => {
    const harnessed = harness()
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.catalog).execute({})
    expect((value as { enabled: string[] }).enabled).toEqual([])
  })

  it('点名入口工具自己、或名字不在可点名范围里时拒绝', async () => {
    const harnessed = harness()
    const tool = toolOf(harnessed, WIDGET_TOOL_NAMES.catalog)
    await expect(tool.execute({ expose: [WIDGET_TOOL_NAMES.catalog] })).rejects.toThrow(/不能点名这些工具/)
    await expect(tool.execute({ expose: ['widget_nope'] })).rejects.toThrow(/不能点名这些工具/)
    await expect(tool.execute({ expose: 'widget_define' })).rejects.toThrow(/数组/)
    // 被拒绝的那一次只留下入口工具，没有加进任何可选工具。
    expect([...harnessed.toolContext.enabled]).toEqual([WIDGET_TOOL_NAMES.catalog])
  })

  it('列出组件与它们的声明', async () => {
    const value = await toolOf(harness({ records: [record('stat', { source: 'demo:count', actions: [{ id: 'demo:run' }] })] }), WIDGET_TOOL_NAMES.catalog).execute({})
    const catalog = value as { widgets: { id: string, source_id?: string, actions?: string[] }[] }
    expect(catalog.widgets).toHaveLength(1)
    expect(catalog.widgets[0]).toMatchObject({ id: 'stat', source_id: 'demo:count', actions: ['demo:run'] })
  })

  it('可以按来源与 id 过滤', async () => {
    const harnessed = harness()
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.catalog).execute({ source: 'plugin' })
    expect((value as { widgets: unknown[] }).widgets).toEqual([])
  })

  it('示例来源的条目带目录路径，其余来源不带', async () => {
    const example = { ...record('example-basic'), source: 'example' as const }
    const value = await toolOf(harness({ records: [record('stat'), example] }), WIDGET_TOOL_NAMES.catalog).execute({ source: 'example' })
    const catalog = value as { widgets: { id: string, dir?: string }[] }
    expect(catalog.widgets).toHaveLength(1)
    expect(catalog.widgets[0]).toMatchObject({ id: 'example-basic', dir: '/widgets/example-basic' })
    const all = await toolOf(harness({ records: [record('stat'), example] }), WIDGET_TOOL_NAMES.catalog).execute({}) as { widgets: { id: string, dir?: string }[] }
    expect(all.widgets.find((widget) => widget.id === 'stat')?.dir).toBeUndefined()
  })

  it('条目带 samples.json 里的样例数据，写坏时给原因', async () => {
    const samples = JSON.stringify({ s: { lang: 'zh-CN', motion: 'reduced' }, m: { lang: 'zh-CN', motion: 'reduced' } })
    const good = { ...record('example-basic'), source: 'example' as const, files: new Map([['samples.json', Buffer.from(samples)]]) }
    const value = await toolOf(harness({ records: [good] }), WIDGET_TOOL_NAMES.catalog).execute({}) as { widgets: { samples?: Record<string, unknown>, samplesError?: string }[] }
    expect(value.widgets[0]?.samples).toMatchObject({ s: { lang: 'zh-CN' } })
    expect(value.widgets[0]?.samplesError).toBeUndefined()

    const broken = { ...record('example-basic'), source: 'example' as const, files: new Map([['samples.json', Buffer.from('{')]]) }
    const brokenValue = await toolOf(harness({ records: [broken] }), WIDGET_TOOL_NAMES.catalog).execute({}) as { widgets: { samplesError?: string }[] }
    expect(brokenValue.widgets[0]?.samplesError).toMatch(/不是合法 JSON/)
  })
})

describe('widget_board', () => {
  it('默认读选中的看板，并列出全部看板', async () => {
    const harnessed = harness({ boards: [emptyBoard(), emptyBoard('second', '第二块')] })
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.board).execute({}) as BoardValue
    expect(value.board).toBe('board')
    expect(value.boards).toEqual([
      { id: 'board', title: '看板', active: true, cards: 0 },
      { id: 'second', title: '第二块', active: false, cards: 0 },
    ])
  })

  it('按 board 读另一块，没有那块看板时拒绝', async () => {
    const harnessed = harness({ boards: [emptyBoard(), emptyBoard('second', '第二块')] })
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.board).execute({ board: 'second' }) as BoardValue
    expect(value.title).toBe('第二块')
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.board).execute({ board: 'ghost' })).rejects.toThrow(ToolRefusal)
  })
})

describe('widget_place', () => {
  /** 一个数据源可换的替身：读数据是放卡路径上要判的一环。 */
  function harnessWithSource(read: () => unknown, records = [record('stat', { source: 'demo:count' })]) {
    const harnessed = harness({ records })
    harnessed.context.sources.readSource = async () => read()
    return harnessed
  }

  it('放一张新卡：写进看板、布局修订号前进', async () => {
    const harnessed = harness()
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', layout: { x: 0, y: 0, w: 2, h: 14 } })
    expect((value as { widget: string }).widget).toBe('stat')
    expect(harnessed.context.board.instances).toHaveLength(1)
    expect(harnessed.context.board.instances[0]?.layout).toMatchObject({ x: 0, y: 0, w: 2, h: 14 })
    expect(harnessed.context.board.layoutRevision).toBe(1)
  })

  it('按 board 把新卡放到另一块看板，选中的看板不变', async () => {
    const harnessed = harness({ boards: [emptyBoard(), emptyBoard('second', '第二块')] })
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', board: 'second' }) as { id: string }
    expect(harnessed.context.workspace.board('second').instances).toHaveLength(1)
    expect(harnessed.context.board.instances).toHaveLength(0)
    // 已有卡改盒子也落在它自己的看板上；点名另一块看板时拒绝。
    await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', id: placed.id, layout: { x: 1, y: 2 } })
    expect(harnessed.context.workspace.board('second').instances[0]?.layout).toMatchObject({ x: 1, y: 2 })
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', id: placed.id, board: 'board' })).rejects.toThrow(/另一块看板/)
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', board: 'ghost' })).rejects.toThrow(ToolRefusal)
  })

  it('组件不在库里时拒绝', async () => {
    await expect(toolOf(harness(), WIDGET_TOOL_NAMES.place).execute({ widget: 'nope' })).rejects.toThrow(ToolRefusal)
  })

  it('盒子的数不是数时拒绝', async () => {
    await expect(toolOf(harness(), WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', layout: { x: '0' } })).rejects.toThrow(/layout\.x/)
  })

  it('改已有卡：挪位置、换 props，不换组件', async () => {
    const harnessed = harness()
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat' })
    const id = (placed as { id: string }).id
    await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', id, layout: { x: 1, y: 6 }, props: { label: 'x' } })
    const instance = harnessed.context.board.instances[0]
    expect(instance?.layout).toMatchObject({ x: 1, y: 6 })
    expect(instance?.props).toEqual({ label: 'x' })
    // 只改 props 不动布局修订号。
    const before = harnessed.context.board.layoutRevision
    await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', id, props: { label: 'y' } })
    expect(harnessed.context.board.layoutRevision).toBe(before)
  })

  it('props 与 manifest 的 props schema 不符时拒绝', async () => {
    const schema = {
      type: 'object',
      additionalProperties: false,
      properties: { title: { type: 'string' } },
    }
    const harnessed = harness({ records: [record('stat', { props: schema })] })
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', props: { title: 'x' } })
    const id = (placed as { id: string }).id
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', id, props: { title: 1 } }))
      .rejects.toThrow(/props schema/)
    expect(harnessed.context.board.instances[0]?.props).toEqual({ title: 'x' })
  })

  it('不让一张卡改成另一种组件', async () => {
    const harnessed = harness()
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat' })
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'chart', id: (placed as { id: string }).id })).rejects.toThrow(/不能改成/)
  })

  it('组件声明的数据源在放卡时读一次', async () => {
    const harnessed = harnessWithSource(() => ({ n: 7 }))
    await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat' })
    expect(harnessed.context.board.instances[0]?.data).toEqual({ n: 7 })
  })

  it('数据与 schema 不符时把原因写进说明，数据不写入', async () => {
    const harnessed = harnessWithSource(() => ({ n: 'seven' }))
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat' })
    expect((value as { notes?: string[] }).notes?.join('')).toMatch(/data schema/)
    expect(harnessed.context.board.instances[0]?.data).toBeNull()
  })
})

describe('按需出现的工具（D9）', () => {
  /** 一套宿主替身：只记注册了哪些工具与哪条 skill，注册动作都是空实现。 */
  function hostContext() {
    const registered: string[] = []
    const skills: WidgetSkillRegistration[] = []
    const scoped = {
      tools: {
        register: (tool: { name: string }) => {
          registered.push(tool.name)
          return () => undefined
        },
      },
      inject: (_deps: string[], callback: (inner: unknown) => void) => {
        callback({
          skills: { register: (skill: WidgetSkillRegistration) => { skills.push(skill); return () => undefined } },
        })
      },
    }
    const ctx = {
      inject: (_deps: string[], callback: (value: unknown) => void) => { callback(scoped) },
    }
    return { ctx, registered, skills }
  }

  it('启动时一次注册全部工具，之后点名不再改变工具表', async () => {
    const host = hostContext()
    const harnessed = harness()
    const registration = registerTools(host.ctx as never, harnessed.toolContext)
    expect(registration).toBeDefined()
    // 工具表在会话中途变化会让前缀缓存整体作废，所以一次挂满。
    expect([...host.registered].sort()).toEqual([WIDGET_TOOL_NAMES.catalog, ...OPTIONAL_TOOLS].sort())

    const catalog = toolOf(harnessed, WIDGET_TOOL_NAMES.catalog)
    await catalog.execute({ expose: [WIDGET_TOOL_NAMES.define, WIDGET_TOOL_NAMES.place] })
    // 点名只是记账：注册表一个字节都不动。
    expect([...host.registered].sort()).toEqual([WIDGET_TOOL_NAMES.catalog, ...OPTIONAL_TOOLS].sort())
    expect(() => registration?.dispose()).not.toThrow()
  })

  it('看板的边界写进 skill 描述，不另注册系统提示段', () => {
    const host = hostContext()
    // 宿主替身里没有 systemPrompt 服务：真去注入它，这一步就会抛。
    expect(() => registerTools(host.ctx as never, harness().toolContext)).not.toThrow()
    expect(host.skills).toHaveLength(1)
    const description = host.skills[0]?.description ?? ''
    // 触发条件与所有权边界都写在描述里，模型在技能目录里就看得到。
    expect(description).toContain('看板上')
    expect(description).toContain('看板归用户所有')
    expect(description).toContain('未经请求不新增')
  })

  it('入口工具的渲染不再承诺"点名之后才出现"', async () => {
    const harnessed = harness()
    const tool = toolOf(harnessed, WIDGET_TOOL_NAMES.catalog)
    const empty = tool.output.render(undefined, await tool.execute({}))
    // 这句话会让模型白等一轮：工具本来就都在。
    expect(empty[0]?.text).not.toContain('现在只有这个入口工具')
    expect(empty[0]?.text).not.toContain('点名')

    const some = tool.output.render(undefined, await tool.execute({ expose: [WIDGET_TOOL_NAMES.define] }))
    expect(some[0]?.text).toContain('本次点名记录')
  })

  it('点名的次序与工具自身的启用集合一致', async () => {
    const harnessed = harness()
    await toolOf(harnessed, WIDGET_TOOL_NAMES.catalog).execute({ expose: [WIDGET_TOOL_NAMES.board, WIDGET_TOOL_NAMES.show] })
    expect(OPTIONAL_TOOLS.filter((name) => harnessed.toolContext.enabled.has(name))).toEqual([WIDGET_TOOL_NAMES.show, WIDGET_TOOL_NAMES.board])
  })
})

describe('widget_push 与 widget_remove', () => {
  it.each(['aligned', 'free'] as const)('工具增删维护%s模式保存的整齐偏好', async mode => {
    const initial = { ...emptyBoard(), version: 3, arrangement: { mode, aligned: { order: [] as string[], boxes: {} } } }
    const harnessed = harness({ boards: [initial] })
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat' }) as { id: string }
    expect(harnessed.context.board.arrangement?.aligned?.order).toEqual([placed.id])
    await toolOf(harnessed, WIDGET_TOOL_NAMES.remove).execute({ id: placed.id })
    expect(harnessed.context.board.arrangement).toEqual({ mode, aligned: { order: [], boxes: {} } })
  })

  it('工具移除整组同步清理排列引用', async () => {
    const front = { id: 'front', widget: 'stat', hash: 'a'.repeat(64), props: {}, data: null, state: null, layout: { x: 0, y: 0, w: 1, h: 22 }, group: { id: 'group', side: 'front' as const, template: 'flip' as const } }
    const back = { ...front, id: 'back', group: { ...front.group, side: 'back' as const } }
    const initial = { ...emptyBoard(), version: 3, instances: [front, back], arrangement: { mode: 'aligned' as const, aligned: { order: ['front'], boxes: { front: { w: 1, h: 22 } } } } }
    const harnessed = harness({ boards: [initial] })
    await toolOf(harnessed, WIDGET_TOOL_NAMES.remove).execute({ id: 'back' })
    expect(harnessed.context.board.instances).toEqual([])
    expect(harnessed.context.board.arrangement?.aligned).toEqual({ order: [], boxes: {} })
  })

  it('推数据先按 schema 校验，合格才写入', async () => {
    const harnessed = harness()
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat' })
    const id = (placed as { id: string }).id
    await toolOf(harnessed, WIDGET_TOOL_NAMES.push).execute({ id, data: { n: 1 } })
    expect(harnessed.context.board.instances[0]?.data).toEqual({ n: 1 })
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.push).execute({ id, data: { n: 'x' } })).rejects.toThrow(/data schema/)
  })

  it('推给不存在的卡时拒绝', async () => {
    await expect(toolOf(harness(), WIDGET_TOOL_NAMES.push).execute({ id: 'nope', data: {} })).rejects.toThrow(/没有这张卡/)
  })

  it('移除一张卡，布局修订号前进', async () => {
    const harnessed = harness()
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat' })
    const id = (placed as { id: string }).id
    const before = harnessed.context.board.layoutRevision
    await toolOf(harnessed, WIDGET_TOOL_NAMES.remove).execute({ id })
    expect(harnessed.context.board.instances).toHaveLength(0)
    expect(harnessed.context.board.layoutRevision).toBe(before + 1)
  })

  it('另一块看板上的卡也能推数据与移除', async () => {
    const harnessed = harness({ boards: [emptyBoard(), emptyBoard('second', '第二块')] })
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat', board: 'second' })
    const id = (placed as { id: string }).id
    await toolOf(harnessed, WIDGET_TOOL_NAMES.push).execute({ id, data: { n: 2 } })
    expect(harnessed.context.workspace.board('second').instances[0]?.data).toEqual({ n: 2 })
    expect(harnessed.context.board.instances).toHaveLength(0)
    await toolOf(harnessed, WIDGET_TOOL_NAMES.remove).execute({ id })
    expect(harnessed.context.workspace.board('second').instances).toHaveLength(0)
  })
})

describe('widget_show', () => {
  it('显示看板上已有的卡：带上它的 props、data、state 与所在看板', async () => {
    const harnessed = harness({ records: [record('stat', { sizes: ['s', 'l'] })] })
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'stat' })
    const id = (placed as { id: string }).id
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({ id }) as ShowValue
    expect(value).toMatchObject({
      id,
      widget: 'stat',
      hash: (harnessed.context.board.instances[0] as { hash: string }).hash,
      family: 'l',
      board: { id: 'board', title: '看板' },
      props: {},
      state: null,
    })
    expect(value.summary.title).toEqual({ zh: 'stat', en: 'stat' })
    expect(value.summary.hash).toBe(value.hash)
  })

  it('显示看板上没有的卡时拒绝', async () => {
    await expect(toolOf(harness(), WIDGET_TOOL_NAMES.show).execute({ id: 'nope' })).rejects.toThrow(/没有这张卡/)
  })

  it('一次性快照：不在看板上、不改看板，id 由宿主起', async () => {
    const harnessed = harness({ records: [record('stat', { sizes: ['s', 'l'] })] })
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({ widget: 'stat', props: {} }) as ShowValue
    expect(value.id.startsWith('inline-')).toBe(true)
    expect(value.board).toBeUndefined()
    expect(value.family).toBe('l')
    expect(harnessed.context.board.instances).toHaveLength(0)
    expect(value.summary.hash).toBe(value.hash)
  })

  it('一次性快照按组件声明的数据源读一次，数据与 schema 不符时拒绝', async () => {
    const harnessed = harness({ records: [record('stat', { source: 'demo:count' })] })
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({ widget: 'stat' }) as ShowValue
    expect(value.data).toEqual({ n: 7 })
    expect(value.source).toBe('demo:count')
    // 直接给的数据先过 schema。
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({ widget: 'stat', data: { n: 'x' } }))
      .rejects.toThrow(/data schema/)
    harnessed.context.sources.readSource = async () => ({ n: 'seven' })
    const refusal = await toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({ widget: 'stat' }).catch((error: unknown) => error)
    expect(refusal).toBeInstanceOf(ToolRefusal)
    // 数据源与组件写在拒绝消息里，dataError 自带的那一句只出现一次。
    expect((refusal as Error).message).toMatch(/^数据源 demo:count 给组件 stat 返回的数据不合格：数据与组件的 data schema 不符：/)
    expect((refusal as Error).message.match(/data schema 不符/g)).toHaveLength(1)
  })

  it('数据源交出来的数据不合 schema 时按提供方记一次失败，直接给的数据不计', async () => {
    const harnessed = harness({ records: [record('stat', { source: 'demo:count' })] })
    const tool = toolOf(harnessed, WIDGET_TOOL_NAMES.show)
    const health = harnessed.context.sources.health
    // 直接给的数据是调用方写错的，提供方根本没有被调用：这一条不计提供方的失败（D31）。
    await expect(tool.execute({ widget: 'stat', data: { n: 'x' } })).rejects.toThrow(/data schema/)
    expect(health.snapshot()).toEqual([])
    harnessed.context.sources.readSource = async () => ({ n: 'seven' })
    await expect(tool.execute({ widget: 'stat' })).rejects.toThrow(/data schema/)
    const records = health.snapshot()
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ provider: 'demo', failures: 1, timeouts: 0 })
    expect(records[0]?.lastError).toMatch(/^provider-output：数据源 demo:count 给组件 stat 的数据不合格：数据与组件的 data schema 不符：/)
    expect(records[0]?.lastError?.match(/data schema 不符/g)).toHaveLength(1)
  })

  it('props、size 与参数组合不合规时拒绝', async () => {
    const schema = { type: 'object', additionalProperties: false, properties: { title: { type: 'string' } } }
    const harnessed = harness({ records: [record('stat', { props: schema, sizes: ['s'] })] })
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({ widget: 'stat', props: { title: 1 } }))
      .rejects.toThrow(/props schema/)
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({ widget: 'stat', size: 'xl' }))
      .rejects.toThrow(/没有 xl 这个尺寸族/)
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({}))
      .rejects.toThrow(/要写明 id/)
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({ id: 'a', widget: 'stat' }))
      .rejects.toThrow(/只能给一个/)
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.show).execute({ widget: 'ghost' }))
      .rejects.toThrow(ToolRefusal)
  })

  it('返回值同时是工具视图的载荷', async () => {
    const harnessed = harness({ records: [record('stat', { sizes: ['s'] })] })
    const tool = toolOf(harnessed, WIDGET_TOOL_NAMES.show)
    const value = await tool.execute({ widget: 'stat' })
    expect(tool.output.presentationMeta).toBeTypeOf('function')
    expect(tool.output.presentationMeta?.(undefined, value)).toEqual(value)
    // 没有视图的工具不声明载荷。
    expect(toolOf(harnessed, WIDGET_TOOL_NAMES.catalog).output.presentationMeta).toBeUndefined()
  })
})

describe('widget_define', () => {
  /** 一个可写的临时用户目录。 */
  async function userRoot(): Promise<WidgetRoot> {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-widget-board-define-'))
    roots.push(dir)
    return { dir, source: 'user' }
  }

  it('写下组件目录、manifest 与文件，并重读组件库', async () => {
    const root = await userRoot()
    const harnessed = harness({ roots: [root] })
    let reloaded = 0
    harnessed.toolContext.reload = async () => {
      reloaded += 1
      harnessed.context.records.set('mine', record('mine'))
    }
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.define).execute({
      id: 'mine',
      manifest: { id: 'mine', title: { zh: '我的', en: 'Mine' }, version: '0.1.0', sizes: ['s'] },
      files: { 'index.html': '<p>hi</p>', 'style.css': 'p{}', 'main.js': 'void 0' },
    })
    expect((value as { id: string }).id).toBe('mine')
    expect(reloaded).toBe(1)
    const written = JSON.parse(await readFile(join(root.dir, 'mine', 'widget.json'), 'utf8')) as { id: string }
    expect(written.id).toBe('mine')
    expect(await readFile(join(root.dir, 'mine', 'main.js'), 'utf8')).toBe('void 0')
  })

  it('自检把任务交给会话页面，页面交回的报告写进结果与模型看到的文字', async () => {
    const harnessed = harness({ roots: [await userRoot()] })
    harnessed.toolContext.reload = async () => {
      harnessed.context.records.set('mine', record('mine', { minBox: { w: 2, h: 14 } }))
    }
    const tool = toolOf(harnessed, WIDGET_TOOL_NAMES.define)
    const running = tool.execute({
      id: 'mine',
      manifest: { id: 'mine', title: { zh: '我的', en: 'Mine' }, version: '0.1.0', sizes: ['s'], data: { type: 'object', properties: { n: { type: 'number' } } } },
      files: { 'index.html': '<p>hi</p>', 'style.css': 'p{}' },
      preview: { props: {}, data: { n: 3 } },
    }, { callId: 'define-1', signal: new AbortController().signal })
    // 会话页面：轮询到任务，量完交回一个有问题的盒子。
    let job = harnessed.context.selfChecks.take('define-1')
    for (let attempt = 0; attempt < 50 && job === 'pending'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1))
      job = harnessed.context.selfChecks.take('define-1')
    }
    expect(job).toMatchObject({ widget: 'mine', data: { n: 3 }, boxes: [{ cols: 2, h: 14 }, { cols: 4, h: 30 }] })
    harnessed.context.selfChecks.settle('define-1', [{ box: { cols: 2, h: 14 }, problems: ['脚本错误：boom'] }])
    const value = await running as DefineValue
    expect(value.check).toMatchObject({ status: 'failed', problems: ['脚本错误：boom'] })
    expect(value.preview).toEqual({ props: {}, data: { n: 3 } })
    const text = tool.output.render({}, value)[0]?.text ?? ''
    expect(text).toMatch(/自检发现问题[\s\S]*boom[\s\S]*replace: true/)
    expect(tool.output.presentationMeta?.({}, value)).toEqual(value)
  })

  it('没有页面接手时结果写明 unverified', async () => {
    const harnessed = harness({ roots: [await userRoot()] })
    harnessed.toolContext.reload = async () => { harnessed.context.records.set('mine', record('mine')) }
    const value = await toolOf(harnessed, WIDGET_TOOL_NAMES.define).execute({
      id: 'mine',
      manifest: { id: 'mine', title: { zh: '我的', en: 'Mine' }, version: '0.1.0', sizes: ['s'] },
      files: { 'index.html': '<p>hi</p>', 'style.css': 'p{}' },
    }) as DefineValue
    expect(value.check.status).toBe('unverified')
    expect(value.preview).toEqual({ props: {}, data: null })
  })

  it('preview 不符合组件自己的 schema 时在写盘之前拒绝', async () => {
    const root = await userRoot()
    const harnessed = harness({ roots: [root] })
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.define).execute({
      id: 'mine',
      manifest: { id: 'mine', title: { zh: '我的', en: 'Mine' }, version: '0.1.0', sizes: ['s'], data: { type: 'object', required: ['n'] } },
      files: { 'index.html': '<p></p>', 'style.css': 'p{}' },
      preview: { data: {} },
    })).rejects.toThrow(/preview\.data/)
    await expect(readFile(join(root.dir, 'mine', 'widget.json'), 'utf8')).rejects.toThrow()
  })

  it('缺 index.html 或 style.css 时拒绝', async () => {
    const harnessed = harness({ roots: [await userRoot()] })
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.define).execute({
      id: 'mine',
      manifest: { id: 'mine', title: { zh: '我的', en: 'Mine' }, version: '0.1.0', sizes: ['s'] },
      files: { 'index.html': '<p></p>' },
    })).rejects.toThrow(/style\.css/)
  })

  it('manifest 不合格时把原因说清楚', async () => {
    const harnessed = harness({ roots: [await userRoot()] })
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.define).execute({
      id: 'mine',
      manifest: { id: 'mine', title: { zh: '我的' }, version: 'nope', sizes: [] },
      files: { 'index.html': '<p></p>', 'style.css': 'p{}' },
    })).rejects.toThrow(/manifest 不合格/)
  })

  it('文件路径不许越出组件目录', async () => {
    const harnessed = harness({ roots: [await userRoot()] })
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.define).execute({
      id: 'mine',
      manifest: { id: 'mine', title: { zh: '我的', en: 'Mine' }, version: '0.1.0', sizes: ['s'] },
      files: { 'index.html': '<p></p>', 'style.css': 'p{}', '../escape.js': 'x' },
    })).rejects.toThrow(/留在组件目录之内/)
  })

  it('覆盖已有的组件要显式带上 replace', async () => {
    const root = await userRoot()
    const harnessed = harness({ roots: [root] })
    // 覆盖一个不在组件库里的 id：没有 replace 时拒绝，带上之后重读发现它没进库也拒绝。
    const args = {
      id: 'fresh',
      manifest: { id: 'fresh', title: { zh: '新的', en: 'Fresh' }, version: '0.1.0', sizes: ['s'] },
      files: { 'index.html': '<p></p>', 'style.css': 'p{}' },
    }
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.define).execute({ ...args, replace: true })).rejects.toThrow(/重读之后没有/)
    harnessed.context.records.set('fresh', record('fresh'))
    await expect(toolOf(harnessed, WIDGET_TOOL_NAMES.define).execute(args)).rejects.toThrow(/replace: true/)
  })
})

describe('数据校验的接缝', () => {
  it('没有 schema 时任何数据都放行', () => {
    expect(dataError(undefined, { anything: true })).toBeUndefined()
  })
})

/**
 * 作者域 id（D8、D30）：市场来源的组件 id 形如 `<作者域>.<名字>`，本地组件是扁平 id。
 *
 * 组件库自己怎么读、什么时候拒绝这类 id 由 `library.test.ts` 盯着；这里接在它后面判会话工具面：带点的
 * id 不拆开成名字、也不加来源前缀，一次性内联快照另有宿主起的实例 id。
 */
describe('作者域 id 进会话工具面', () => {
  it('组件库读出来的 id 原样列出：带作者域的不拆开，旧的扁平 id 不改名', async () => {
    const root = authorDomainRoot()
    await widgetDir(join(root, 'user'), 'weather', 'weather')
    await widgetDir(join(root, 'market'), 'nwflower.clock', 'nwflower.clock')
    const load = await loadLibrary([
      { dir: join(root, 'user'), source: 'user' },
      { dir: join(root, 'market'), source: 'market', authorDomain: true },
    ])
    expect([...load.records.keys()].sort()).toEqual(['nwflower.clock', 'weather'])

    const harnessed = harness({ records: [...load.records.values()] })
    const catalog = await toolOf(harnessed, WIDGET_TOOL_NAMES.catalog).execute({}) as { widgets: { id: string, source: string }[] }
    expect(catalog.widgets.map((entry) => entry.id).sort()).toEqual(['nwflower.clock', 'weather'])
    expect(catalog.widgets.find((entry) => entry.id === 'nwflower.clock')?.source).toBe('market')
    // 放卡时按同一个字符串取组件，卡片记住的也是它。
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'nwflower.clock' }) as { widget: string }
    expect(placed.widget).toBe('nwflower.clock')
    expect(harnessed.context.board.instances[0]?.widget).toBe('nwflower.clock')
  })

  it('一次性快照的实例 id 与组件 id 分开写：前者是 inline-<uuid>，后者是作者域原值', async () => {
    const harnessed = harness({ records: [{ ...record('nwflower.clock', { sizes: ['s', 'l'] }), source: 'market' }, record('stat', { sizes: ['s', 'l'] })] })
    const tool = toolOf(harnessed, WIDGET_TOOL_NAMES.show)
    const clock = await tool.execute({ widget: 'nwflower.clock' }) as ShowValue
    expect(clock.widget).toBe('nwflower.clock')
    expect(clock.id).toMatch(/^inline-[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/)
    expect(clock.id).not.toContain('nwflower')
    expect(tool.output.render(undefined, clock)[0]?.text).toContain('nwflower.clock')

    // 旧的扁平 id 走同一条路径，实例 id 与组件 id 同样分开。
    const flat = await tool.execute({ widget: 'stat' }) as ShowValue
    expect(flat.widget).toBe('stat')
    expect(flat.id).toMatch(/^inline-/)

    // 看板上的卡：显示时用的还是卡片自己的实例 id，组件 id 照旧是作者域原值。
    const placed = await toolOf(harnessed, WIDGET_TOOL_NAMES.place).execute({ widget: 'nwflower.clock' }) as { id: string }
    const shown = await tool.execute({ id: placed.id }) as ShowValue
    expect(shown.id).toBe(placed.id)
    expect(shown.widget).toBe('nwflower.clock')
  })
})

describe('只读工具的并发安全声明', () => {
  it('widget_board 总是并发安全，widget_catalog 在未传入 expose 时并发安全，写工具保持独占', () => {
    const harnessed = harness()
    const board = toolOf(harnessed, WIDGET_TOOL_NAMES.board)
    expect(board.isConcurrencySafe?.({})).toBe(true)
    expect(board.isConcurrencySafe?.({ board: 'second' })).toBe(true)

    const catalog = toolOf(harnessed, WIDGET_TOOL_NAMES.catalog)
    expect(catalog.isConcurrencySafe?.({})).toBe(true)
    expect(catalog.isConcurrencySafe?.({ source: 'builtin' })).toBe(true)
    expect(catalog.isConcurrencySafe?.({ expose: [WIDGET_TOOL_NAMES.place] })).toBe(false)

    for (const name of [WIDGET_TOOL_NAMES.define, WIDGET_TOOL_NAMES.place, WIDGET_TOOL_NAMES.remove, WIDGET_TOOL_NAMES.push, WIDGET_TOOL_NAMES.show]) {
      expect(toolOf(harnessed, name).isConcurrencySafe, name).toBeUndefined()
    }
  })
})

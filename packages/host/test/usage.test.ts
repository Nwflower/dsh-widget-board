/**
 * 用量汇总读取器（D24）：验证宿主提供 `sessionPersistence` 时优先走持久化枚举与 revision 缓存
 * （兼容 JSONL 与 SQLite 每事件一行后端），以及缺少该服务时的磁盘 JSONL 扫描回退。
 */
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createUsageReader } from '../src/usage'

const scratchDirs: string[] = []

function makeScratchDir(label: string): string {
  const dir = join(process.cwd(), '.debug', 'tests', `usage-${label}-${String(process.pid)}-${String(Date.now())}-${String(Math.random()).slice(2, 8)}`)
  scratchDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(scratchDirs.splice(0).map(async (dir) => {
    await rm(dir, { recursive: true, force: true })
  }))
})

function assistantEvent(time: number, turn: number, inputTokens: number, outputTokens: number) {
  return {
    type: 'assistant/message',
    time,
    turn,
    step: 1,
    data: { usage: { inputTokens, outputTokens, cacheReadTokens: 0, cacheWriteTokens: 0 } },
  }
}

describe('createUsageReader', () => {
  it('优先使用 sessionPersistence.list 与 revision 缓存，磁盘无 JSONL 文件时也能汇总 SQLite 后端会话', async () => {
    const home = makeScratchDir('sqlite')
    const time = new Date(2026, 10, 28, 10, 15, 0).getTime()
    let revision = 'sqlite:rev-1'
    let events = [assistantEvent(time, 1, 100, 40)]
    let observed = 0
    let disposed = 0

    const services: Record<string, unknown> = {
      sessionPersistence: {
        async list() {
          return [{ header: { id: 'sess-sqlite-1' }, revision }]
        },
      },
      sessionQuery: {
        async observeSession(id: string) {
          expect(id).toBe('sess-sqlite-1')
          observed += 1
          return {
            events,
            [Symbol.dispose]() { disposed += 1 },
          }
        },
      },
    }
    const ctx = { get: (name: string) => services[name] }
    const read = createUsageReader(ctx, home)

    const first = await read()
    expect(first.ready).toBe(true)
    expect(first.totals).toEqual({ input: 100, output: 40, cacheRead: 0, cacheWrite: 0, calls: 1 })
    expect(first.hours[10]).toBe(1)
    expect(observed).toBe(1)
    expect(disposed).toBe(1)

    // revision 未变化时直接命中缓存，不再调用 observeSession。
    const second = await read()
    expect(second.totals).toEqual({ input: 100, output: 40, cacheRead: 0, cacheWrite: 0, calls: 1 })
    expect(observed).toBe(1)

    // revision 前进后重新折算并更新缓存。
    revision = 'sqlite:rev-2'
    events = [assistantEvent(time, 1, 100, 40), assistantEvent(time + 60_000, 2, 50, 20)]
    const third = await read()
    expect(third.totals).toEqual({ input: 150, output: 60, cacheRead: 0, cacheWrite: 0, calls: 2 })
    expect(third.hours[10]).toBe(2)
    expect(observed).toBe(2)
    expect(disposed).toBe(2)
  })

  it('缺少 sessionPersistence 时回退到扫描磁盘 JSONL 目录', async () => {
    const root = makeScratchDir('jsonl')
    const dshRoot = join(root, 'dsh')
    const sessionDir = join(dshRoot, 'sessions', 'proj-a', 'sess-jsonl-1')
    await mkdir(sessionDir, { recursive: true })
    await writeFile(join(sessionDir, 'session.jsonl'), '{"type":"meta"}\n', 'utf8')

    const time = new Date(2026, 10, 28, 14, 0, 0).getTime()
    let reads = 0
    const services: Record<string, unknown> = {
      dshHomePath: (...parts: string[]) => join(dshRoot, ...parts),
      sessionQuery: {
        async readSession(id: string) {
          expect(id).toBe('sess-jsonl-1')
          reads += 1
          return { events: [assistantEvent(time, 1, 25, 15)] }
        },
      },
    }
    const read = createUsageReader({ get: (name: string) => services[name] }, join(root, 'board'))

    const first = await read()
    expect(first.totals).toEqual({ input: 25, output: 15, cacheRead: 0, cacheWrite: 0, calls: 1 })
    expect(reads).toBe(1)

    const second = await read()
    expect(second.totals.calls).toBe(1)
    expect(reads).toBe(1)
  })
})

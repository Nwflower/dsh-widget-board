/**
 * DSH 0.2.3 路径与工作目录跟随测试：
 * - `expandHomePath` 支持 `~`、`~/...`、`~\...` 展开；
 * - `resolveRepoCwd` 优先采用宿主 `workingDirectory` 服务（跟踪 worktree 切换），缺席时回退 `header.cwd`。
 */
import { homedir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveRepoCwd } from '../src/git-utils'
import { expandHomePath } from '../src/home'

describe('expandHomePath', () => {
  it('展开波浪号前缀并保留绝对路径与相对路径', () => {
    const home = homedir()
    expect(expandHomePath('~')).toBe(home)
    expect(expandHomePath('~/dsh-home')).toBe(path.join(home, 'dsh-home'))
    expect(expandHomePath('~\\dsh-home\\sub')).toBe(path.join(home, 'dsh-home', 'sub'))
    expect(expandHomePath('/abs/path')).toBe('/abs/path')
    expect(expandHomePath('~other')).toBe('~other')
  })
})

describe('resolveRepoCwd', () => {
  it('优先读宿主 workingDirectory 返回的会话当前目录（如 worktree 切换之后）', () => {
    const session = { id: 's1', header: { cwd: '/repo/original' } }
    const resolved = resolveRepoCwd({}, {
      sessions: () => ({ list: () => [session] }),
      workingDirectory: () => ({ get: (target) => (target === session ? '/repo/worktree-a' : '') }),
      workspaces: () => ({ list: () => [{ id: 'w1', path: '/repo/workspace' }] }),
      defaultCwd: '/repo/default',
    })
    expect(resolved).toBe('/repo/worktree-a')
  })

  it('workingDirectory 未返回目录时回退到会话初始 header.cwd', () => {
    const session = { id: 's1', header: { cwd: '/repo/original' } }
    const resolved = resolveRepoCwd({}, {
      sessions: () => ({ list: () => [session] }),
      workingDirectory: () => ({ get: () => '' }),
      workspaces: () => ({ list: () => [{ id: 'w1', path: '/repo/workspace' }] }),
      defaultCwd: '/repo/default',
    })
    expect(resolved).toBe('/repo/original')
  })
})

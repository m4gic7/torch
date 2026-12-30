import { execFile, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const cli = resolve('dist/devrelay.mjs')
let sandbox: string
let home: string
let project: string
let dir: string
let file: string

beforeEach(() => {
  sandbox = mkdtempSync(join(realpathSync(tmpdir()), 'devrelay-registry-'))
  home = join(sandbox, 'home')
  mkdirSync(home)
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  dir = join(home, '.config/devrelay')
  file = join(dir, 'projects.json')
  project = join(sandbox, '业务 项目')
  mkdirSync(join(project, '.devrelay/tasks'), { recursive: true })
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(sandbox, { recursive: true })
})

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: project, encoding: 'utf8' })
}

function ok(...args: string[]) {
  const result = run(...args)
  expect(result.status, result.stderr).toBe(0)
  return JSON.parse(result.stdout)
}

it('空登记表只读，兼容无安装清单的空闲项目，真实路径去重且不影响主目录状态', () => {
  expect(ok('project', 'list')).toEqual([])
  expect(readdirSync(home)).toEqual([])
  expect(ok('project', 'add')).toEqual({ project, changed: true })
  const before = statSync(file)
  const alias = join(sandbox, 'alias')
  symlinkSync(project, alias, 'dir')
  expect(ok('project', 'add', alias)).toEqual({ project, changed: false })
  expect(statSync(file).mtimeMs).toBe(before.mtimeMs)
  expect(ok('project', 'list')).toEqual([project])
  expect(ok('status', '-C', home).state).toBe('not_initialized')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ format: 1, projects: [project] })
  if (process.platform !== 'win32') {
    expect(statSync(dir).mode & 0o777).toBe(0o700)
    expect(before.mode & 0o777).toBe(0o600)
  }
})

it('拒绝空工作区和符号链接目录，源码仓库没有 tasks 时可按工作流文件识别', () => {
  const workspace = join(sandbox, '.devrelay')
  mkdirSync(workspace)
  expect(run('project', 'add', sandbox).status).toBeGreaterThan(0)
  expect(run('project', 'add', '').status).toBeGreaterThan(0)
  const tasks = join(workspace, 'tasks')
  symlinkSync(join(project, '.devrelay/tasks'), tasks, 'dir')
  expect(run('project', 'add', sandbox).status).toBeGreaterThan(0)
  expect(readdirSync(home)).toEqual([])
  unlinkSync(tasks)
  writeFileSync(join(workspace, 'workflow.md'), '# DevRelay')
  ok('project', 'add', sandbox)
  expect(ok('project', 'list')).toEqual([sandbox])
})

it('可移除在线和失联项目，登记与移除不改动任何任务或当前指针', () => {
  ok('task', 'create', '原有任务')
  const snapshot = () => readdirSync(project, { recursive: true, encoding: 'utf8' }).sort().map(name => {
    const path = join(project, name)
    const info = statSync(path)
    return [name, info.mtimeMs, info.isFile() ? readFileSync(path, 'utf8') : null]
  })
  const before = snapshot()
  ok('project', 'add')
  expect(ok('project', 'remove', '.')).toEqual({ project, changed: true })
  expect(snapshot()).toEqual(before)
  ok('project', 'add')
  const old = project
  project = join(sandbox, 'moved')
  renameSync(old, project)
  expect(ok('project', 'list')).toEqual([old])
  ok('project', 'remove', old)
  expect(ok('project', 'list')).toEqual([])
  expect(snapshot()).toEqual(before)
})

it('多进程并发登记保留所有项目，移除时优先匹配已被链接替代的原路径', async () => {
  const paths = Array.from({ length: 8 }, (_, i) => join(sandbox, 'project-' + i))
  await Promise.all(paths.map(path => {
    mkdirSync(join(path, '.devrelay/tasks'), { recursive: true })
    return promisify(execFile)(process.execPath, [cli, 'project', 'add', path], { cwd: sandbox })
  }))
  expect(ok('project', 'list').sort()).toEqual(paths)
  const first = paths.shift()!
  renameSync(first, join(sandbox, 'moved'))
  symlinkSync(paths[0]!, first, 'dir')
  ok('project', 'remove', first)
  expect(ok('project', 'list').sort()).toEqual(paths)
  expect(readdirSync(dir)).toEqual(['projects.json'])
})

it.each(['{', '{"format":2,"projects":[]}', '{"format":1,"projects":["relative"]}', '{"format":1,"projects":[],"unknown":true}'])(
  '拒绝覆盖损坏或不兼容的登记表 %s', data => {
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, data)
    for (const args of [['list'], ['add'], ['remove', project]]) {
      const result = run('project', ...args)
      expect(result.status).toBeGreaterThan(0)
      expect(result.stderr).toContain('登记表')
    }
    expect(readFileSync(file, 'utf8')).toBe(data)
    expect(readdirSync(dir)).toEqual(['projects.json'])
  },
)

it('拒绝经符号链接读写配置目录和登记表', () => {
  const config = join(home, '.config')
  symlinkSync(project, config, 'dir')
  expect(run('project', 'add').status).toBeGreaterThan(0)
  expect(readdirSync(project)).toEqual(['.devrelay'])
  unlinkSync(config)
  mkdirSync(dir, { recursive: true })
  const target = join(sandbox, 'registry')
  const data = '{"format":1,"projects":[]}'
  writeFileSync(target, data)
  symlinkSync(target, file)
  expect(run('project', 'list').status).toBeGreaterThan(0)
  expect(run('project', 'add').status).toBeGreaterThan(0)
  expect(realpathSync(file)).toBe(target)
  expect(readFileSync(target, 'utf8')).toBe(data)
})

it('等待超时不删除已有锁，查询不受写锁影响', () => {
  mkdirSync(file + '.lock', { recursive: true })
  expect(ok('project', 'list')).toEqual([])
  const result = run('project', 'add')
  expect(result.status).toBeGreaterThan(0)
  expect(result.stderr).toContain('登记表忙')
  expect(readdirSync(dir)).toEqual(['projects.json.lock'])
})

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DagStatus } from '../../src/core/task/enums.js'

const cli = resolve('dist/torch.mjs')
const manifest = '.torch/install.json'
const runtime = '.torch/scripts/torch.mjs'
const workflow = '.torch/workflow.md'
const skills = ['start', 'brainstorm', 'continue'].map(skill => `.agents/skills/torch-${skill}/SKILL.md`)
const template = '.torch/templates/prd.md'
const implementation = '.torch/templates/implement.md'
const roles = ['plan', 'implement', 'check'].map(role => `.codex/agents/torch-${role}.toml`)
let root: string
let home: string
const file = (name: string) => join(root, name)
const read = (name: string) => readFileSync(file(name), 'utf8')
const write = (name: string, text: string) => writeFileSync(file(name), text)
const hash = (content: string) => createHash('sha256').update(content).digest('hex')

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'torch-update-home-'))
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  root = mkdtempSync(join(tmpdir(), 'torch-update-'))
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true })
  rmSync(root, { recursive: true })
})

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' })
}

function ok(...args: string[]) {
  const result = run(...args)
  expect(result.status, result.stderr).toBe(0)
  return JSON.parse(result.stdout)
}

function snapshot() {
  return readdirSync(root, { recursive: true, encoding: 'utf8' }).sort().map(name => {
    const info = lstatSync(file(name))
    return [name, info.mtimeMs, info.isFile() ? hash(read(name)) : null]
  })
}

function rejected(reason: string) {
  const before = snapshot()
  for (const args of [[], ['--dry-run']]) {
    const result = run('update', ...args)
    expect(result.status).toBeGreaterThan(0)
    expect(result.stderr).toContain(reason)
    expect(snapshot()).toEqual(before)
  }
}

it('升级、预览、查询和任务命令不会自动登记旧项目', () => {
  ok('init')
  rmSync(join(home, '.config'), { recursive: true })
  ok('version')
  ok('status')
  ok('task', 'create', '本地任务')
  ok('task', 'list')
  ok('update', '--dry-run')
  ok('update')
  expect(readdirSync(home)).toEqual([])
})

it('查询清单版本和调用方版本，不写入目标，旧安装只接纳相同资源', () => {
  ok('init')
  const version = run('--version').stdout.trim()
  const data = JSON.parse(read(manifest))
  expect(data.version).toBe(version)
  expect(data.files[runtime]).toBe(hash(read(runtime)))
  expect(data.files['.torch/spec/common.md']).toBeUndefined()
  write(manifest, JSON.stringify({ ...data, version: '0.0.1' }))
  const before = snapshot()
  expect(ok('version', '-C', root)).toMatchObject({ cliVersion: version, installedVersion: '0.0.1' })
  expect(snapshot()).toEqual(before)
  rmSync(file(manifest))
  expect(ok('version').installedVersion).toBeNull()
  const original = read(workflow)
  write(workflow, '旧版或定制')
  rejected(workflow)
  write(workflow, original)
  expect(ok('update').created).toEqual([manifest])
  expect(ok('version').installedVersion).toBe(version)
})

it('同版本按摘要升级，保留入口前后内容和项目数据，预览和执行一致，重复运行不写入', () => {
  ok('init')
  const task = ok('task', 'create', '保留任务')
  const dir = `.torch/tasks/${task.id}`
  const spec = '.torch/spec/common.md'
  write(spec, '定制规范')
  write(`${dir}/prd.md`, '已有需求与讨论结论')
  const preserved = [
    spec, '.torch/spec/index.md', '.torch/.current-task',
    `${dir}/task.json`, `${dir}/prd.md`, `${dir}/implement.md`, `${dir}/context.json`,
  ]
  const values = preserved.map(read)
  const data = JSON.parse(read(manifest))
  const entry = read('AGENTS.md')
  // 同步旧内容与清单摘要，模拟未被项目定制过的托管资源。
  const managed = [runtime, workflow, ...skills, implementation, ...roles]
  for (const name of managed) {
    write(name, read(name) + '\n// old')
    data.files[name] = hash(read(name))
  }
  const old = entry.trimEnd().replace('# torch', '# OLD')
  data.files['AGENTS.md'] = hash(old)
  write('AGENTS.md', '前言\n' + old + '\n后记')
  // 模拟尚无全局技能管理入口的旧版安装。
  const added = '.agents/skills/torch-skill/SKILL.md'
  delete data.files[added]
  rmSync(file(added))
  write(manifest, JSON.stringify(data))
  rmSync(file(template))
  const before = snapshot()
  const preview = ok('update', root, '--dry-run')
  expect(snapshot()).toEqual(before)
  expect(preview.created.sort()).toEqual([added, template].sort())
  expect(preview.updated.sort()).toEqual([...managed, 'AGENTS.md', manifest].sort())
  expect(ok('update', '-C', root).updated.sort()).toEqual(preview.updated)
  for (const name of [workflow, ...skills, added, implementation, ...roles]) {
    expect(read(name)).toBe(readFileSync(name, 'utf8'))
  }
  expect(read(runtime)).toBe(readFileSync(cli, 'utf8'))
  expect(read('AGENTS.md')).toBe('前言\n' + entry + '后记')
  expect(read('AGENTS.md')).toContain(`node ${runtime} task current`)
  expect(read('AGENTS.md')).toContain(`node ${runtime} skill list`)
  expect(read('AGENTS.md')).not.toContain('npm run')
  expect(preserved.map(read)).toEqual(values)
  const after = snapshot()
  expect(ok('update')).toMatchObject({ created: [], updated: [] })
  expect(snapshot()).toEqual(after)
})

it('独立脚本升级后可继续同一个在途尝试', () => {
  ok('init')
  const { id } = ok('task', 'create', '升级期间保留进度')
  const dir = `.torch/tasks/${id}`
  write(`${dir}/prd.md`, '- AC-01：可继续执行')
  write(`${dir}/implement.md`, [
    '- DAG 并发上限：1', '## T01：实现', '- 对应验收：AC-01', '- 修改范围：src', '- 前置依赖：无', '- 验证方式：单测',
  ].join('\n'))
  const { planDigest } = ok('task', 'submit')
  ok('task', 'approve')
  ok('task', 'start')
  const [attempt] = ok('task', 'dag', 'claim', '--expect', planDigest)
  const state = read(`${dir}/task.json`)
  const data = JSON.parse(read(manifest))
  write(runtime, read(runtime) + '\n// old')
  data.files[runtime] = hash(read(runtime))
  write(manifest, JSON.stringify(data))
  expect(ok('update').updated).toContain(runtime)
  expect(read(`${dir}/task.json`)).toBe(state)

  function dag(...args: string[]) {
    const result = spawnSync(process.execPath, [runtime, 'task', 'dag', ...args], { cwd: root, encoding: 'utf8' })
    expect(result.status, result.stderr).toBe(0)
    return JSON.parse(result.stdout)
  }
  expect(dag('status')).toMatchObject({ id, planDigest, available: 0, nodes: [attempt] })
  expect(dag('claim', '--expect', planDigest)).toEqual([])
  expect(dag('done', attempt.id, '--run', attempt.runId, '--summary', '完成')).toMatchObject({
    status: DagStatus.SUCCEEDED, attempt: 1, runId: attempt.runId,
  })
})

it('未安装、清单损坏、定制冲突、入口标记异常和符号链接均拒绝整批写入', () => {
  rejected('未检测到')
  ok('init')
  rmSync(file(template))
  const data = read(manifest)
  write(manifest, '{}')
  rejected(manifest)
  write(manifest, data)
  const entry = read('AGENTS.md')
  write('AGENTS.md', entry + entry)
  rejected('AGENTS.md')
  write('AGENTS.md', entry.replace('# torch', '# 定制'))
  rejected('AGENTS.md')
  write('AGENTS.md', entry)
  const skill = '.agents/skills/torch-brainstorm/SKILL.md'
  const original = read(skill)
  write(skill, original + '\n项目定制规则\n')
  rejected(skill)
  write(skill, original)
  const plan = read(implementation)
  write(implementation, plan + '\n本项目定制步骤\n')
  rejected(implementation)
  write(implementation, plan)
  write(workflow, '定制')
  rejected(workflow)
  rmSync(file(workflow))
  symlinkSync(file('AGENTS.md'), file(workflow))
  rejected(workflow)
  rmSync(file(workflow))
  rmSync(file('.codex/agents'), { recursive: true })
  symlinkSync(file('.torch/templates'), file('.codex/agents'), 'dir')
  rejected('.codex/agents')
})

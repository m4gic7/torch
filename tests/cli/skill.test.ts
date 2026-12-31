import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

const cli = resolve('dist/torch.mjs')
let root: string, home: string, source: string, cwd: string
const name = 'transaction-review'
const body = '---\nname: transaction-review\ndescription: 审查 Java 事务\n---\n结合回滚路径检查。'

beforeEach(() => {
  root = mkdtempSync(join(realpathSync(tmpdir()), 'torch-skill-cli-'))
  home = join(root, 'home')
  source = join(home, '.agents/skills', '事务 审查')
  cwd = join(root, 'empty')
  mkdirSync(source, { recursive: true })
  mkdirSync(cwd)
  writeFileSync(join(source, 'SKILL.md'), body)
})
afterEach(() => rmSync(root, { recursive: true }))

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, 'skill', ...args], {
    cwd, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8',
  })
}

function ok(...args: string[]) {
  const result = run(...args)
  expect(result.status, result.stderr).toBe(0)
  expect(result.stderr).toBe('')
  return JSON.parse(result.stdout)
}

function fails(...args: string[]) {
  const result = run(...args)
  expect(result.status).toBe(1)
  expect(result.stdout).toBe('')
  expect(result.stderr.trim()).not.toBe('')
}

it('预览和取消不写配置，用户可保留独立模式，并在其他工作目录重分析', () => {
  const [entry] = ok('discover')
  const preview = ok('inspect', entry.id)
  expect(preview).toMatchObject({
    preview: true, name, content: body, defaultMode: 'standalone', conflicts: [],
    analysisStatus: '待分析', codexRequest: expect.stringContaining('由我决定'),
  })
  expect(ok('add', entry.id).token).toEqual(preview.token)
  expect(existsSync(join(home, '.config'))).toBe(false)
  expect(readdirSync(cwd)).toEqual([])

  const opinion = { digest: preview.digest, recommendation: 'replace', overlap: 'Java', reason: '专项审查', risk: '重复审查' }
  const saved = ok('add', entry.id, '--confirm', preview.token, '--analysis', JSON.stringify(opinion))
  expect(saved.skills[0]).toMatchObject({ analysis: opinion, binding: { mode: 'standalone' } })
  cwd = root
  expect(ok('list').skills[0].analysisStatus).toBe('已有分析')
  expect(ok('analyze', name)).toMatchObject({ revision: 1, codexRequest: expect.stringContaining('重新分析') })
  fails('analyze', name, '--analysis', JSON.stringify(opinion))
  const changed = { ...opinion, recommendation: 'enhance' }
  const result = ok('analyze', name, '--revision', '1', '--analysis', JSON.stringify(changed))
  expect(result.skills[0]).toMatchObject({ analysis: changed, binding: { mode: 'standalone' } })
  expect(existsSync(join(cwd, '.torch'))).toBe(false)
}, 15_000)

it('按用户选择过滤候选，检查过期配置、内容变更、更新和原件保留', () => {
  const preview = ok('add', source)
  const confirm = ['add', source, '--confirm', preview.token, '--mode', 'enhance']
  fails(...confirm)
  fails(...confirm, '--analysis', 'not-json')
  const target = ['--phase', 'check', '--target', 'transaction']
  ok(...confirm, ...target)
  expect(ok('candidates').skills).toEqual([])
  expect(ok('candidates', '--phase', 'implement').skills).toEqual([])
  fails('candidates', '--phase', 'bad')
  const [candidate] = ok('candidates', '--phase', 'check').skills
  expect(candidate).toEqual({
    name, digest: preview.digest, description: '审查 Java 事务',
    binding: { mode: 'enhance', phase: 'check', target: 'transaction' },
  })
  expect(ok('read', name, '--expect', candidate.digest).content).toBe(body)
  fails('read', name, '--expect', '0'.repeat(64))
  ok('configure', name, '--revision', '1', '--mode', 'replace', ...target)
  fails('disable', name, '--revision', '1')
  ok('disable', name, '--revision', '2')
  fails('read', name, '--expect', candidate.digest)
  ok('enable', name, '--revision', '3')
  writeFileSync(join(source, 'SKILL.md'), body + '补充')
  const filtered = ok('candidates', '--phase', 'check')
  expect(filtered.skills).toEqual([])
  expect(filtered.skipped[0].name).toBe(name)
  const update = ok('update', name)
  expect(update.previous.digest).toBe(preview.digest)
  expect(update.digest).not.toBe(preview.digest)
  fails('update', name, '--confirm', preview.token)
  const saved = ok('update', name, '--confirm', update.token)
  expect(saved.skills[0].binding.mode).toBe('replace')
  expect(ok('remove', name, '--revision', '5').skills).toEqual([])
  expect(existsSync(join(source, 'SKILL.md'))).toBe(true)
  expect(readdirSync(cwd)).toEqual([])
}, 20_000)

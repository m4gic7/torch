import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { parseBinding, type Skill } from '../../src/core/skill/model.js'
import { changeSkillRegistry, readSkillRegistry } from '../../src/storage/skill-registry.js'

let home: string, dir: string, file: string
function local(name: string): Skill {
  const path = join(home, name)
  return {
    name, description: '测试', source: { kind: 'local', path, realPath: path },
    digest: 'a'.repeat(64), enabled: true, binding: parseBinding(),
  }
}

beforeEach(() => {
  home = mkdtempSync(join(realpathSync(tmpdir()), 'torch-skill-registry-'))
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  dir = join(home, '.config/torch')
  file = join(dir, 'skills.json')
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true })
})

it('空配置只读，用户目录隔离，重复变更不增加版本', async () => {
  expect(await readSkillRegistry()).toEqual({ format: 1, revision: 0, skills: [] })
  expect(readdirSync(home)).toEqual([])
  const saved = await changeSkillRegistry(0, skills => { skills.push(local('first')) })
  expect(saved.revision).toBe(1)
  expect(await changeSkillRegistry(1, () => {})).toEqual(saved)
  if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600)
  const other = join(home, 'other')
  mkdirSync(other)
  vi.stubEnv('HOME', other).stubEnv('USERPROFILE', other)
  expect((await readSkillRegistry()).skills).toEqual([])
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  expect(await readSkillRegistry()).toEqual(saved)
})

it('并发修改同一修订只接受一次，不留临时文件或锁', async () => {
  const writes = await Promise.allSettled(['one', 'two', 'three'].map(name =>
    changeSkillRegistry(0, skills => { skills.push(local(name)) })))
  expect(writes.filter(r => r.status === 'fulfilled')).toHaveLength(1)
  expect((await readSkillRegistry()).skills).toHaveLength(1)
  await expect(changeSkillRegistry(0, () => {})).rejects.toThrow('版本已变化')
  expect(readdirSync(dir)).toEqual(['skills.json'])
})

it('失败或重新启用冲突不写坏旧注册表，禁用后可换用另一个替换技能', async () => {
  const binding = parseBinding({ mode: 'replace', phase: 'check', target: 'Java' })
  await changeSkillRegistry(0, skills => { skills.push({ ...local('a'), binding }, { ...local('b'), binding, enabled: false }) })
  const before = readFileSync(file)
  await expect(changeSkillRegistry(1, skills => { skills[1]!.enabled = true })).rejects.toThrow('替换技能')
  await expect(changeSkillRegistry(1, () => { throw new Error('失败') })).rejects.toThrow('失败')
  expect(readFileSync(file)).toEqual(before)
  const updated = await changeSkillRegistry(1, skills => {
    skills[0]!.enabled = false
    skills[1]!.enabled = true
  })
  expect(updated.revision).toBe(2)
  expect(updated.skills.filter(s => s.enabled).map(s => s.name)).toEqual(['b'])
})

it.each(['corrupt', 'link', 'dir-link'])('拒绝损坏与链接，保留原数据 %s', async kind => {
  const other = join(home, 'other')
  mkdirSync(other)
  const data = '{"format":2}'
  if (kind === 'dir-link') symlinkSync(other, join(home, '.config'), 'dir')
  else {
    mkdirSync(dir, { recursive: true })
    if (kind === 'link') symlinkSync(join(other, 'source'), file)
    writeFileSync(file, data)
  }
  await expect(readSkillRegistry()).rejects.toThrow()
  await expect(changeSkillRegistry(0, () => {})).rejects.toThrow()
  if (kind === 'dir-link') expect(readdirSync(other)).toEqual([])
  else expect(readFileSync(file, 'utf8')).toBe(data)
})

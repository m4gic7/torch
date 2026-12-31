import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  addSkill, changeSkill, discoverSkills, inspectSkill, inspectUpdate, isPublicSkillInput,
  listSkills, readSkill, skillCandidates, updateSkill,
} from '../../src/core/skill/service.js'
import { storePackage } from '../../src/storage/skill-files.js'

let home: string, root: string, entry: string
const skill = '---\nname: java-tx\ndescription: >-\n  Java\n  事务审查\n---\n检查服务边界'
const github = 'github:org/repo/skill#main'
const binding = { mode: 'enhance', phase: 'check', target: '事务' } as const

beforeEach(() => {
  home = mkdtempSync(join(realpathSync(tmpdir()), 'torch-skill-source-'))
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  root = join(home, 'library')
  entry = join(home, '.codex/skills/java')
  mkdirSync(join(home, '.codex/skills'), { recursive: true })
  mkdirSync(join(root, 'references'), { recursive: true })
  writeFileSync(join(root, 'SKILL.md'), skill)
  writeFileSync(join(root, 'references/test.md'), 'case')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true })
})

it('个人库入口只读发现，核对多行文本、资源和链接目标，重复登记沿用原模式', async () => {
  symlinkSync(root, entry, 'dir')
  const [row] = await discoverSkills()
  expect(row).toMatchObject({ origin: 'codex', name: 'java-tx', description: 'Java 事务审查' })
  expect(isPublicSkillInput(row!.id)).toBe(true)
  expect(isPublicSkillInput(root)).toBe(false)
  const first = await inspectSkill(row!.id)
  expect(first.files).toEqual(['SKILL.md', 'references/test.md'])
  expect(existsSync(join(home, '.config'))).toBe(false)
  writeFileSync(join(root, 'references/test.md'), 'new case')
  await expect(addSkill(row!.id, first)).rejects.toThrow('预览已变化')
  const next = await inspectSkill(row!.id)
  const registered = await addSkill(row!.id, next)
  expect(registered.skills[0]!.binding.mode).toEqual('standalone')
  expect(await addSkill(root, { token: (await inspectSkill(root)).token, binding })).toEqual(registered)
  expect((await readSkill('java-tx', next.digest)).content).toBe(skill)
  await expect(readSkill('java-tx', first.digest)).rejects.toThrow('摘要')
  unlinkSync(entry)
  symlinkSync(home, entry, 'dir')
  expect((await skillCandidates()).skipped[0]!.reason).toContain('链接已改向')
  await expect(inspectUpdate('java-tx')).rejects.toThrow('链接已改向')
  await changeSkill('java-tx', 1, { action: 'remove' })
  expect(readFileSync(join(root, 'SKILL.md'), 'utf8')).toBe(skill)
})

it('阶段过滤、禁用、重分析、内容变化及更新互不覆盖', async () => {
  const initial = await inspectSkill(root)
  await addSkill(root, { token: initial.token, binding })
  const analysis = { digest: initial.digest, recommendation: 'replace' as const, overlap: '审查', reason: '同目标', risk: '重复' }
  await changeSkill('java-tx', 1, { action: 'analysis', analysis })
  expect((await skillCandidates('implement')).skills).toEqual([])
  expect((await skillCandidates('check')).skills[0]).toMatchObject({ binding, analysis })
  await changeSkill('java-tx', 2, { action: 'disable' })
  expect((await skillCandidates('check')).skills).toEqual([])
  await expect(readSkill('java-tx', initial.digest)).rejects.toThrow('禁用')
  await changeSkill('java-tx', 3, { action: 'enable' })
  writeFileSync(join(root, 'SKILL.md'), skill + '变化')
  expect((await listSkills()).skills[0]!.problem).toContain('已变化')
  const update = await inspectUpdate('java-tx')
  expect(update.previous?.digest).toBe(initial.digest)
  expect(update.digest).not.toBe(initial.digest)
  const result = await updateSkill('java-tx', update)
  expect(result.skills[0]!.binding).toEqual(binding)
  expect(result.skills[0]!.analysis).toBeUndefined()
  await expect(changeSkill('java-tx', 5, { action: 'analysis', analysis })).rejects.toThrow('过期')
  await expect(updateSkill('java-tx', update)).rejects.toThrow('预览已变化')
})

it('拒绝同名异源、保留名称、包内链接以及未确认的改动', async () => {
  mkdirSync(entry)
  writeFileSync(join(entry, 'SKILL.md'), skill)
  const inspected = await inspectSkill(root)
  expect(inspected.conflicts.join()).toContain('同名')
  await expect(addSkill(root, inspected)).rejects.toThrow('同名')
  writeFileSync(join(root, 'SKILL.md'), skill.replace('java-tx', 'torch-start'))
  await expect(inspectSkill(root)).rejects.toThrow('保留')
  symlinkSync(join(entry, 'SKILL.md'), join(root, 'bad'))
  await expect(inspectSkill(root)).rejects.toThrow('链接')
  expect((await listSkills()).skills).toEqual([])
})

/** 按 GitHub 树模式模拟固定提交、目录及二进制资源，不访问网络。 */
function mockGitHub() {
  const state = { commit: 'a'.repeat(40), body: skill, mode: '100644' }
  const folder = 'e'.repeat(40)
  const fetch = vi.fn(async (url: string) => {
    const sha = state.commit
    const api = 'https://api.github.com/repos/org/repo/'
    const raw = 'https://raw.githubusercontent.com/org/repo/' + sha + '/skill/'
    if (url === api + 'commits/main') return new Response(sha)
    if (url === api + 'git/trees/' + sha) return Response.json({
      truncated: false, tree: [{ path: 'skill', mode: '040000', sha: folder }],
    })
    if (url === api + 'git/trees/' + folder + '?recursive=1') return Response.json({
      truncated: false, tree: [
        { path: 'SKILL.md', mode: '100644', sha, size: Buffer.byteLength(state.body) },
        { path: 'art.bin', mode: state.mode, sha, size: 2 },
      ],
    })
    if (url === raw + 'SKILL.md') return new Response(state.body)
    if (url === raw + 'art.bin') return new Response(Uint8Array.from([0, 255]))
    throw new Error('意外网络请求')
  })
  vi.stubGlobal('fetch', fetch)
  return state
}

it('GitHub 固定提交及完整资源，恢复落盘后中断，确认后更新，回收旧版并保留改动副本', async () => {
  const remote = mockGitHub()
  const first = await inspectSkill('https://github.com/org/repo/tree/main/skill')
  expect(first.source).toMatchObject({ commit: remote.commit, path: 'skill' })
  remote.commit = 'b'.repeat(40)
  await expect(addSkill(github, first)).rejects.toThrow('预览已变化')
  const current = await inspectSkill(github)
  await storePackage(current.digest, new Map([['SKILL.md', Buffer.from(skill)], ['art.bin', Buffer.from([0, 255])]]))
  await addSkill(github, current)
  const old = await readSkill('java-tx', current.digest)
  expect(readFileSync(join(old.root, 'art.bin'))).toEqual(Buffer.from([0, 255]))
  await expect(inspectSkill(old.root)).rejects.toThrow('托管副本')
  remote.body += '新版本'
  remote.commit = 'c'.repeat(40)
  const next = await inspectUpdate('java-tx')
  await updateSkill('java-tx', next)
  expect(existsSync(old.root)).toBe(false)
  const latest = await readSkill('java-tx', next.digest)
  writeFileSync(join(latest.root, 'art.bin'), '用户改动')
  await changeSkill('java-tx', 2, { action: 'remove' })
  expect(readFileSync(join(latest.root, 'art.bin'), 'utf8')).toBe('用户改动')
})

it('越界路径、链接、限流和网络错误不损坏已安装版本', async () => {
  const remote = mockGitHub()
  const initial = await inspectSkill(github)
  await addSkill(github, initial)
  await expect(inspectSkill('github:org/repo/../other')).rejects.toThrow('路径')
  remote.mode = '120000'
  await expect(inspectUpdate('java-tx')).rejects.toThrow('链接')
  vi.stubGlobal('fetch', async () => new Response('IP should stay private', { status: 429 }))
  await expect(inspectUpdate('java-tx')).rejects.toThrow('限额')
  vi.stubGlobal('fetch', async () => { throw new Error('离线') })
  await expect(updateSkill('java-tx', initial)).rejects.toThrow('离线')
  expect((await readSkill('java-tx', initial.digest)).content).toEqual(skill)
  await changeSkill('java-tx', 1, { action: 'remove' })
  expect(readdirSync(join(home, '.config/torch/skills'))).toEqual([])
})

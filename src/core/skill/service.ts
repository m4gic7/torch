import { digest } from '../../shared/digest.js'
import { changeSkillRegistry, readSkillRegistry } from '../../storage/skill-registry.js'
import { loadFiles, localEntries, localSource, releasePackage, storePackage } from '../../storage/skill-files.js'
import { describeFiles } from './content.js'
import { fetchGitHub, parseGitHub } from './github.js'
import {
  parseBinding, registrySchema, type Skill, type SkillAnalysis, type SkillBinding, type SkillPhase, type SkillSource,
} from './model.js'

/** 工作台只接受个人目录内已发现的标识和受限的 GitHub 地址。自定义路径只允许 CLI 传入。 */
export function isPublicSkillInput(input: string) {
  return /^user:[a-f0-9]{64}$/.test(input) || input.startsWith('github:') || input.startsWith('https://github.com/')
}

/** 返回个人库的最少信息，不登记或复制文件。 */
export async function discoverSkills() {
  return (await localEntries()).map(({ source, ...row }) => row)
}

function findSkill(skills: Skill[], name: string) {
  const skill = skills.find(s => s.name === name)
  if (!skill) throw new Error('未登记技能：' + name)
  return skill
}

function sameOrigin(a: SkillSource, b: SkillSource) {
  if (a.kind === 'local') return b.kind === 'local' && a.realPath === b.realPath
  return b.kind === 'github' && a.owner.toLowerCase() === b.owner.toLowerCase()
    && a.repo.toLowerCase() === b.repo.toLowerCase() && a.path === b.path
}

/** 每次确认重新取得内容，预览串绑定来源身份、配置修订、操作及完整包摘要。 */
async function preview(input: string, update: boolean) {
  const registry = await readSkillRegistry()
  const locals = await localEntries()
  const old = update ? findSkill(registry.skills, input) : null
  async function resolveInput() {
    if (old) return old.source
    if (input.startsWith('user:')) {
      const entry = locals.find(row => row.id === input)
      if (!entry) throw new Error('本机技能已失联或入口已变化')
      return entry.source
    }
    if (isPublicSkillInput(input)) return parseGitHub(input)
    return localSource(input)
  }
  const origin = await resolveInput()
  const { source, files } = origin.kind === 'github' ? await fetchGitHub(origin)
    : { source: origin, files: (await loadFiles(origin)).files }
  const meta = describeFiles(files)
  const previous = old ?? registry.skills.find(s => sameOrigin(s.source, source)) ?? null
  const conflicts: string[] = []
  if (previous && previous.name !== meta.name) conflicts.push('技能名称已变化，请先核对原有登记')
  if (!update && previous && previous.digest !== meta.digest) conflicts.push('来源已登记，内容变化请使用更新')
  const sameName = (s: { name: string; source: SkillSource }) =>
    s.name.toLowerCase() === meta.name.toLowerCase() && !sameOrigin(s.source, source)
  if (registry.skills.some(sameName)) conflicts.push('全局注册表已有其他同名来源')
  if (locals.some(sameName)) conflicts.push('本机已有同名技能，请检查或复用原件')
  const revision = registry.revision
  const token = digest(JSON.stringify([revision, update, source, meta.digest, conflicts]))
  return { files, result: { ...meta, source, previous, conflicts, token, revision } }
}

/** 只读分析来源，第三方正文仅作为用户决定前的审阅材料。 */
export async function inspectSkill(input: string) {
  return (await preview(input, false)).result
}

/** previous 和当前元数据用于比较版本、描述和包摘要。 */
export async function inspectUpdate(name: string) {
  return (await preview(name, true)).result
}

type Choice = { token: string; binding?: SkillBinding; analysis?: SkillAnalysis }

async function confirm(input: string, update: boolean, choice: Choice) {
  const { files, result } = await preview(input, update)
  const { revision, conflicts, source, previous, digest, name, description } = result
  if (choice.token !== result.token) throw new Error('技能预览已变化，请重新检查并确认')
  if (conflicts.length) throw new Error(conflicts.join('，'))
  const installed: Skill = {
    name, description, source, digest, enabled: previous?.enabled ?? true,
    binding: previous?.binding ?? choice.binding ?? parseBinding(),
  }
  if (previous?.digest === digest && previous.analysis) installed.analysis = previous.analysis
  if (!update && choice.analysis) installed.analysis = choice.analysis
  return changeSkillRegistry(revision, async skills => {
    if (previous && !update) return
    if (previous) skills[skills.findIndex(s => s.name === previous.name)] = installed
    else skills.push(installed)
    // 落盘前完整校验，避免同目标替换冲突留下未确认的托管副本。
    if (source.kind === 'github') {
      registrySchema.parse({ format: 1, revision, skills })
      await storePackage(digest, files)
    }
  }, async next => {
    if (previous && next.skills.every(s => s.digest !== previous.digest)) await releasePackage(previous)
  })
}

/** 仅引入用户刚确认的内容。同源重复引入保持已有选择。 */
export function addSkill(input: string, choice: Choice) {
  return confirm(input, false, choice)
}

/** 保留原模式及启停状态。仅内容未变化时保留已有分析。 */
export function updateSkill(name: string, choice: { token: string }) {
  return confirm(name, true, choice)
}

type Change = { action: 'enable' | 'disable' | 'remove' }
  | { action: 'configure'; binding: SkillBinding }
  | { action: 'analysis'; analysis: SkillAnalysis }

/** 配置、分析、启停和移除均校验注册表修订。停用和移除不依赖原件仍然可用。 */
export function changeSkill(name: string, revision: number, change: Change) {
  let removed: Skill | undefined
  return changeSkillRegistry(revision, async skills => {
    const entry = findSkill(skills, name)
    switch (change.action) {
      case 'enable': await checked(entry); entry.enabled = true; break
      case 'disable': entry.enabled = false; break
      case 'configure': entry.binding = change.binding; break
      case 'analysis': await checked(entry); entry.analysis = change.analysis; break
      case 'remove':
        removed = entry
        skills.splice(skills.indexOf(entry), 1)
        break
      default: throw new Error('未知技能操作')
    }
  }, async next => {
    if (removed && next.skills.every(s => s.digest !== removed!.digest)) await releasePackage(removed)
  })
}

async function checked(skill: Skill) {
  const { root, files } = await loadFiles(skill.source, skill.digest)
  const meta = describeFiles(files)
  if (meta.digest !== skill.digest || meta.name !== skill.name) throw new Error('技能内容已变化，请重新预览并确认更新')
  return { ...meta, root }
}

async function problemOf(skill: Skill) {
  try { await checked(skill) }
  catch (error) { return error instanceof Error ? error.message : '技能不可用' }
}

/** 管理视图保留有问题的条目以便更新或移除。 */
export async function listSkills() {
  const registry = await readSkillRegistry()
  const skills: (Skill & { problem?: string })[] = []
  for (const skill of registry.skills) {
    const problem = await problemOf(skill)
    skills.push(problem ? { ...skill, problem } : skill)
  }
  return { revision: registry.revision, skills }
}

/** 只按启用状态、阶段和完整性列出候选，是否适合当前改动由活跃会话判断。 */
export async function skillCandidates(phase?: SkillPhase) {
  const registry = await readSkillRegistry()
  const skipped: { name: string; reason: string }[] = []
  const skills: Skill[] = []
  for (const skill of registry.skills) {
    if (!skill.enabled || (skill.binding.mode !== 'standalone' && skill.binding.phase !== phase)) continue
    const reason = await problemOf(skill)
    if (reason) skipped.push({ name: skill.name, reason })
    else skills.push(skill)
  }
  return { revision: registry.revision, skills, skipped }
}

/** 按委派时的内容摘要重新核验，拒绝失效、停用及过期交接。 */
export async function readSkill(name: string, expectDigest: string) {
  const skill = findSkill((await readSkillRegistry()).skills, name)
  if (!skill.enabled || skill.digest !== expectDigest) throw new Error('技能已禁用或摘要不匹配，请重新选择')
  return checked(skill)
}

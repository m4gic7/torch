import { isAbsolute, resolve } from 'node:path'
import { z } from 'zod'

export const phaseSchema = z.enum(['brainstorm', 'plan', 'research', 'architect', 'implement', 'check', 'finish'])
export const modeSchema = z.enum(['standalone', 'enhance', 'replace'])
export const digestSchema = z.string().regex(/^[a-f0-9]{64}$/, '技能摘要无效')
export const skillNameSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/, '技能名称无效')
  .refine(name => !/^torch-/i.test(name), 'torch- 为核心技能保留前缀')

/** 独立技能不绑定阶段，增强和替换仅针对一个明确的专业目标。 */
export const bindingSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('standalone') }),
  z.strictObject({
    mode: z.enum(['enhance', 'replace']),
    phase: phaseSchema,
    target: z.string().trim().min(1).max(128).regex(/^[^\u0000-\u001f]+$/),
  }),
])

/** 只在用户未选模式时默认独立，不能把无效的增强或替换配置降级。 */
export function parseBinding(input: { mode?: string | undefined; phase?: string | undefined; target?: string | undefined } = {}): SkillBinding {
  const choice = bindingSchema.safeParse({
    mode: input.mode ?? 'standalone',
    ...(input.phase === undefined ? {} : { phase: input.phase }),
    ...(input.target === undefined ? {} : { target: input.target }),
  })
  if (!choice.success) throw new Error('技能模式无效。独立模式不指定阶段与目标，增强或替换须同时指定阶段与专业目标')
  return choice.data
}

const absolutePath = z.string().refine(value => !value.includes('\0') && isAbsolute(value) && resolve(value) === value)
const githubPart = z.string().regex(/^[A-Za-z0-9_.-]+$/).refine(part => part !== '.' && part !== '..')
const subdirectory = z.string().refine(path => path === '' || path.split('/').every(
  part => part && part !== '.' && part !== '..' && !/[\\:\u0000-\u001f]/.test(part),
))

/** 本地保留入口与解析后的目录以识别链接改向，远端固定到提交。 */
export const sourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('local'), path: absolutePath, realPath: absolutePath }),
  z.strictObject({
    kind: z.literal('github'), owner: githubPart, repo: githubPart, path: subdirectory,
    ref: z.string().min(1).max(255).optional(), commit: z.string().regex(/^[a-f0-9]{40}$/),
  }),
])

const note = z.string().trim().min(1).max(4096)
/** 推荐与实际生效的模式分别存放。 */
export const analysisSchema = z.strictObject({
  digest: digestSchema, recommendation: modeSchema, reason: note, overlap: note, risk: note,
})

export const skillSchema = z.strictObject({
  name: skillNameSchema, description: note, source: sourceSchema, digest: digestSchema,
  enabled: z.boolean(), binding: bindingSchema, analysis: analysisSchema.optional(),
}).refine(s => !s.analysis || s.analysis.digest === s.digest, '技能分析已过期')

/** 禁用的替换方案可并存，启用和切换时均按全表校验。 */
export const registrySchema = z.strictObject({
  format: z.literal(1), revision: z.number().int().nonnegative(), skills: z.array(skillSchema),
}).superRefine(({ skills }, ctx) => {
  const names = new Set<string>()
  const sources = new Set<string>()
  const replacements = new Set<string>()
  for (const { name, source, enabled, binding } of skills) {
    const id = name.toLowerCase()
    const key = source.kind === 'local' ? source.realPath : `github:${source.owner.toLowerCase()}/${source.repo.toLowerCase()}/${source.path}`
    if (names.has(id)) ctx.addIssue({ code: 'custom', message: `技能名称重复：${name}` })
    if (sources.has(key)) ctx.addIssue({ code: 'custom', message: `技能来源重复：${name}` })
    names.add(id)
    sources.add(key)
    if (!enabled || binding.mode !== 'replace') continue
    const target = binding.phase + ':' + binding.target.normalize('NFKC').toLowerCase()
    if (replacements.has(target)) ctx.addIssue({ code: 'custom', message: `已有启用的替换技能：${target}` })
    replacements.add(target)
  }
})

export type SkillPhase = z.infer<typeof phaseSchema>
export type SkillMode = z.infer<typeof modeSchema>
export type SkillBinding = z.infer<typeof bindingSchema>
export type SkillSource = z.infer<typeof sourceSchema>
export type SkillAnalysis = z.infer<typeof analysisSchema>
export type Skill = z.infer<typeof skillSchema>
export type SkillRegistry = z.infer<typeof registrySchema>

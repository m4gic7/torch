import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { parseBinding, registrySchema, skillSchema } from '../../src/core/skill/model.js'

const digest = 'a'.repeat(64)
const skill = (name: string) => ({
  name, digest, description: '检查事务', enabled: true,
  source: { kind: 'local', path: resolve(name), realPath: resolve(name) },
  binding: parseBinding({ mode: 'replace', phase: 'check', target: 'java-review' }),
})

it('独立为默认模式，增强和替换要求有效阶段与目标', () => {
  expect(parseBinding()).toEqual({ mode: 'standalone' })
  expect(() => parseBinding({ phase: 'check' })).toThrow()
  for (const mode of ['enhance', 'replace']) {
    expect(() => parseBinding({ mode, phase: 'check' })).toThrow()
    expect(() => parseBinding({ mode, target: 'java-review' })).toThrow()
    expect(() => parseBinding({ mode, phase: 'approval', target: 'java-review' })).toThrow()
    expect(() => parseBinding({ mode, phase: 'check', target: ' ' })).toThrow()
    expect(parseBinding({ mode, phase: 'check', target: 'java-review' }).mode).toBe(mode)
  }
})

it('AI 推荐与当前模式相互独立，拒绝过期意见、保留名和额外权限字段', () => {
  const analysis = { digest, recommendation: 'replace', reason: '按专项审查', overlap: '通用检查', risk: '重复' }
  const input = { ...skill('java'), binding: parseBinding(), analysis }
  expect(skillSchema.parse(input).binding.mode).toBe('standalone')
  for (const change of [{ digest: 'b'.repeat(64) }, { name: 'torch-check' }, { approve: true }]) {
    expect(skillSchema.safeParse({ ...input, ...change }).success).toBe(false)
  }
})

it('同一阶段同一专业目标只允许一个启用的替换者，来源与名称均唯一', () => {
  const a = skill('java')
  const b = skill('transactions')
  const validate = (change: object) => registrySchema.safeParse({ format: 1, revision: 1, skills: [a, { ...b, ...change }] }).success
  expect(validate({ enabled: false })).toBe(true)
  expect(validate({ binding: { ...b.binding, mode: 'enhance' } })).toBe(true)
  expect(validate({ binding: { ...b.binding, phase: 'implement' } })).toBe(true)
  expect(validate({ binding: { ...b.binding, target: ' JAVA-REVIEW ' } })).toBe(false)
  expect(validate({ enabled: false, name: 'JAVA' })).toBe(false)
  expect(validate({ enabled: false, source: { ...b.source, realPath: a.source.realPath } })).toBe(false)
})

import { createHash } from 'node:crypto'
import { parse } from 'yaml'
import { z } from 'zod'
import { skillNameSchema } from './model.js'

export const maxFileSize = 2 * 1024 * 1024
export const maxPackageSize = 8 * 1024 * 1024
export const maxEntries = 256
export type SkillFiles = Map<string, Buffer>

/** 本地文件、远端清单和落盘路径共用相同的相对路径约束。 */
export function validatePath(path: string) {
  const parts = path.split('/')
  if (parts.length > 20 || parts.some(p => !p || p === '.' || p === '..' || p.toLowerCase() === '.git'
    || /[\\:\x00-\x1f]/.test(p) || /[. ]$/.test(p))) throw new Error('技能资源路径无效')
}

const metadata = z.object({ name: skillNameSchema, description: z.string().trim().min(1).max(4096) })

/** 只解析 YAML 文档头，不运行指令。限制头部大小和别名，保留完整正文供用户及 Codex 审阅。 */
export function parseSkill(bytes: Buffer) {
  const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const header = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content)?.[1]
  if (!header || header.length > 65536) throw new Error('SKILL.md 缺少有效 YAML 文档头或文档头过大')
  let value: unknown
  try {
    value = parse(header, { maxAliasCount: 0, logLevel: 'error' })
  } catch {
    throw new Error('SKILL.md 的 YAML 文档头无效')
  }
  const parsed = metadata.safeParse(value)
  if (!parsed.success) throw new Error('SKILL.md 名称或描述无效，torch- 为核心技能保留前缀')
  return { ...parsed.data, content }
}

/** 固定路径顺序，将每个文件的名字和二进制内容都纳入确认范围。 */
export function describeFiles(files: SkillFiles) {
  const main = files.get('SKILL.md')
  if (!main) throw new Error('所选目录缺少 SKILL.md')
  const names = [...files.keys()].sort()
  const canonical = new Set(names.map(n => n.normalize('NFC').toLowerCase()))
  if (canonical.size !== names.length) throw new Error('技能文件路径存在大小写或规范化冲突')
  const hashes = names.map(n => [n, createHash('sha256').update(files.get(n)!).digest('hex')])
  const digest = createHash('sha256').update(JSON.stringify(hashes)).digest('hex')
  return { ...parseSkill(main), digest, files: names }
}

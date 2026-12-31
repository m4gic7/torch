import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import pkg from '../../package.json' with { type: 'json' }
import { checkDirectories, inspect } from '../shared/fs.js'

export const manifestName = '.torch/install.json'
export const runtime = '.torch/scripts/torch.mjs'
export const begin = '<!-- torch:start -->'
export const end = '<!-- torch:end -->'

const schema = z.strictObject({
  format: z.literal(1),
  version: z.string().trim().min(1),
  files: z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/))
    .refine(files => !!files[runtime] && !!files['AGENTS.md']),
})

/** 清单只提供旧内容的摘要，永不作为写入路径来源。 */
export async function readManifest(root: string) {
  const path = join(root, manifestName)
  const info = await inspect(path)
  if (!info) return null
  if (!info.isFile()) throw new Error(`${manifestName} 不是普通文件`)
  const text = await readFile(path, 'utf8')
  try {
    return schema.parse(JSON.parse(text))
  } catch {
    throw new Error(`${manifestName} 已损坏或格式不兼容`)
  }
}

/** 查询不执行目标项目脚本，不尝试推断旧安装的版本。 */
export async function projectVersion(target: string) {
  if (!target.trim()) throw new Error('目标目录不能为空')
  const root = resolve(target)
  await checkDirectories(root, new Set(['.', '.torch']))
  const manifest = await readManifest(root)
  return { project: root, cliVersion: pkg.version, installedVersion: manifest?.version ?? null }
}

/** 返回唯一且有序的入口区块，拒绝部分缺失或重复的标记。 */
export function entryBlock(text: string) {
  const start = text.indexOf(begin)
  const finish = text.indexOf(end)
  if (start < 0 || finish < start || start !== text.lastIndexOf(begin) || finish !== text.lastIndexOf(end)) {
    throw new Error('AGENTS.md 托管标记缺失、重复或顺序异常')
  }
  return text.slice(start, finish + end.length)
}

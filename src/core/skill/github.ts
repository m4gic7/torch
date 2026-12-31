import { z } from 'zod'
import { maxEntries, maxFileSize, maxPackageSize, validatePath, type SkillFiles } from './content.js'
import { sourceSchema, type SkillSource } from './model.js'

type Remote = Extract<SkillSource, { kind: 'github' }>
const sha = z.string().regex(/^[a-f0-9]{40}$/)
const treeSchema = z.object({
  truncated: z.literal(false),
  tree: z.array(z.object({ path: z.string(), mode: z.string(), sha, size: z.number().int().nonnegative().optional() })),
})

/** 接受 github:owner/repo/目录#ref 和 github.com 的仓库或 tree 链接。 */
export function parseGitHub(input: string): Omit<Remote, 'commit'> {
  let spec = input
  if (input.startsWith('https://github.com/')) {
    const url = /^https:\/\/github\.com\/([^/?#]+\/[^/?#]+)(?:\/tree\/([^/?#]+)(?:\/([^?#]*))?)?\/?$/.exec(input)
    if (!url) throw new Error('无效的 GitHub 技能地址')
    spec = 'github:' + url[1] + (url[3] ? '/' + decodeURIComponent(url[3]) : '') + (url[2] ? '#' + decodeURIComponent(url[2]) : '')
  }
  const match = /^github:([^/#?]+)\/([^/#?]+)(?:\/([^#?]*))?(?:#([^#?]+))?$/.exec(spec)
  if (!match) throw new Error('请使用 github:owner/repo/目录#ref')
  const [, owner, repo, subdir, ref] = match
  const path = (subdir ?? '').replace(/\/$/, '')
  if (path) validatePath(path)
  if (ref) validatePath(ref)
  const valid = sourceSchema.safeParse({ kind: 'github', owner, repo, path, ...(ref && { ref }), commit: '0'.repeat(40) })
  if (!valid.success || valid.data.kind !== 'github') throw new Error('非法的 GitHub 来源')
  const { commit, ...origin } = valid.data
  return origin
}

async function download(url: string, signal: AbortSignal, limit: number, accept?: string) {
  const response = await fetch(url, { signal, redirect: 'error', headers: accept ? { accept } : {} })
  if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
    throw new Error('GitHub 请求已达限额，请稍后重试')
  }
  if (!response.ok || !response.body) throw new Error('GitHub 读取失败，HTTP ' + response.status)
  const chunks: Uint8Array[] = []
  let total = 0
  for await (const chunk of response.body) {
    total += chunk.length
    if (total > limit) throw new Error('GitHub 返回内容超限')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

/** 在固定提交逐层验证路径及 Git 模式，再读取限定目录。链接、子模块和不完整树一律拒绝。 */
export async function fetchGitHub(origin: Omit<Remote, 'commit'>) {
  const { owner, repo, ref, path } = origin
  if (path) validatePath(path)
  if (ref) validatePath(ref)
  const signal = AbortSignal.timeout(30_000)
  const api = 'https://api.github.com/repos/' + owner + '/' + repo
  const commit = sha.parse((await download(api + '/commits/' + encodeURIComponent(ref ?? 'HEAD'),
    signal, 128, 'application/vnd.github.sha')).toString().trim())
  async function tree(id: string, recursive = false) {
    const url = api + '/git/trees/' + id + (recursive ? '?recursive=1' : '')
    return treeSchema.parse(JSON.parse((await download(url, signal, maxFileSize)).toString())).tree
  }
  let root = commit
  for (const part of path ? path.split('/') : []) {
    const child = (await tree(root)).find(item => item.path === part)
    if (child?.mode !== '040000') throw new Error('GitHub 目录不存在或不是普通目录')
    root = child.sha
  }
  const entries = await tree(root, true)
  if (entries.length > maxEntries) throw new Error('技能资源数量超限')
  let total = 0
  for (const item of entries) {
    validatePath(item.path)
    if (item.mode === '040000') continue
    if (!['100644', '100755'].includes(item.mode) || item.size === undefined) throw new Error('GitHub 技能包含链接或特殊文件')
    total += item.size
    if (item.size > maxFileSize || total > maxPackageSize) throw new Error('技能资源大小超限')
  }
  const files: SkillFiles = new Map()
  for (const item of entries) {
    if (item.mode === '040000') continue
    const file = [owner, repo, commit, ...(path ? [path] : []), item.path].join('/').split('/').map(encodeURIComponent).join('/')
    const bytes = await download('https://raw.githubusercontent.com/' + file, signal, item.size!)
    if (bytes.length !== item.size || files.has(item.path)) throw new Error('GitHub 技能文件不完整或重复')
    files.set(item.path, bytes)
  }
  return { files, source: { ...origin, commit } }
}

import { constants } from 'node:fs'
import { lstat, mkdir, mkdtemp, open, opendir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { digest } from '../shared/digest.js'
import { checkDirectories, inspect } from '../shared/fs.js'
import { describeFiles, maxEntries, maxFileSize, maxPackageSize, parseSkill, validatePath, type SkillFiles } from '../core/skill/content.js'
import { digestSchema, type Skill, type SkillSource } from '../core/skill/model.js'
import { skillConfigDir } from './skill-registry.js'

async function readRegular(path: string, remaining = maxFileSize) {
  const info = await lstat(path)
  if (!info.isFile() || info.size > Math.min(maxFileSize, remaining)) throw new Error('技能包含链接、特殊文件或大小超限')
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const actual = await file.stat()
    if (info.ino !== actual.ino || info.dev !== actual.dev || info.size !== actual.size) throw new Error('技能文件发生变化')
    const bytes = Buffer.alloc(info.size + 1)
    const { bytesRead } = await file.read(bytes)
    if (bytesRead !== info.size) throw new Error('技能文件读取不完整或发生变化')
    return bytes.subarray(0, bytesRead)
  } finally {
    await file.close()
  }
}

/** 仅允许用户指定的入口目录为链接。内部文件和子目录一律不跟随链接。 */
export async function localSource(input: string) {
  if (!input.trim()) throw new Error('技能目录不能为空')
  const path = resolve(input)
  const realPath = await realpath(path)
  if (!(await lstat(realPath)).isDirectory()) throw new Error('请选择包含 SKILL.md 的目录')
  return { kind: 'local' as const, path, realPath }
}

/** 只列出用户个人技能目录下一级可解析的条目，单个损坏项不影响其他技能。 */
export async function localEntries() {
  const entries = []
  for (const origin of ['agents', 'codex'] as const) {
    const base = join(homedir(), '.' + origin, 'skills')
    if (!await inspect(base)) continue
    for await (const item of await opendir(base)) {
      if (item.name.startsWith('.') || (!item.isDirectory() && !item.isSymbolicLink())) continue
      try {
        const source = await localSource(join(base, item.name))
        const { name, description } = parseSkill(await readRegular(join(source.realPath, 'SKILL.md')))
        entries.push({ id: 'user:' + digest(JSON.stringify(source)), origin, name, description, source })
      } catch { /* 失联、非技能和无效条目不作为可选的本机来源。 */ }
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

async function managedPath(hash: string) {
  const config = await skillConfigDir()
  await checkDirectories(config, new Set(['skills']))
  return join(await realpath(homedir()), '.config', 'torch', 'skills', digestSchema.parse(hash))
}

/** 每次读取复查已登记入口及包内全部文件，防止未确认的内容变化进入执行阶段。 */
export async function loadFiles(source: SkillSource, hash = '') {
  const root = source.kind === 'local' ? source.realPath : await managedPath(hash)
  if (source.kind === 'local') {
    if (await realpath(source.path) !== root) throw new Error('本机技能链接已改向，请重新引入')
    const managed = join(await realpath(homedir()), '.config', 'torch', 'skills')
    if (root === managed || root.startsWith(managed + sep)) throw new Error('不能将托管副本作为本机来源')
  }
  return { root, files: await readDirectory(root, source.kind === 'local') }
}

async function readDirectory(root: string, local: boolean) {
  const files: SkillFiles = new Map()
  let total = 0, count = 0
  async function walk(dir: string, prefix = '') {
    if (!(await lstat(dir)).isDirectory() || await realpath(dir) !== dir) throw new Error('技能目录不是普通目录或包含链接')
    for await (const entry of await opendir(dir)) {
      if (local && entry.name === '.git') continue
      if (++count > maxEntries) throw new Error('技能资源数量超限')
      const name = prefix + entry.name
      validatePath(name)
      const path = join(dir, entry.name)
      if (entry.isDirectory()) await walk(path, name + '/')
      else {
        const data = await readRegular(path, maxPackageSize - total)
        total += data.length
        files.set(name, data)
      }
    }
  }
  await walk(root)
  return files
}

/** 仅在用户确认且持有注册表锁时写入。先完整写临时目录，再切换到摘要目录。 */
export async function storePackage(hash: string, files: SkillFiles) {
  const target = await managedPath(hash)
  if (await inspect(target)) {
    // 上次可能在包落盘后、注册表提交前中断。仅允许复用完整且未经修改的副本。
    if (describeFiles(await readDirectory(target, false)).digest === hash) return
    throw new Error('托管副本内容不符，请检查本机目录后再试')
  }
  const parent = dirname(target)
  await mkdir(parent, { recursive: true, mode: 0o700 })
  const staging = await mkdtemp(join(parent, '.pending-'))
  try {
    for (const [name, bytes] of files) {
      validatePath(name)
      const file = join(staging, name)
      await mkdir(dirname(file), { recursive: true, mode: 0o700 })
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
    }
    await rename(staging, target)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

/** 仅回收仍与已确认摘要一致的托管包。用户原件、改动内容和无法核验的目录均保留。 */
export async function releasePackage(skill: Skill) {
  if (skill.source.kind !== 'github') return
  try {
    const { root, files } = await loadFiles(skill.source, skill.digest)
    if (describeFiles(files).digest === skill.digest) await rm(root, { recursive: true })
  } catch { /* 已经失联或内容不可验证时，保留目录，不撤销已经完成的注册表变更。 */ }
}

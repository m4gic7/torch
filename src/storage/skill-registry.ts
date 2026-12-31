import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, rmdir, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { registrySchema, type Skill, type SkillRegistry } from '../core/skill/model.js'
import { checkDirectories, inspect } from '../shared/fs.js'

/** 所有项目共用用户目录，仅在写入时创建。 */
export async function skillConfigDir(create = false): Promise<string> {
  const home = homedir()
  if (!isAbsolute(home)) throw new Error('无法确定用户主目录')
  const dir = join(home, '.config', 'torch')
  await checkDirectories(home, new Set(['.', '.config', '.config/torch']))
  if (create) await mkdir(dir, { recursive: true, mode: 0o700 })
  return dir
}

async function read(file: string): Promise<SkillRegistry> {
  const info = await inspect(file)
  if (!info) return { format: 1, revision: 0, skills: [] }
  if (!info.isFile()) throw new Error('技能注册表不是普通文件')
  const data = await readFile(file)
  try {
    return registrySchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)))
  } catch {
    throw new Error(`技能注册表已损坏或格式不兼容：${file}`)
  }
}

/** 无注册表时只返回空快照，不创建配置。 */
export async function readSkillRegistry(): Promise<SkillRegistry> {
  return read(join(await skillConfigDir(), 'skills.json'))
}

async function acquire(lock: string) {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      await mkdir(lock, { mode: 0o700 })
      return
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      await delay(20)
    }
  }
  throw new Error('技能注册表忙，请稍后重试')
}

async function save(file: string, registry: SkillRegistry) {
  const temp = file + '.' + randomUUID() + '.tmp'
  const handle = await open(temp, 'wx', 0o600)
  try {
    try {
      await handle.writeFile(JSON.stringify(registry, null, 2) + '\n')
    } finally {
      await handle.close()
    }
    await rename(temp, file)
  } catch (error) {
    await unlink(temp)
    throw error
  }
}

/** 锁内复核版本、修改副本、校验后原子替换。可选的回收操作在释放锁前执行。 */
export async function changeSkillRegistry(
  expectedRevision: number,
  mutate: (skills: Skill[]) => void | Promise<void>,
  afterCommit?: (next: SkillRegistry) => Promise<void>,
): Promise<SkillRegistry> {
  const file = join(await skillConfigDir(true), 'skills.json')
  const lock = file + '.lock'
  await acquire(lock)
  try {
    const current = await read(file)
    if (current.revision !== expectedRevision) throw new Error('技能注册表版本已变化，请刷新后重试')
    const skills = structuredClone(current.skills)
    await mutate(skills)
    const result = registrySchema.safeParse({ ...current, revision: current.revision + 1, skills })
    if (!result.success) throw new Error('技能配置无效：' + result.error.issues[0]!.message)
    const next = result.data
    if (JSON.stringify(current.skills) === JSON.stringify(next.skills)) return current
    await save(file, next)
    await afterCommit?.(next)
    return next
  } finally {
    await rmdir(lock)
  }
}

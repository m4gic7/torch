import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, realpath, rename, rmdir, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { checkDirectories, inspect } from '../update.js'

const registry = z.strictObject({
  format: z.literal(1),
  projects: z.array(z.string().refine(path => !path.includes('\0') && isAbsolute(path) && resolve(path) === path))
    .refine(paths => new Set(paths).size === paths.length),
})

/** 调用方先校验根目录的真实路径。新克隆的源码仓库可能还没有 tasks 目录。 */
export async function isProject(root: string): Promise<boolean> {
  const workspace = join(root, '.devrelay')
  await checkDirectories(workspace, new Set(['.', 'tasks']))
  if (await inspect(join(workspace, 'tasks'))) return true
  return (await inspect(join(workspace, 'workflow.md')))?.isFile() ?? false
}

// 登记表和项目工作区分开，避免在用户主目录生成 .devrelay。
async function registryPath(create: boolean) {
  const home = homedir()
  if (!isAbsolute(home)) throw new Error('无法确定用户主目录')
  const dir = join(home, '.config', 'devrelay')
  await checkDirectories(home, new Set(['.', '.config', '.config/devrelay']))
  if (create) await mkdir(dir, { recursive: true, mode: 0o700 })
  return join(dir, 'projects.json')
}

async function readProjects(file: string): Promise<string[]> {
  const info = await inspect(file)
  if (!info) return []
  if (!info.isFile()) throw new Error(`项目登记表不是普通文件：${file}`)
  const data = await readFile(file)
  try {
    return registry.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data))).projects
  } catch {
    throw new Error(`项目登记表已损坏或格式不兼容：${file}`)
  }
}

/** 只读取登记表，保留失联路径，不创建目录或尝试修复。 */
export async function listProjects(): Promise<string[]> {
  return readProjects(await registryPath(false))
}

// 登记和移除共用排他锁。只释放本次取得的锁，超时后保留已有锁。
async function acquireLock(lock: string) {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      await mkdir(lock, { mode: 0o700 })
      return
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      await delay(20)
    }
  }
  throw new Error(`项目登记表忙，请稍后重试：${lock}`)
}

async function saveProjects(file: string, projects: string[]) {
  const temp = file + '.' + randomUUID() + '.tmp'
  const handle = await open(temp, 'wx', 0o600)
  try {
    try {
      await handle.writeFile(JSON.stringify({ format: 1, projects }, null, 2) + '\n')
    } finally {
      await handle.close()
    }
    await rename(temp, file)
  } catch (error) {
    await unlink(temp)
    throw error
  }
}

async function changeProject(target: string, add: boolean) {
  if (!target.trim()) throw new Error('项目目录不能为空')
  let project = resolve(target)
  if (add) {
    project = await realpath(project)
    if (!await isProject(project)) throw new Error(`未检测到 DevRelay 项目：${project}`)
  }
  const file = await registryPath(add)
  if (!add && !await inspect(file)) return { project, changed: false }
  const lock = file + '.lock'
  await acquireLock(lock)
  try {
    const projects = new Set(await readProjects(file))
    // 移除优先匹配登记时的路径，即使目录已消失或被改成指向其他项目的链接。
    if (!add && !projects.has(project) && await inspect(project)) project = await realpath(project)
    if (projects.has(project) === add) return { project, changed: false }
    if (add) projects.add(project)
    else projects.delete(project)
    await saveProjects(file, [...projects])
    return { project, changed: true }
  } finally {
    await rmdir(lock)
  }
}

/** 按真实路径登记已有项目，不改动仓库。 */
export async function addProject(path: string) {
  return changeProject(path, true)
}

/** 只移除用户级登记，支持按原路径移除失联项目。 */
export async function removeProject(path: string) {
  return changeProject(path, false)
}

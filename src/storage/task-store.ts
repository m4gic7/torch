// 文件存储：项目摘要和任务服务共用同一套路径、指针和数据读取逻辑。
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { assertDagCapacity, DAG_MAX_BYTES } from '../core/task/dag.js'
import { taskId, taskSchema, type Task } from '../core/task/schema.js'

// 构建时由 esbuild 注入；源码运行和测试直接读取仓库中的默认模板。
declare const __DEVRELAY_ASSETS__: Record<string, string>

function missing(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

/** 只有材料缺失才返回 null，权限等其他读取错误必须向上传递。 */
async function optionalText(path: string) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (missing(error)) return null
    throw error
  }
}

/** 源文件和模板都只接受文件名，不允许调用方传入目录。 */
function documentName(name: string) {
  if (!/^[\w-]+\.(md|json)$/.test(name)) throw new Error(`无效文档名：${name}`)
  return name
}

/** 先写完独占的临时文件，再原子替换，读者始终只看到完整内容。 */
async function atomicWrite(path: string, text: string) {
  const temp = `${path}.${randomUUID()}.tmp`
  const handle = await open(temp, 'wx')
  try {
    try {
      await handle.writeFile(text)
    } finally {
      await handle.close()
    }
    await rename(temp, path)
  } catch (error) {
    await unlink(temp)
    throw error
  }
}

/** 超时只报错，不以锁的年龄判断其他进程是否还在工作。 */
async function acquireLock(path: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      return await open(path, 'wx', 0o600)
    } catch (error) {
      if (missing(error)) throw new Error('当前没有活动任务')
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      await delay(20)
    }
  }
  throw new Error(`任务写入忙，请稍后重试。若进程中断，确认没有写入者后再清理锁：${path}`)
}

export type TaskStore = ReturnType<typeof fileTaskStore>

/** 为给定业务项目创建存储，查询时不主动创建目录。 */
export function fileTaskStore(root: string) {
  const base = resolve(root, '.devrelay')
  const tasksDir = join(base, 'tasks')
  const pointer = join(base, '.current-task')
  const taskDir = (id: string) => join(tasksDir, taskId.parse(id))

  /** 只解析 JSON，允许项目状态查询独立校验摘要字段。 */
  async function readTask(id: string): Promise<unknown> {
    const path = join(taskDir(id), 'task.json')
    const raw = await readFile(path)
    const task = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))
    if (task?.version === 2 && raw.byteLength > DAG_MAX_BYTES) {
      throw new Error('DAG 任务记录超过 64 KiB，请精简后重试')
    }
    return task
  }

  /** 业务操作必须读取完整任务，防止错误的目录指针导致写错任务。 */
  async function read(id: string): Promise<Task> {
    const task = taskSchema.parse(await readTask(id))
    if (task.id !== id) throw new Error(`任务 ID 与目录不一致：${id}`)
    return task
  }

  /** 优先采用项目定制的模板，缺失时回退到随 CLI 分发的默认模板。 */
  async function readTemplate(name: string): Promise<string> {
    const local = await optionalText(join(base, 'templates', documentName(name)))
    if (local !== null) return local
    if (typeof __DEVRELAY_ASSETS__ === 'undefined') {
      return readFile(new URL(`../../.devrelay/templates/${name}`, import.meta.url), 'utf8')
    }
    const content = __DEVRELAY_ASSETS__[`.devrelay/templates/${name}`]
    if (content === undefined) throw new Error(`找不到模板：${name}`)
    return content
  }

  return {
    readTask,
    read,
    readTemplate,
    /** 当前指针和所有任务共用同一把写锁，完整覆盖读取、校验、写回。 */
    async withLock<T>(work: () => Promise<T>, create = false): Promise<T> {
      if (create) await mkdir(base, { recursive: true })
      const path = join(base, '.task.lock')
      const lock = await acquireLock(path)
      try {
        return await work()
      } finally {
        try {
          // 锁被外部移走或替换时，不能删除后来者的锁。
          const owned = await lock.stat()
          const current = await lstat(path).catch(error => {
            if (!missing(error)) throw error
          })
          if (current && owned.dev === current.dev && owned.ino === current.ino) await unlink(path)
        } finally {
          await lock.close()
        }
      }
    },
    /** 上下文只允许项目内的普通文件，不跟随目录或文件符号链接。 */
    async contextFile(file: string, readSpec = false) {
      if (file.toLowerCase().startsWith(".devrelay/spec/") && !file.startsWith(".devrelay/spec/")) {
        throw new Error("规范路径必须使用精确的小写 .devrelay/spec/：" + file)
      }
      let path = resolve(root)
      for (const part of file.split('/')) {
        if (!part || part === '.' || part === '..' || /[\\:\x00-\x1F]/.test(part)) {
          throw new Error('无效上下文路径：' + file)
        }
        path = join(path, part)
        const info = await lstat(path)
        if (info.isSymbolicLink()) throw new Error('上下文不能通过符号链接读取：' + file)
      }
      if (!(await stat(path)).isFile()) throw new Error('上下文必须是文件：' + file)
      if (readSpec && file.startsWith('.devrelay/spec/')) return readFile(path, 'utf8')
    },
    async hasWorkspace() {
      try {
        if (!(await stat(base)).isDirectory()) throw new Error(`${base} 不是目录`)
        return true
      } catch (error) {
        if (missing(error)) return false
        throw error
      }
    },
    /** 只忽略无任务数据的目录，不隐藏损坏的任务记录。 */
    async list(): Promise<Task[]> {
      let entries
      try {
        entries = await readdir(tasksDir, { withFileTypes: true })
      } catch (error) {
        if (missing(error)) return []
        throw error
      }
      const result: Task[] = []
      for (const entry of entries) {
        if (!entry.isDirectory() || !taskId.safeParse(entry.name).success) continue
        try {
          result.push(await read(entry.name))
        } catch (error) {
          if (!missing(error)) throw error
        }
      }
      return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    /** 图记录写前预留后续步骤回报所需空间。 */
    async write(task: Task) {
      assertDagCapacity(task)
      const dir = taskDir(task.id)
      await mkdir(dir, { recursive: true })
      await atomicWrite(join(dir, 'task.json'), JSON.stringify(task, null, 2) + '\n')
    },
    async readDocument(id: string, name: string): Promise<string | null> {
      return optionalText(join(taskDir(id), documentName(name)))
    },
    /** 仅创建缺失的材料，不覆盖用户已填写的文档。 */
    async createDocuments(id: string) {
      const dir = taskDir(id)
      await mkdir(dir, { recursive: true })
      for (const name of ['prd.md', 'implement.md', 'context.json']) {
        const content = name === 'context.json'
          ? JSON.stringify({ common: [], implement: [], check: [] }, null, 2) + '\n'
          : await readTemplate(name)
        try {
          await writeFile(join(dir, name), content, { flag: 'wx' })
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        }
      }
    },
    /** 不存在表示空闲，空白或非法指针则必须显式报错。 */
    async readCurrentId() {
      const value = await optionalText(pointer)
      return value === null ? null : taskId.parse(value.trim())
    },
    async writeCurrentId(id: string) {
      const value = taskId.parse(id)
      await mkdir(base, { recursive: true })
      await atomicWrite(pointer, `${value}\n`)
    },
    /** 归档只清理当前指针，历史记录留在原任务目录。 */
    async clearCurrentId() {
      try {
        await unlink(pointer)
      } catch (error) {
        if (!missing(error)) throw error
      }
    },
  }
}

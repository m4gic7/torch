// 所有路径都从已核实的项目目录、合法任务 ID 和固定文件名组成。
import { constants, type Stats } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { DAG_MAX_BYTES } from '../core/task/dag.js'
import { taskId, taskSchema } from '../core/task/schema.js'
import { inspect } from '../shared/fs.js'
import type { Detail } from './types.js'

export const documents = [
  'prd.md', 'research.md', 'design.md', 'implement.md', 'execution.md', 'check.md', 'context.json', 'task.json',
]

class ReadError extends Error {}

/** 只把本模块定义的提示传给页面，不回显底层异常中的路径或原文。 */
export function readError(error: unknown) {
  return error instanceof ReadError ? error.message : '无法读取，请检查访问权限或符号链接'
}

async function fileInfo(path: string) {
  const info = await inspect(path)
  if (!info) return null
  if (!info.isFile()) throw new ReadError('仅允许普通文件，禁止符号链接')
  const name = basename(path)
  const limit = name === '.current-task' ? 4 : name === 'task.json' ? DAG_MAX_BYTES / 1024 : 1024
  if (info.size > limit * 1024) throw new ReadError(`文件超过 ${limit} KiB 读取上限`)
  return info
}

// 打开后复核文件身份和完整路径，按检查时的长度读取，防止文件增长绕过上限。
async function readText(path: string, info: Stats) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const actual = await handle.stat()
    if (!actual.isFile() || actual.dev !== info.dev || actual.ino !== info.ino || await realpath(path) !== path) {
      throw new ReadError('路径已变化或包含符号链接')
    }
    const buffer = Buffer.alloc(info.size + 1)
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length)
      if (!bytesRead) break
      length += bytesRead
    }
    if (length !== info.size) throw new ReadError('文件正在变化，请稍后刷新')
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length))
    } catch {
      throw new ReadError('文件不是有效的 UTF-8 文本')
    }
  } finally {
    await handle.close()
  }
}

/** 没有指针才是空闲，空指针或非法 ID 需要单独提示。 */
export async function currentId(base: string) {
  const path = join(base, '.current-task')
  const info = await fileInfo(path)
  if (!info) return null
  const id = taskId.safeParse((await readText(path, info)).trim())
  if (!id.success) throw new ReadError('当前任务指针无效')
  return id.data
}

/** 目录和记录缺一不可，拒绝通过链接或不一致的 ID 访问其他任务。 */
export async function taskInfo(dir: string) {
  if (!(await inspect(dir))?.isDirectory()) throw new ReadError('任务目录不存在或为符号链接')
  const info = await fileInfo(join(dir, 'task.json'))
  if (!info) throw new ReadError('缺少 task.json')
  return info
}

function parseTask(raw: string, id: string) {
  let data
  try {
    data = taskSchema.parse(JSON.parse(raw))
  } catch {
    throw new ReadError('task.json 损坏或格式不兼容')
  }
  if (data.id !== id) throw new ReadError('task.json 的任务 ID 与目录不一致')
  return data
}

/** 每次读取当前或指定的任务都重新校验完整记录。 */
export async function readTask(dir: string, info: Stats) {
  return parseTask(await readText(join(dir, 'task.json'), info), basename(dir))
}

function formatJson(text: string) {
  try {
    // 深层数组格式化后的缩进可能远超原文件大小，生成时限制空白开销。
    const depths = new WeakMap<object, number>()
    let remaining = 4 * 1024 * 1024
    return JSON.stringify(JSON.parse(text), function (_key, value) {
      const depth = depths.get(this) ?? 0
      remaining -= depth * 2 + 1
      if (remaining < 0) throw new ReadError('JSON 格式化后超过预览上限')
      if (value && typeof value === 'object') depths.set(value, depth + 1)
      return value
    }, 2)
  } catch (error) {
    if (error instanceof ReadError) throw error
    throw new ReadError('JSON 已损坏或嵌套过深')
  }
}

/** 有图时展示冻结节点，只有普通任务要从实施计划中提取步骤。 */
export async function loadDocuments(dir: string, detail: Detail, file: string | null) {
  detail.files = await Promise.all(documents.map(async name => {
    const path = join(dir, name)
    try {
      const info = await fileInfo(path)
      if (!info) {
        if (name === file) detail.preview = { name, error: '文件尚未生成' }
        return { name, exists: false }
      }
      const steps = name === 'implement.md' && !detail.dag
      if (steps || name === file) {
        const text = await readText(path, info)
        if (steps) {
          for (const [, id, title] of text.matchAll(/^##[ \t]+(T\d+)[ \t]*[：:](.*)$/gm)) {
            if (id && title?.trim()) detail.steps.push({ id, title: title.trim() })
          }
        }
        if (name === file) {
          if (name === 'task.json') parseTask(text, basename(dir))
          detail.preview = { name, content: name.endsWith('.json') ? formatJson(text) : text }
        }
      }
      return { name, exists: true }
    } catch (error) {
      const reason = readError(error)
      if (name === file) detail.preview = { name, error: reason }
      return { name, exists: true, error: reason }
    }
  }))
}

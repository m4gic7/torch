import { readdir, realpath } from 'node:fs/promises'
import type { Stats } from 'node:fs'
import { basename, join } from 'node:path'
import { dagView } from '../core/task/dag.js'
import { DagStatus, TaskStatus } from '../core/task/enums.js'
import { taskId, type Task } from '../core/task/schema.js'
import { digest } from '../shared/digest.js'
import { inspect } from '../shared/fs.js'
import { isProject, listProjects } from '../storage/project-registry.js'
import { currentId, loadDocuments, readError, readTask, taskInfo } from './files.js'
import type { DagNodeView, Detail, ProjectView, Snapshot, TaskView } from './types.js'

const stages = {
  [TaskStatus.PLANNING]: ['规划中', '补充需求和实施计划，提交用户批准', 0, 'active'],
  [TaskStatus.PENDING_APPROVAL]: ['待批准', '等待用户确认当前版本的计划', 1, 'waiting'],
  [TaskStatus.APPROVED]: ['已批准', '按照已批准的计划开始实施', 1, 'done'],
  [TaskStatus.IMPLEMENTING]: ['实施中', '完成实施和验证，记录结果后送审', 2, 'active'],
  [TaskStatus.REVIEWING]: ['验收中', '等待独立验收结论', 3, 'active'],
  [TaskStatus.FAILED]: ['待返工', '根据验收问题返工后重新送审', 3, 'error'],
  [TaskStatus.BLOCKED]: ['已阻塞', '补充证据或解决阻塞后重新送审', 3, 'error'],
  [TaskStatus.PASSED]: ['通过待收尾', '记录验收结果并完成任务', 3, 'done'],
  [TaskStatus.COMPLETED]: ['已完成', '按需归档或开始新任务', 4, 'done'],
  [TaskStatus.ARCHIVED]: ['已归档', '只读查看历史记录', 5, 'done'],
} as const

const nodeStates = {
  [DagStatus.SUCCEEDED]: ['已完成', 'done'],
  [DagStatus.RUNNING]: ['运行中', 'active'],
  [DagStatus.FAILED]: ['失败', 'error'],
  [DagStatus.PENDING]: ['等待中', 'idle'],
} as const

/** 只从本次读取的同一条记录生成任务信息和所选图，避免轮询时混用两次写入。 */
function view({ dag, ...task }: Task, detail?: Detail): TaskView {
  if (detail && dag) {
    const graph = dagView(dag)
    const ready = new Set(graph.ready)
    const nodes = graph.nodes.map((node): DagNodeView => {
      if (node.blocked) return { ...node, label: '受阻', tone: 'waiting' }
      if (ready.has(node.id)) return { ...node, label: '依赖就绪', tone: 'active' }
      const [label, tone] = nodeStates[node.status]
      return { ...node, label, tone }
    })
    const completed = nodes.filter(node => node.status === DagStatus.SUCCEEDED).length
    detail.dag = { ...graph, nodes, completed }
  }
  const [label, next, stage, tone] = stages[task.status]
  return { ...task, label, next, stage, tone }
}

function newest(a: TaskView, b: TaskView) {
  return Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id.localeCompare(b.id)
}

const recentLimit = 8
type History = {
  entries: Map<string, { stamp: string; task: TaskView }>
  recent?: { stamp: string; until: number; ids: string[] }
}

// 总览按文件修改时间筛选近期候选项，指针切换或增删任务时立即更新。详情才读完整清单。
async function history(dir: string, current: TaskView | null, selected: string | null, detail: Detail | undefined, cache: History) {
  const full = !!detail
  const info = await inspect(dir)
  if (!info) return { tasks: [], invalid: 0 }
  if (!info.isDirectory()) throw new Error()
  const stamp = [info.ino, info.mtimeMs, current?.id].join(':')
  const cached = !full && cache.recent?.stamp === stamp && cache.recent.until > Date.now()
  const ids = cached ? cache.recent!.ids : (await readdir(dir, { withFileTypes: true }))
    .filter(item => !item.isFile() && item.name !== current?.id && taskId.safeParse(item.name).success)
    .map(item => item.name)
  const records: { id: string; info: Stats }[] = []
  let invalid = 0
  for (const id of ids) {
    try {
      records.push({ id, info: await taskInfo(join(dir, id)) })
    } catch {
      invalid++
    }
  }
  if (!full) records.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs)

  const tasks = current && full ? [current] : []
  const entries: History['entries'] = new Map()
  for (const { id, info } of records) {
    if (!full && tasks.length === recentLimit) break
    try {
      const stamp = [info.dev, info.ino, info.ctimeMs, info.size].join(':')
      const saved = cache.entries.get(id)
      const task = id !== selected && saved?.stamp === stamp ? saved.task
        : view(await readTask(join(dir, id), info), id === selected ? detail : undefined)
      entries.set(id, { stamp, task })
      tasks.push(task)
    } catch {
      invalid++
    }
  }
  cache.entries = entries
  tasks.sort(newest)
  if (invalid || full) delete cache.recent
  else if (!cached) cache.recent = { stamp, until: Date.now() + 15000, ids: [...entries.keys()] }
  return { tasks, invalid }
}

async function loadCurrent(project: ProjectView, base: string, dir: string, target: string | null, detail?: Detail) {
  try {
    const id = await currentId(base)
    if (!id) return
    const path = join(dir, id)
    const task = await readTask(path, await taskInfo(path))
    if (task.status === TaskStatus.ARCHIVED) project.error = '当前任务指针指向已归档记录'
    else project.current = view(task, !target || target === id ? detail : undefined)
  } catch (error) {
    project.error = '当前任务异常，' + readError(error)
  }
}

async function loadProject(project: ProjectView, data: Snapshot, cache: History, query: URLSearchParams) {
  const selected = query.get('projectId')
  const root = project.path
  const base = join(root, '.torch')
  const dir = join(base, 'tasks')
  const detail: Detail = { projectId: project.id, tasks: [], task: null, steps: [], files: [] }
  if (selected === project.id) data.detail = detail
  try {
    if (await realpath(root) !== root) {
      project.error = '项目真实路径已变化，拒绝读取符号链接'
      return
    }
    if (!await isProject(root)) {
      project.error = '项目未初始化或缺少 torch 工作区'
      return
    }
  } catch (error) {
    project.error = (error as NodeJS.ErrnoException).code === 'ENOENT'
      ? '项目已失联，请检查登记路径' : '项目不可读，请检查权限或符号链接'
    return
  }

  const target = query.get('taskId')
  const chosen = selected === project.id ? detail : undefined
  await loadCurrent(project, base, dir, target, chosen)
  if (selected && !chosen) return
  try {
    const { tasks, invalid } = await history(dir, project.current, target, chosen, cache)
    if (invalid) {
      project.error = [project.error, `${invalid} 条任务记录损坏或不可读`].filter(Boolean).join('，')
    }
    if (!selected) {
      data.recent.push(...tasks.map(task => ({ projectId: project.id, task })))
      return
    }
    detail.tasks = tasks
  } catch {
    project.error = '无法列出历史任务，请检查访问权限'
    if (!selected) return
  }
  detail.task = target && target !== project.current?.id ? detail.tasks.find(t => t.id === target) ?? null : project.current
  if (target && !detail.task) detail.error = '所选任务已移除、损坏或不可读'
  if (detail.task) await loadDocuments(join(dir, detail.task.id), detail, query.get('file'))
}

/** 每个请求重新从登记表授权。缓存只用于展示历史，不参与项目和预览的授权。 */
export function snapshotReader(focus?: { path: string; canonical: string | null }) {
  const histories = new Map<string, History>()
  return async (query: URLSearchParams) => {
    const data: Snapshot = { projects: [], recent: [] }
    let paths
    try {
      paths = await listProjects()
    } catch {
      histories.clear()
      data.warning = '项目登记表无法读取或格式无效，已停止展示项目。请检查 ~/.config/torch/projects.json'
      return { status: 503, data }
    }

    for (const path of histories.keys()) {
      if (!paths.includes(path)) histories.delete(path)
    }
    data.projects = paths.map(path => ({ id: digest(path), path, name: basename(path), current: null }))
    const selected = query.get('projectId')
    const denied = selected && !data.projects.some(p => p.id === selected)
    await Promise.all(data.projects.map(project => {
      const cache = histories.get(project.path) ?? { entries: new Map() }
      histories.set(project.path, cache)
      return loadProject(project, data, cache, denied ? new URLSearchParams() : query)
    }))
    data.recent = data.recent.sort((a, b) => newest(a.task, b.task) || a.projectId.localeCompare(b.projectId))
      .slice(0, recentLimit)
    if (denied) {
      data.warning = '项目未登记或已移除。请用 torch project add <path> 登记项目'
      return { status: 403, data }
    }
    if (focus && !selected) {
      // 失联项目仍可查看错误，原路径被换成链接时不跳转到链接指向的另一个项目。
      const path = paths.includes(focus.path) ? focus.path : focus.canonical
      if (path && paths.includes(path)) data.focusId = digest(path)
      else data.warning = '指定项目未登记。请用 torch project add <path> 登记项目'
    }
    return { status: 200, data }
  }
}

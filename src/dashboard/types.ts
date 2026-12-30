import type { DagView } from '../core/task/dag.js'
import type { Task } from '../core/task/schema.js'

/** 阶段依次为规划、批准、实施、验收、完成、归档，不代表完成百分比。 */
export type TaskView = Omit<Task, 'dag'> & {
  label: string
  next: string
  stage: 0 | 1 | 2 | 3 | 4 | 5
  tone: 'active' | 'waiting' | 'done' | 'error'
}

export type ProjectView = {
  id: string
  name: string
  path: string
  current: TaskView | null
  error?: string
}

export type DagNodeView = DagView['nodes'][number] & {
  label: string
  tone: TaskView['tone'] | 'idle'
}

export type Detail = {
  projectId: string
  tasks: TaskView[]
  task: TaskView | null
  /** 仅所选任务展开依赖图，历史缓存和项目总览不保留节点信息。 */
  dag?: Omit<DagView, 'nodes'> & { nodes: DagNodeView[]; completed: number }
  steps: { id: string; title: string }[]
  files: { name: string; exists: boolean; error?: string }[]
  preview?: { name: string; content?: string; error?: string }
  error?: string
}

/** 没有项目授权时不返回详情，前端可据此清空旧选择。 */
export type Snapshot = {
  projects: ProjectView[]
  recent: { projectId: string; task: TaskView }[]
  focusId?: string
  warning?: string
  detail?: Detail
}

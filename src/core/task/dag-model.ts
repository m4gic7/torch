// 提交计划和恢复任务时共用同一套依赖关系及最近尝试校验。
import { z } from 'zod'
import { DagStatus } from './enums.js'

const text = z.string().refine(value => !!value.trim(), '内容不能为空')
const nodeId = z.string().regex(/^T\d+$/)
const nodeSchema = z.strictObject({
  id: nodeId,
  title: text,
  criteria: z.array(z.string().regex(/^AC-\d+$/)).nonempty(),
  dependsOn: z.array(nodeId),
  status: z.enum(DagStatus),
  attempt: z.int().nonnegative(),
  runId: z.uuidv4().nullable(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  summary: text.nullable(),
  reason: text.nullable(),
  artifacts: z.array(text),
})
export type DagNode = z.infer<typeof nodeSchema>

/** Kahn 拓扑排序。最后一个前置出队时确定层数，同层再按原计划顺序排列。 */
export function topology(nodes: DagNode[]) {
  const byId = new Map(nodes.map(node => [node.id, node]))
  if (byId.size !== nodes.length) throw new Error('DAG 步骤编号重复')
  const children = new Map<string, string[]>()
  const remaining = new Map<string, number>()
  const levels = new Map<string, number>()
  const queue: string[] = []
  for (const { id, dependsOn } of nodes) {
    if (new Set(dependsOn).size !== dependsOn.length) throw new Error(`${id} 的前置依赖重复`)
    for (const parent of dependsOn) {
      if (parent === id) throw new Error(`${id} 不能依赖自身`)
      if (!byId.has(parent)) throw new Error(`${id} 引用了未知前置依赖 ${parent}`)
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent)!.push(id)
    }
    remaining.set(id, dependsOn.length)
    if (!dependsOn.length) {
      queue.push(id)
      levels.set(id, 0)
    }
  }
  for (const id of queue) {
    for (const child of children.get(id) ?? []) {
      const count = remaining.get(child)! - 1
      remaining.set(child, count)
      if (!count) {
        levels.set(child, levels.get(id)! + 1)
        queue.push(child)
      }
    }
  }
  if (queue.length !== nodes.length) throw new Error('DAG 前置依赖中存在环')
  const layers: string[][] = []
  for (const { id } of nodes) (layers[levels.get(id)!] ??= []).push(id)
  return { byId, levels, layers }
}

// 重试和验收返工先转回待执行，直到下次认领才清除上次结果。
function validAttempt(node: DagNode) {
  const { status, attempt, runId, startedAt, finishedAt, summary, reason, artifacts } = node
  const empty = !finishedAt && !summary && !reason && !artifacts.length
  if (!attempt) return status === DagStatus.PENDING && !runId && !startedAt && empty
  if (!runId || !startedAt) return false
  if (status === DagStatus.RUNNING) return empty
  if (!finishedAt || Date.parse(finishedAt) < Date.parse(startedAt)) return false
  if (summary) return !reason && status !== DagStatus.FAILED
  return !!reason && !artifacts.length && status !== DagStatus.SUCCEEDED
}

export const dagSchema = z.strictObject({
  maxParallel: z.int().positive(),
  nodes: z.array(nodeSchema).nonempty(),
}).superRefine(({ nodes, maxParallel }, ctx) => {
  try {
    const { byId } = topology(nodes)
    const runs = new Set<string>()
    let running = 0
    for (const node of nodes) {
      if (!validAttempt(node)) throw new Error(`${node.id} 的状态与尝试记录不一致`)
      if (node.runId) {
        if (runs.has(node.runId)) throw new Error('DAG 尝试标识重复')
        runs.add(node.runId)
      }
      if (node.status === DagStatus.RUNNING) running++
      if (node.status !== DagStatus.PENDING && node.dependsOn.some(id => byId.get(id)!.status !== DagStatus.SUCCEEDED)) {
        throw new Error(`${node.id} 的前置依赖尚未成功`)
      }
    }
    if (running > maxParallel) throw new Error('DAG 运行中的步骤超过并发上限')
  } catch (error) {
    ctx.addIssue({ code: 'custom', message: (error as Error).message })
  }
})
export type Dag = z.infer<typeof dagSchema>

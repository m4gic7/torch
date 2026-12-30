import { randomUUID } from 'node:crypto'
import { DagStatus, ReviewResult, TaskStatus } from './enums.js'
import { topology, type Dag, type DagNode } from './dag-model.js'
import type { Task } from './schema.js'

export type { Dag, DagNode } from './dag-model.js'

const emptyResult = { finishedAt: null, summary: null, reason: null }

/** 只有独立的开关行启用图。旧计划中的自然语言依赖和行内示例不参与解析。 */
export function parseDag(plan: string): Dag | undefined {
  const flags = [...plan.matchAll(/^[ \t]*(?:[-*+][ \t]*)?DAG[ \t]*并发[ \t]*上限[ \t]*(?:[：:=\d].*)?$/gim)]
  if (!flags.length) return undefined
  const steps = [...plan.matchAll(/^##[ \t]+(T\d+)[ \t]*[：:](.*)$/gm)]
  const flag = flags[0]!
  const maxParallel = Number(/^- DAG 并发上限：([1-9]\d*)[ \t]*$/.exec(flag[0])?.[1])
  if (flags.length !== 1 || !Number.isSafeInteger(maxParallel) || !steps.length || flag.index > steps[0]!.index) {
    throw new Error('首个 T 步骤前须有且仅有一行 - DAG 并发上限：2，值为正安全整数')
  }
  const nodes = steps.map((step, index): DagNode => {
    const id = step[1]!
    const title = step[2]!.trim()
    const body = plan.slice(step.index + step[0].length, steps[index + 1]?.index)
    const criteria = body.match(/^-[ \t]*对应验收[：:](.*)$/m)?.[1]?.match(/AC-\d+/g)
    if (!title || !criteria) throw new Error(`${id} 需填写标题和对应验收`)
    const lines = body.match(/^[ \t]*-[ \t]*前置依赖.*$/gm) ?? []
    const value = lines[0]?.match(/^- 前置依赖：(.*)$/)?.[1]?.trim()
    if (lines.length !== 1 || !value || !/^(无|T\d+(?:[ \t]*[,，、][ \t]*T\d+)*)$/.test(value)) {
      throw new Error(`${id} 须填写一行前置依赖，例如 - 前置依赖：无 或 - 前置依赖：T01,T02`)
    }
    return {
      id, title, criteria, dependsOn: value === '无' ? [] : value.split(/[,，、]/).map(item => item.trim()),
      status: DagStatus.PENDING, attempt: 0, runId: null, startedAt: null, ...emptyResult, artifacts: [],
    }
  })
  topology(nodes)
  return { maxParallel, nodes }
}

/** 只比较有序定义，最近执行结果不会改变已批准的依赖关系。 */
export function assertDagMatches(actual: Dag | undefined, expected: Dag | undefined) {
  const definition = (dag?: Dag) => JSON.stringify(dag && [
    dag.maxParallel, dag.nodes.map(({ id, title, criteria, dependsOn }) => [id, title, criteria, dependsOn]),
  ])
  if (definition(actual) !== definition(expected)) throw new Error('冻结的 DAG 与实施计划不一致，请先 task replan')
}

/** 就绪表示前置全部成功，可认领数还受剩余名额限制。层号从 0 开始。 */
export function dagView(dag: Dag) {
  const { maxParallel, nodes } = dag
  const { byId, levels, layers } = topology(nodes)
  const available = maxParallel - nodes.filter(node => node.status === DagStatus.RUNNING).length
  const failures = new Map<string, string[]>()
  const waiting = new Map<string, string>()
  for (const layer of layers) {
    for (const id of layer) {
      const node = byId.get(id)!
      if (node.status !== DagStatus.PENDING) continue
      const dependencies = node.dependsOn.filter(parent => byId.get(parent)!.status !== DagStatus.SUCCEEDED)
      if (!dependencies.length) continue
      const failed = new Set(dependencies.flatMap(parent =>
        byId.get(parent)!.status === DagStatus.FAILED ? [parent] : failures.get(parent) ?? []))
      if (failed.size) failures.set(id, [...failed])
      waiting.set(id, failed.size ? `上游失败：${[...failed].join('、')}` : `等待前置依赖：${dependencies.join('、')}`)
    }
  }
  const ready = nodes.filter(node => node.status === DagStatus.PENDING && !waiting.has(node.id)).map(node => node.id)
  if (!available) for (const id of ready) waiting.set(id, '等待空闲名额')
  return {
    maxParallel, available, ready, layers,
    nodes: nodes.map(node => ({
      ...node, level: levels.get(node.id)!, blocked: failures.has(node.id), waitingReason: waiting.get(node.id) ?? null,
    })),
  }
}
export type DagView = ReturnType<typeof dagView>

/** 先验证整批，再按计划顺序认领。无指定步骤时自动填充空闲名额。 */
export function claimDag(dag: Dag, ids: string[] = [], limit?: number): DagNode[] {
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit <= 0)) throw new Error('认领上限必须是正安全整数')
  const { ready, available } = dagView(dag)
  const count = Math.min(available, limit ?? available)
  const selected = new Set(ids.length ? ids : ready.slice(0, count))
  if (ids.length) {
    if (selected.size !== ids.length) throw new Error('认领步骤编号重复')
    const eligible = new Set(ready)
    const invalid = ids.find(id => !eligible.has(id))
    if (invalid !== undefined) throw new Error(`${invalid} 不存在或尚未就绪`)
    if (ids.length > count) throw new Error('认领步骤超过剩余名额或指定上限')
  }
  const batch = dag.nodes.filter(node => selected.has(node.id))
  if (batch.some(node => !Number.isSafeInteger(node.attempt + 1))) throw new Error('步骤尝试次数已达上限')
  const startedAt = new Date().toISOString()
  for (const node of batch) {
    Object.assign(node, {
      status: DagStatus.RUNNING, attempt: node.attempt + 1, runId: randomUUID(), startedAt, ...emptyResult, artifacts: [],
    })
  }
  return batch
}

function currentRun(dag: Dag, id: string, runId: string, status: DagStatus) {
  const node = dag.nodes.find(node => node.id === id)
  if (!node || node.status !== status || !runId || node.runId !== runId) {
    throw new Error(`${id} 的状态或尝试标识 runId 不匹配，拒绝重复或过期操作`)
  }
  return node
}

function required(value: string, field: string) {
  if (!value.trim()) throw new Error(`${field}不能为空`)
  return value.trim()
}

/** 仅接受本次执行者的成功回报，产物按文本保存。 */
export function doneDag(dag: Dag, id: string, runId: string, summary: string, artifacts: string[] = []): DagNode {
  const node = currentRun(dag, id, runId, DagStatus.RUNNING)
  return Object.assign(node, {
    status: DagStatus.SUCCEEDED, finishedAt: new Date().toISOString(),
    summary: required(summary, '结果摘要'), artifacts: artifacts.map(item => required(item, '产物引用')),
  })
}

/** 执行失败和显式回收都结束当前尝试，须另行重试。 */
export function failDag(dag: Dag, id: string, runId: string, reason: string): DagNode {
  const node = currentRun(dag, id, runId, DagStatus.RUNNING)
  return Object.assign(node, {
    status: DagStatus.FAILED, finishedAt: new Date().toISOString(), reason: required(reason, '失败原因'),
  })
}

/** 只能重试最近的失败尝试。 */
export function retryDag(dag: Dag, id: string, runId: string): DagNode {
  const node = currentRun(dag, id, runId, DagStatus.FAILED)
  node.status = DagStatus.PENDING
  return node
}

/** 按拓扑顺序重开失败验收项及所有下游，其他分支保留成功记录。 */
export function reopenDag(dag: Dag, failedCriteria: string[]) {
  const failed = new Set(failedCriteria)
  const { byId, layers } = topology(dag.nodes)
  for (const layer of layers) {
    for (const id of layer) {
      const node = byId.get(id)!
      if (node.criteria.some(item => failed.has(item)) ||
          node.dependsOn.some(parent => byId.get(parent)!.status === DagStatus.PENDING)) {
        node.status = DagStatus.PENDING
      }
    }
  }
}

/** 写入上限与工作台 task.json 的读取上限一致。 */
export const DAG_MAX_BYTES = 64 * 1024

// 预留后续批准、送审和所有步骤各一次短结果的空间，防止前面的大结果耗尽后续容量。
const timestamp = '2000-01-01T00:00:00.000Z'
const largestHeader = JSON.stringify([TaskStatus.PENDING_APPROVAL, false, Number.MAX_SAFE_INTEGER, timestamp,
  ReviewResult.BLOCKED, Number.MAX_SAFE_INTEGER]).length
const shortResult = JSON.stringify([DagStatus.SUCCEEDED, Number.MAX_SAFE_INTEGER, 'x'.repeat(36), timestamp, timestamp,
  'x'.repeat(64), null, []]).length

/** 按实际落盘格式的 UTF-8 字节计数。旧任务沿用原有容量规则。 */
export function assertDagCapacity(task: Task) {
  if (!task.dag) return
  let bytes = Buffer.byteLength(JSON.stringify(task, null, 2) + '\n')
  const { approval, review } = task
  bytes += Math.max(0, largestHeader - JSON.stringify([task.status, approval.approved, approval.revision,
    approval.approvedAt, review.result, review.round]).length)
  for (const node of task.dag.nodes) {
    const used = Buffer.byteLength(JSON.stringify([node.status, node.attempt, node.runId, node.startedAt,
      node.finishedAt, node.summary, node.reason, node.artifacts]))
    // 长失败原因在重试时仍要保留，状态由 failed 改成 pending 会多一字节。
    bytes += Math.max(0, shortResult - used, DagStatus.PENDING.length - node.status.length)
  }
  if (bytes > DAG_MAX_BYTES) throw new Error('DAG 记录含后续结果预留空间超过 64 KiB，请精简计划、摘要或产物引用')
}

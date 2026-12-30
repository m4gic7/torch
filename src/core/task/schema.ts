// 任务领域模型：定义任务文件的完整结构与运行时校验。
import { z } from 'zod'
import { DagStatus, ReviewResult, TaskComplexity, TaskStatus, taskStatus } from './enums.js'
import { dagSchema, type Dag } from './dag-model.js'

// 任务 ID 同时用于校验和目录名。
export const taskId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, '任务 ID 只能包含字母、数字、下划线和短横线')

/** 完整的持久化结构；写入任务时不能用下方的只读摘要替代。 */
const record = z.object({
  version: z.literal([1, 2]),
  dag: dagSchema.optional(),
  id: taskId,
  title: z.string().trim().min(1),
  status: taskStatus,
  complexity: z.enum(TaskComplexity),
  // 提交时固定计划内容。旧记录仍可读取，但缺少摘要时须重新规划。
  planDigest: z.string().optional(),
  // 重新规划时递增，旧版本的批准不能沿用。
  planRevision: z.number().int().positive(),
  approval: z.object({
    approved: z.boolean(),
    revision: z.number().int().positive().nullable(),
    approvedAt: z.string().datetime().nullable(),
  }),
  review: z.object({
    // 未产生验收结论时为 null；每次进入验收阶段都会累计轮次。
    result: z.enum(ReviewResult).nullable(),
    round: z.number().int().nonnegative(),
  }),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

// v2 不能丢失图，v1 不能悄悄吞掉图并绕过调度约束。
function validVersion(task: { version: number; dag?: Dag | undefined }) {
  return (task.version === 2) === !!task.dag
}

export const taskSchema = record.refine(validVersion, '任务版本与 DAG 不一致').refine(({ dag, status }) => {
  if (!dag) return true
  switch (status) {
    case TaskStatus.PLANNING:
      return false
    case TaskStatus.PENDING_APPROVAL:
    case TaskStatus.APPROVED:
      return dag.nodes.every(node => node.attempt === 0)
    case TaskStatus.IMPLEMENTING:
      return true
    case TaskStatus.FAILED:
      return dag.nodes.some(node => node.status === DagStatus.PENDING) &&
        dag.nodes.every(node => node.summary && (node.status === DagStatus.PENDING || node.status === DagStatus.SUCCEEDED))
    default:
      // 送审、补证、通过与后续阶段均须保持全图成功。
      return dag.nodes.every(node => node.status === DagStatus.SUCCEEDED)
  }
}, '任务阶段与 DAG 执行进度不一致')
export type Task = z.infer<typeof taskSchema>

// 状态查询使用的轻量任务摘要，完整任务仍由 taskSchema 校验。
export const taskSummary = record.pick({
  version: true,
  dag: true,
  id: true,
  title: true,
  status: true,
}).refine(validVersion, '任务版本与 DAG 不一致').transform(({ dag, ...summary }) => summary)
export type TaskSummary = z.infer<typeof taskSummary>

// 项目状态是 Core 对 CLI、未来 API 暴露的统一返回结构。
export type ProjectStatus =
  | { state: 'not_initialized' | 'idle'; current: null }
  | { state: 'active'; current: TaskSummary }

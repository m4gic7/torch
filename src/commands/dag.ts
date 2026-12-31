import type { Command } from 'commander'
import { printJson, taskService } from './common.js'

/** 把依赖图命令挂到 task 下，执行结果由本次认领的 runId 标识。 */
export function registerDagCommands(task: Command) {
  const dag = task.command('dag').description('查看和调度当前任务的依赖图，输出 JSON')

  function dagCommand(name: string, description: string) {
    return dag.command(name).description(description).option('-C, --project <path>', '业务项目根目录', '.')
  }

  dagCommand('status', '查看计划摘要、节点明细、就绪步骤和剩余名额')
    .action(async ({ project }: { project: string }) => {
      printJson(await taskService(project).dagStatus())
    })

  dagCommand('claim [ids...]', '按计划顺序认领就绪步骤，指定编号时须整批可领')
    .requiredOption('--expect <planDigest>', 'task dag status 返回的当前计划摘要')
    .option('--limit <n>', '本次最多认领的步骤数', value => {
      if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error('--limit 需要正安全整数')
      return Number(value)
    })
    .action(async (ids: string[], { project, expect, limit }: { project: string; expect: string; limit?: number }) => {
      const batch = await taskService(project).claimDag(expect, ids, limit)
      printJson(batch)
    })

  type Attempt = { project: string; run: string }

  function attemptCommand(name: string, description: string) {
    return dagCommand(name + ' <T>', description).requiredOption('--run <runId>', '当前尝试的 UUID')
  }

  attemptCommand('done', '回报节点成功和产物引用')
    .requiredOption('--summary <text>', '执行摘要')
    .option('--artifact <ref...>', '产物引用，可重复指定')
    .action(async (id: string, { project, run, summary, artifact }: Attempt & { summary: string; artifact?: string[] }) => {
      const node = await taskService(project).doneDag(id, run, summary, artifact)
      printJson(node)
    })

  for (const [name, description] of [['fail', '回报节点失败'], ['recover', '确认旧执行者已停止后，将中断尝试回收为失败']] as const) {
    attemptCommand(name, description)
      .requiredOption('--reason <text>', '失败或中断原因')
      .action(async (id: string, { project, run, reason }: Attempt & { reason: string }) => {
        const node = await taskService(project).failDag(id, run, reason)
        printJson(node)
      })
  }

  attemptCommand('retry', '将最近失败的节点重置为待认领')
    .action(async (id: string, { project, run }: Attempt) => {
      printJson(await taskService(project).retryDag(id, run))
    })
}

import type { Command } from 'commander'
import { TaskStatus, TaskComplexity } from '../core/task/enums.js'
import { printJson, taskService } from './common.js'
import { registerDagCommands } from './dag.js'

// 命令名是对外接口，只在这里映射目标状态；是否允许流转由状态机判断。
const transitionCommands = [
  ['submit', TaskStatus.PENDING_APPROVAL, '提交计划等待批准'],
  ['approve', TaskStatus.APPROVED, '批准当前计划'],
  ['start', TaskStatus.IMPLEMENTING, '开始实施'],
  ['review', TaskStatus.REVIEWING, '进入验收'],
  ['pass', TaskStatus.PASSED, '验收通过'],
  ['fail', TaskStatus.FAILED, '验收失败'],
  ['block', TaskStatus.BLOCKED, '标记阻塞'],
  ['complete', TaskStatus.COMPLETED, '完成任务'],
  ['archive', TaskStatus.ARCHIVED, '归档任务'],
  ['replan', TaskStatus.PLANNING, '需求变化，重新规划'],
] as const

/** 注册任务管理命令，所有写入操作都经过任务服务。 */
export function registerTaskCommands(cli: Command) {
  const task = cli.command('task').description('创建、查询和流转 torch 任务')
  task.command('create <title>')
    .description('创建任务并设为当前任务')
    .option('-C, --project <path>', '业务项目根目录', '.')
    .option('--complexity <level>', `任务复杂度：${Object.values(TaskComplexity).join('、')}`, TaskComplexity.NORMAL)
    .option('--switch', '已有当前任务时，明确切换到新任务')
    .action(async (title: string, options: { project: string; complexity: TaskComplexity; switch?: boolean }) => {
      const created = await taskService(options.project).create(title, options.complexity, options.switch)
      printJson(created)
    })

  task.command('list')
    .description('列出任务')
    .option('-C, --project <path>', '业务项目根目录', '.')
    .action(async ({ project }: { project: string }) => {
      printJson(await taskService(project).list())
    })

  task.command('current')
    .description('查看当前任务')
    .option('-C, --project <path>', '业务项目根目录', '.')
    .action(async ({ project }: { project: string }) => {
      printJson(await taskService(project).current())
    })

  task.command('context <role>')
    .description('列出当前任务的公共资料和角色规范（implement 或 check）')
    .option('-C, --project <path>', '业务项目根目录', '.')
    .action(async (role: string, { project }: { project: string }) => {
      const items = await taskService(project).context(role)
      printJson(items)
    })

  task.command('use <id>')
    .description('切换当前任务')
    .option('-C, --project <path>', '业务项目根目录', '.')
    .action(async (id: string, { project }: { project: string }) => {
      printJson(await taskService(project).use(id))
    })

  registerDagCommands(task)

  for (const [name, status, description] of transitionCommands) {
    task.command(name).description(description)
      .option('-C, --project <path>', '业务项目根目录', '.')
      .action(async ({ project }: { project: string }) => {
        const result = await taskService(project).transition(status)
        printJson(result)
      })
  }
}

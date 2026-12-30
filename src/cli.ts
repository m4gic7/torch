#!/usr/bin/env node
// CLI（命令行入口）：负责解析命令、组装依赖并输出结果。
import { Command } from 'commander'
import pkg from '../package.json' with { type: 'json' }
import { getStatus } from './core/project-status.js'
import { TaskStatus, TaskComplexity } from './core/task/enums.js'
import { TaskService } from './core/task/service.js'
import { startDashboard } from './dashboard/server.js'
import { addProject, listProjects, removeProject } from './storage/project-registry.js'
import { fileTaskStore } from './storage/task-store.js'
import { projectVersion } from './update.js'
import { initProject } from './init.js'

const cli = new Command().name('devrelay').description('DevRelay · Codex 项目工作流').version(pkg.version)

// 默认安装到当前工作目录，显式指定目录时避免两个路径来源互相覆盖。
cli.command('init [path]')
  .description('初始化 Codex 工作流，保留已有文件并报告冲突')
  .option('-C, --project <path>', '目标项目根目录')
  .action(async (path: string | undefined, options: { project?: string }) => {
    if (path && options.project) throw new Error('请只提供一个目标目录')
    const result = await initProject(path ?? options.project ?? '.')
    console.log(JSON.stringify(result, null, 2))
  })

cli.command('dashboard')
  .description('启动本机只读工作台，查看所有已登记项目')
  .option('-C, --project <path>', '打开已登记项目的任务详情')
  .option('--port <port>', '指定监听端口，默认由系统分配')
  .action(async (options: { project?: string; port?: string }) => {
    const { url } = await startDashboard(options)
    console.log(url)
  })

const project = cli.command('project').description('管理本机工作台的项目登记')
project.command('add [path]')
  .description('登记已有 DevRelay 项目，默认使用当前目录')
  .action(async (path = '.') => {
    console.log(JSON.stringify(await addProject(path), null, 2))
  })

project.command('list')
  .description('列出已登记的项目路径，包括已失联的项目')
  .action(async () => {
    console.log(JSON.stringify(await listProjects(), null, 2))
  })

project.command('remove <path>')
  .description('取消登记，不改动项目文件')
  .action(async (path: string) => {
    console.log(JSON.stringify(await removeProject(path), null, 2))
  })

for (const action of ['update', 'version'] as const) {
  const command = cli.command(action + ' [path]')
    .description(action === 'update' ? '用当前脚本升级已安装的项目' : '查看当前脚本和项目安装版本')
    .option('-C, --project <path>', '目标项目根目录')
  if (action === 'update') command.option('--dry-run', '仅预览升级计划')
  command.action(async (path: string | undefined, options: { project?: string; dryRun?: boolean }) => {
    if (path !== undefined && options.project !== undefined) throw new Error('请只提供一个目标目录')
    const target = path ?? options.project ?? '.'
    const result = action === 'update'
      ? await initProject(target, action, options.dryRun)
      : await projectVersion(target)
    console.log(JSON.stringify(result, null, 2))
  })
}

// 只读查询项目状态。
cli.command('status')
  .description('只读查询项目状态和当前任务，输出 JSON')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async ({ project }: { project: string }) => {
    console.log(JSON.stringify(await getStatus(fileTaskStore(project)), null, 2))
  })

// 任务管理命令组：所有写入操作都经过 TaskService 的状态机。
const task = cli.command('task').description('创建、查询和流转 DevRelay 任务')
task.command('create <title>')
  .description('创建任务并设为当前任务')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .option('--complexity <level>', `任务复杂度：${Object.values(TaskComplexity).join('、')}`, TaskComplexity.NORMAL)
  .option('--switch', '已有当前任务时，明确切换到新任务')
  .action(async (title: string, options: { project: string; complexity: TaskComplexity; switch?: boolean }) => {
    const created = await new TaskService(fileTaskStore(options.project)).create(title, options.complexity, options.switch)
    console.log(JSON.stringify(created, null, 2))
  })

task.command('list')
  .description('列出任务')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async ({ project }: { project: string }) => {
    console.log(JSON.stringify(await new TaskService(fileTaskStore(project)).list(), null, 2))
  })

task.command('current')
  .description('查看当前任务')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async ({ project }: { project: string }) => {
    console.log(JSON.stringify(await new TaskService(fileTaskStore(project)).current(), null, 2))
  })

task.command('context <role>')
  .description('列出当前任务的公共资料和角色规范（implement 或 check）')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async (role: string, { project }: { project: string }) => {
    const items = await new TaskService(fileTaskStore(project)).context(role)
    console.log(JSON.stringify(items, null, 2))
  })

task.command('use <id>')
  .description('切换当前任务')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async (id: string, { project }: { project: string }) => {
    console.log(JSON.stringify(await new TaskService(fileTaskStore(project)).use(id), null, 2))
  })

const dag = task.command('dag').description('查看和调度当前任务的依赖图，输出 JSON')

function dagCommand(name: string, description: string) {
  return dag.command(name).description(description).option('-C, --project <path>', '业务项目根目录', '.')
}

dagCommand('status', '查看计划摘要、节点明细、就绪步骤和剩余名额')
  .action(async ({ project }: { project: string }) => {
    console.log(JSON.stringify(await new TaskService(fileTaskStore(project)).dagStatus(), null, 2))
  })

dagCommand('claim [ids...]', '按计划顺序认领就绪步骤，指定编号时须整批可领')
  .requiredOption('--expect <planDigest>', 'task dag status 返回的当前计划摘要')
  .option('--limit <n>', '本次最多认领的步骤数', value => {
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new Error('--limit 需要正安全整数')
    return Number(value)
  })
  .action(async (ids: string[], { project, expect, limit }: { project: string; expect: string; limit?: number }) => {
    const batch = await new TaskService(fileTaskStore(project)).claimDag(expect, ids, limit)
    console.log(JSON.stringify(batch, null, 2))
  })

type Attempt = { project: string; run: string }

function attemptCommand(name: string, description: string) {
  return dagCommand(name + ' <T>', description).requiredOption('--run <runId>', '当前尝试的 UUID')
}

attemptCommand('done', '回报节点成功和产物引用')
  .requiredOption('--summary <text>', '执行摘要')
  .option('--artifact <ref...>', '产物引用，可重复指定')
  .action(async (id: string, { project, run, summary, artifact }: Attempt & { summary: string; artifact?: string[] }) => {
    const node = await new TaskService(fileTaskStore(project)).doneDag(id, run, summary, artifact)
    console.log(JSON.stringify(node, null, 2))
  })

for (const [name, description] of [['fail', '回报节点失败'], ['recover', '确认旧执行者已停止后，将中断尝试回收为失败']] as const) {
  attemptCommand(name, description)
    .requiredOption('--reason <text>', '失败或中断原因')
    .action(async (id: string, { project, run, reason }: Attempt & { reason: string }) => {
      const node = await new TaskService(fileTaskStore(project)).failDag(id, run, reason)
      console.log(JSON.stringify(node, null, 2))
    })
}

attemptCommand('retry', '将最近失败的节点重置为待认领')
  .action(async (id: string, { project, run }: Attempt) => {
    console.log(JSON.stringify(await new TaskService(fileTaskStore(project)).retryDag(id, run), null, 2))
  })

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

for (const [name, status, description] of transitionCommands) {
  task.command(name).description(description)
    .option('-C, --project <path>', '业务项目根目录', '.')
    .action(async ({ project }: { project: string }) => {
      const result = await new TaskService(fileTaskStore(project)).transition(status)
      console.log(JSON.stringify(result, null, 2))
    })
}

// 统一处理错误：输出中文原因并返回非零退出码。
try {
  await cli.parseAsync()
} catch (error) {
  console.error('devrelay:', error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}

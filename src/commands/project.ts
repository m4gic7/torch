import type { Command } from 'commander'
import { getStatus } from '../core/project-status.js'
import { startDashboard } from '../dashboard/server.js'
import { addProject, listProjects, removeProject } from '../storage/project-registry.js'
import { fileTaskStore } from '../storage/task-store.js'
import { printJson } from './common.js'

/** 注册工作台及其项目登记命令。 */
export function registerProjectCommands(cli: Command) {
  cli.command('dashboard')
    .description('启动本机工作台，只读查看项目和任务，管理全局技能')
    .option('-C, --project <path>', '打开已登记项目的任务详情')
    .option('--port <port>', '指定监听端口，默认由系统分配')
    .action(async (options: { project?: string; port?: string }) => {
      const { url } = await startDashboard(options)
      console.log(url)
    })

  const project = cli.command('project').description('管理本机工作台的项目登记')
  project.command('add [path]')
    .description('登记已有 torch 项目，默认使用当前目录')
    .action(async (path = '.') => {
      printJson(await addProject(path))
    })

  project.command('list')
    .description('列出已登记的项目路径，包括已失联的项目')
    .action(async () => {
      printJson(await listProjects())
    })

  project.command('remove <path>')
    .description('取消登记，不改动项目文件')
    .action(async (path: string) => {
      printJson(await removeProject(path))
    })
}

/** 注册单个项目的只读状态查询。 */
export function registerStatusCommand(cli: Command) {
  cli.command('status')
    .description('只读查询项目状态和当前任务，输出 JSON')
    .option('-C, --project <path>', '业务项目根目录', '.')
    .action(async ({ project }: { project: string }) => {
      printJson(await getStatus(fileTaskStore(project)))
    })
}

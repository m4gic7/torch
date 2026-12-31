import type { Command } from 'commander'
import { initProject } from '../installer/install.js'
import { projectVersion } from '../installer/manifest.js'
import { printJson } from './common.js'

/** 默认安装到当前目录，显式指定目录时避免两个路径来源互相覆盖。 */
export function registerInitCommand(cli: Command) {
  cli.command('init [path]')
    .description('初始化 Codex 工作流，保留已有文件并报告冲突')
    .option('-C, --project <path>', '目标项目根目录')
    .action(async (path: string | undefined, options: { project?: string }) => {
      if (path && options.project) throw new Error('请只提供一个目标目录')
      const result = await initProject(path ?? options.project ?? '.')
      printJson(result)
    })
}

/** 升级和版本查询共用目标项目的参数规则。 */
export function registerUpdateCommands(cli: Command) {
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
      printJson(result)
    })
  }
}

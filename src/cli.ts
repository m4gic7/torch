#!/usr/bin/env node
// 命令入口只负责组装与错误处理。注册顺序也是帮助页的展示顺序。
import { Command } from 'commander'
import pkg from '../package.json' with { type: 'json' }
import { registerInitCommand, registerUpdateCommands } from './commands/install.js'
import { registerProjectCommands, registerStatusCommand } from './commands/project.js'
import { registerTaskCommands } from './commands/task.js'
import { registerSkillCommands } from './commands/skill.js'

const cli = new Command().name('torch').description('torch · Codex 项目工作流').version(pkg.version)
registerInitCommand(cli)
registerProjectCommands(cli)
registerUpdateCommands(cli)
registerStatusCommand(cli)
registerTaskCommands(cli)
registerSkillCommands(cli)

// 统一处理错误：输出中文原因并返回非零退出码。
try {
  await cli.parseAsync()
} catch (error) {
  console.error('torch:', error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}

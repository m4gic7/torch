import { execFileSync, spawnSync } from 'node:child_process'
import { expect, it } from 'vitest'

const cli = 'dist/torch.mjs'

it.each([
  { args: [], commands: ['init', 'dashboard', 'project', 'update', 'version', 'status', 'task', 'skill'] },
  {
    args: ['skill'],
    commands: ['discover', 'list', 'inspect', 'add', 'update', 'configure', 'enable', 'disable', 'remove', 'analyze', 'candidates', 'read'],
  },
  { args: ['project'], commands: ['add', 'list', 'remove'] },
  {
    args: ['task'],
    commands: [
      'create', 'list', 'current', 'context', 'use', 'dag', 'submit', 'approve', 'start',
      'review', 'pass', 'fail', 'block', 'complete', 'archive', 'replan',
    ],
  },
  { args: ['task', 'dag'], commands: ['status', 'claim', 'done', 'fail', 'recover', 'retry'] },
])('torch $args 的帮助保留命令层级和注册顺序', ({ args, commands }) => {
  const help = execFileSync(process.execPath, [cli, ...args, '--help'], { encoding: 'utf8' })
  expect(help).toContain(['Usage: torch', ...args, '[options] [command]'].join(' '))
  const names = Array.from(help.matchAll(/^  (\w+)\s/gm), match => match[1])
  expect(names).toEqual([...commands, 'help'])
})

it('子命令参数出错时仅将中文原因写入标准错误并以 1 退出', () => {
  const args = [cli, 'task', 'dag', 'claim', '--expect', 'test', '--limit', '0']
  const result = spawnSync(process.execPath, args, { encoding: 'utf8' })
  expect(result.status).toBe(1)
  expect(result.stdout).toBe('')
  expect(result.stderr.trim()).toBe('torch: --limit 需要正安全整数')
})

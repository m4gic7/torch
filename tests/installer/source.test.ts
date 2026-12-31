import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'

it('源码入口能安装独立脚本、查询状态和预览升级', () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'torch-source-'))
  const repo = join(root, 'repo')
  const project = join(root, '业务 项目')
  const env = { ...process.env, HOME: root, USERPROFILE: root }
  try {
    // 源码安装会写入 dist，只复制构建输入以免覆盖其他并行测试正在使用的脚本。
    mkdirSync(repo)
    for (const name of [
      'package.json', 'tsconfig.json', 'LICENSE', 'src', 'scripts/build.mjs', 'templates',
      'AGENTS.md', '.agents/skills', '.codex/agents', '.torch/workflow.md', '.torch/templates',
    ]) {
      cpSync(name, join(repo, name), { recursive: true })
    }
    symlinkSync(resolve('node_modules'), join(repo, 'node_modules'), 'junction')

    function source(...args: string[]) {
      const command = ['--import', 'tsx', 'src/cli.ts', ...args]
      return JSON.parse(execFileSync(process.execPath, command, { cwd: repo, env, encoding: 'utf8' }))
    }

    const runtime = '.torch/scripts/torch.mjs'
    expect(source('init', project).created).toContain(runtime)
    expect(readFileSync(join(project, runtime), 'utf8')).toBe(readFileSync(join(repo, 'dist/torch.mjs'), 'utf8'))
    const status = execFileSync(process.execPath, [runtime, 'status'], { cwd: project, env, encoding: 'utf8' })
    expect(JSON.parse(status)).toEqual({ state: 'idle', current: null })
    expect(source('update', '-C', project, '--dry-run')).toMatchObject({ dryRun: true, created: [], updated: [] })
  } finally {
    rmSync(root, { recursive: true })
  }
}, 15_000)

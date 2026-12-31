import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'

it('源码与独立安装共用全局技能，构建、安装和升级不分发个人内容', () => {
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

    const sourceDir = join(root, '.agents/skills/personal')
    const privateText = '用户本机技能示例-不应内嵌在脚本中'
    mkdirSync(sourceDir, { recursive: true })
    writeFileSync(join(sourceDir, 'SKILL.md'), `---\nname: personal\ndescription: ${privateText}\n---\n`)
    cpSync(sourceDir, join(repo, '.agents/skills/personal'), { recursive: true })
    const { token } = source('skill', 'inspect', sourceDir)
    source('skill', 'add', sourceDir, '--confirm', token)
    const registry = source('skill', 'list')
    expect(registry.skills).toHaveLength(1)

    const runtime = '.torch/scripts/torch.mjs'
    expect(source('init', project).created).toContain(runtime)
    const script = readFileSync(join(project, runtime), 'utf8')
    expect(script).toBe(readFileSync(join(repo, 'dist/torch.mjs'), 'utf8'))
    expect(script).not.toContain(privateText)
    const other = join(root, '另一个项目')
    const cli = join(repo, 'dist/torch.mjs')
    execFileSync(process.execPath, [cli, 'init', other], { env })
    for (const cwd of [project, other, root]) {
      const result = execFileSync(process.execPath, [cwd === root ? cli : runtime, 'skill', 'list'], { cwd, env, encoding: 'utf8' })
      expect(JSON.parse(result)).toEqual(registry)
    }
    expect(existsSync(join(root, '.torch'))).toBe(false)
    for (const cwd of [project, other]) {
      expect(existsSync(join(cwd, '.agents/skills/personal'))).toBe(false)
      expect(existsSync(join(cwd, '.torch/skills.json'))).toBe(false)
    }
    const status = execFileSync(process.execPath, [runtime, 'status'], { cwd: project, env, encoding: 'utf8' })
    expect(JSON.parse(status)).toEqual({ state: 'idle', current: null })
    expect(source('update', '-C', project, '--dry-run')).toMatchObject({ dryRun: true, created: [], updated: [] })
    expect(source('skill', 'list')).toEqual(registry)
  } finally {
    rmSync(root, { recursive: true })
  }
}, 30_000)

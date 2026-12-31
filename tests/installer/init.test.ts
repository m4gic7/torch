import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const base = realpathSync(tmpdir())
let project: string
let home: string

// 只复制构建产物，避免测试意外依赖源码目录和项目内的 node_modules。
beforeEach(() => {
  home = mkdtempSync(join(base, 'torch-init-home-'))
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  project = mkdtempSync(join(base, 'torch-init-'))
  copyFileSync('dist/torch.mjs', join(project, 'torch.mjs'))
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true })
  if (realpathSync(project) !== project || !project.startsWith(join(base, 'torch-init-'))) {
    throw new Error('临时目录异常，拒绝清理')
  }
  rmSync(project, { recursive: true })
})

function run(...args: string[]) {
  return spawnSync(process.execPath, args, { cwd: project, encoding: 'utf8' })
}

function ok(...args: string[]) {
  const result = run(...args)
  expect(result.status, result.stderr).toBe(0)
  return result.stdout
}

// 比较完整目录和文件内容，既能发现覆盖，也能发现安装中途遗留的文件。
function snapshot() {
  return readdirSync(project, { recursive: true, encoding: 'utf8' }).sort().map(name => {
    const path = join(project, name)
    return [name, statSync(path).isFile() ? readFileSync(path, 'base64') : null]
  })
}

it('在当前目录安装全部资源，安装后的脚本可独立查询和创建任务', () => {
  expect(ok('torch.mjs', '--help')).toContain('Usage: torch ')
  ok('torch.mjs', 'init')
  expect(JSON.parse(ok('torch.mjs', 'project', 'list'))).toEqual([project])
  const text = (name: string) => readFileSync(join(project, name), 'utf8')
  for (const role of ['plan', 'research', 'architect', 'implement', 'check']) {
    const name = `.codex/agents/torch-${role}.toml`
    expect(text(name)).toContain(`torch-${role}`)
    expect(text(name)).toBe(readFileSync(name, 'utf8'))
  }
  for (const skill of ['start', 'brainstorm', 'continue', 'finish', 'init-spec', 'update-spec', 'skill']) {
    expect(text(`.agents/skills/torch-${skill}/SKILL.md`)).toContain(`name: torch-${skill}`)
  }
  const entry = text('AGENTS.md')
  expect(entry).toContain('<!-- torch:start -->')
  expect(entry).toContain('<!-- torch:end -->')
  const source = readFileSync('AGENTS.md', 'utf8')
  expect(entry).toContain(source.trimEnd().replaceAll('npm run --silent dev --', 'node .torch/scripts/torch.mjs'))
  expect(entry).toContain('node .torch/scripts/torch.mjs task current')
  expect(entry).toContain('node .torch/scripts/torch.mjs skill list')
  expect(entry).not.toContain('npm run')
  expect(entry).toContain('torch-init-spec')
  expect(entry).toContain('torch-update-spec')
  const skills = ['start', 'brainstorm', 'continue', 'skill'].map(skill => `.agents/skills/torch-${skill}/SKILL.md`)
  for (const name of ['.torch/workflow.md', ...skills]) {
    expect(entry).toContain(name)
    const content = text(name)
    expect(content.trim()).not.toBe('')
    expect(content).not.toContain('npm run --silent dev --')
    expect(content).toBe(readFileSync(name, 'utf8'))
  }
  for (const skill of ['start', 'continue']) {
    expect(text(`.agents/skills/torch-${skill}/SKILL.md`)).toContain('torch-brainstorm')
  }
  for (const name of ['prd', 'research', 'design', 'implement', 'check']) {
    const template = `.torch/templates/${name}.md`
    expect(text(template).trim()).not.toBe('')
    expect(text(template)).toBe(readFileSync(template, 'utf8'))
  }
  for (const dir of ['spec', 'tasks']) {
    expect(statSync(join(project, '.torch', dir)).isDirectory()).toBe(true)
  }
  // 默认文件只提供空白规范模板，不预填项目技术栈或业务规则。
  for (const name of ['index', 'common']) {
    const content = text(`.torch/spec/${name}.md`)
    expect(content.trim()).not.toBe('')
    expect(content).toBe(readFileSync(join(process.cwd(), `templates/spec/${name}.md`), 'utf8'))
  }
  const cli = '.torch/scripts/torch.mjs'
  expect(text(cli)).toContain('// yaml\n// ' + readFileSync('node_modules/yaml/LICENSE', 'utf8').split('\n')[0])
  expect(JSON.parse(ok(cli, 'status')).state).toBe('idle')
  const task = JSON.parse(ok(cli, 'task', 'create', '独立运行'))
  expect(task.title).toBe('独立运行')
  expect(JSON.parse(ok(cli, 'status')).current.id).toBe(task.id)
  expect(text(`.torch/tasks/${task.id}/prd.md`)).toBe(text('.torch/templates/prd.md'))
  // 填写安装模板的原有字段即可提交，模板中的 DAG 示例不能自行启用图。
  const dir = join(project, '.torch/tasks', task.id)
  const template = text('.torch/templates/implement.md')
  expect(readFileSync(join(dir, 'implement.md'), 'utf8')).toBe(template)
  writeFileSync(join(dir, 'prd.md'), '- AC-01：独立运行')
  writeFileSync(join(dir, 'implement.md'), template.replace('## T01：', '## T01：实现')
    .replace('- 修改范围：', '- 修改范围：src').replace('- 验证方式：', '- 验证方式：单元测试'))
  const submitted = JSON.parse(ok(cli, 'task', 'submit'))
  expect(submitted.version).toBe(1)
  expect(submitted.dag).toBeUndefined()
})

it('保留已有项目自定义规范，重复安装不会覆盖', () => {
  const spec = join(project, '.torch/spec')
  mkdirSync(spec, { recursive: true })
  const index = '# 自定义索引\n请读取团队规范。\n'
  const common = '# 团队规范\n业务代码使用中文注释。\n'
  writeFileSync(join(spec, 'index.md'), index)
  writeFileSync(join(spec, 'common.md'), common)
  ok('torch.mjs', 'init')
  expect(readFileSync(join(spec, 'index.md'), 'utf8')).toBe(index)
  expect(readFileSync(join(spec, 'common.md'), 'utf8')).toBe(common)
  const before = snapshot()
  ok('torch.mjs', 'init')
  expect(snapshot()).toEqual(before)
})

it('独立脚本按角色合并公共与专属上下文，过滤其他角色', () => {
  ok('torch.mjs', 'init')
  const cli = '.torch/scripts/torch.mjs'
  const task = JSON.parse(ok(cli, 'task', 'create', '检查角色上下文'))
  const common = { file: '.torch/spec/common.md', reason: '项目通用规范' }
  const implement = { file: '.torch/spec/backend/api.md', reason: '接口实现规范' }
  const check = { file: '.torch/spec/backend/check.md', reason: '接口验收规范' }
  mkdirSync(join(project, '.torch/spec/backend'), { recursive: true })
  writeFileSync(join(project, implement.file), '# 接口实现规范\n')
  writeFileSync(join(project, check.file), '# 接口验收规范\n')
  writeFileSync(join(project, '.torch/tasks', task.id, 'context.json'), JSON.stringify({
    common: [common], implement: [implement], check: [check],
  }))
  expect(JSON.parse(ok(cli, 'task', 'context', 'implement'))).toEqual([common, implement])
  expect(JSON.parse(ok(cli, 'task', 'context', 'check'))).toEqual([common, check])
})

it('路径参数和 -C 指向同一项目，重复安装保留原指令和已有任务', () => {
  const target = join(project, '业务 项目')
  mkdirSync(target)
  const original = '# 团队规则\n请保留本段。'
  const instructions = join(target, 'AGENTS.md')
  writeFileSync(instructions, original)
  ok('torch.mjs', 'init', '业务 项目')
  const merged = readFileSync(instructions, 'utf8')
  expect(merged).toContain(original)
  expect(merged).toContain('.torch/workflow.md')
  ok('torch.mjs', 'task', 'create', '保留我的任务', '-C', target)
  const before = snapshot()
  const registry = join(home, '.config/torch/projects.json')
  const registered = statSync(registry)
  ok('torch.mjs', 'init', '-C', target)
  expect(snapshot()).toEqual(before)
  expect(statSync(registry).mtimeMs).toBe(registered.mtimeMs)
  expect(JSON.parse(readFileSync(registry, 'utf8'))).toEqual({ format: 1, projects: [target] })
})

it('登记失败保留安装成功的 JSON，修复配置后独立脚本可补登记', () => {
  const dir = join(home, '.config/torch')
  const file = join(dir, 'projects.json')
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, '{')
  const result = run('torch.mjs', 'init')
  expect(result.status).toBe(0)
  expect(result.stderr.match(/project add/g)).toHaveLength(1)
  const data = JSON.parse(result.stdout)
  expect(Object.keys(data).sort()).toEqual(['created', 'merged', 'project', 'unchanged'])
  expect(data.created).toContain('.torch/install.json')
  expect(readFileSync(file, 'utf8')).toBe('{')
  rmSync(file)
  const cli = '.torch/scripts/torch.mjs'
  expect(JSON.parse(ok(cli, 'status')).state).toBe('idle')
  expect(readdirSync(dir)).toEqual([])
  ok(cli, 'project', 'add')
  expect(JSON.parse(ok(cli, 'project', 'list'))).toEqual([project])
})

it('保留入口区块之外的用户新增指令，区块内发生改动则报告冲突', () => {
  ok('torch.mjs', 'init')
  const path = join(project, 'AGENTS.md')
  const extended = readFileSync(path, 'utf8') + '\n## 团队约定\n不要修改生成文件。\n'
  writeFileSync(path, extended)
  ok('.torch/scripts/torch.mjs', 'init')
  expect(readFileSync(path, 'utf8')).toBe(extended)
  const edited = extended.replace('# torch', '# 我的工作流')
  writeFileSync(path, edited)
  const result = run('torch.mjs', 'init')
  expect(result.status).toBeGreaterThan(0)
  expect(result.stderr).toContain('AGENTS.md')
  expect(readFileSync(path, 'utf8')).toBe(edited)
})

it('模板冲突时拒绝安装，不写入任何其他文件', () => {
  const templates = join(project, '.torch/templates')
  mkdirSync(templates, { recursive: true })
  writeFileSync(join(templates, 'prd.md'), '用户自定义需求模板')
  writeFileSync(join(project, 'AGENTS.md'), '本地指令')
  const before = snapshot()
  expect(run('torch.mjs', 'init').status).toBeGreaterThan(0)
  expect(snapshot()).toEqual(before)
  expect(readdirSync(home)).toEqual([])
})

it('拒绝通过子目录符号链接写入项目外', () => {
  const target = join(project, 'target')
  const outside = resolve(project, 'outside')
  mkdirSync(join(target, '.codex'), { recursive: true })
  mkdirSync(outside)
  symlinkSync(outside, join(target, '.codex/agents'), 'dir')
  expect(run('torch.mjs', 'init', '-C', target).status).toBeGreaterThan(0)
  expect(readdirSync(outside)).toEqual([])
  expect(readdirSync(home)).toEqual([])
})

it('拒绝将规范目录作为符号链接写入项目外', () => {
  const target = join(project, 'target')
  const outside = join(project, 'outside')
  mkdirSync(join(target, '.torch'), { recursive: true })
  mkdirSync(outside)
  symlinkSync(outside, join(target, '.torch/spec'), 'dir')
  expect(run('torch.mjs', 'init', '-C', target).status).toBeGreaterThan(0)
  expect(readdirSync(outside)).toEqual([])
})

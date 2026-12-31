import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { request, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { claimDag, doneDag, parseDag } from '../../src/core/task/dag.js'
import { TaskComplexity, TaskStatus } from '../../src/core/task/enums.js'
import { startDashboard } from '../../src/dashboard/server.js'
import type { Snapshot } from '../../src/dashboard/types.js'
import { addProject, removeProject } from '../../src/storage/project-registry.js'
import { fileTaskStore } from '../../src/storage/task-store.js'

let base: string, home: string, registry: string
let a: string, b: string
const servers: Server[] = []

beforeEach(() => {
  base = mkdtempSync(join(realpathSync(tmpdir()), 'torch-dashboard-'))
  home = join(base, 'home')
  mkdirSync(home)
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  registry = join(home, '.config/torch/projects.json')
  a = join(base, 'a', '同名')
  b = join(base, 'b', '同名')
})

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.close()
    await once(server, 'close')
  }
  vi.unstubAllEnvs()
  rmSync(base, { recursive: true })
})

async function serve(project?: string) {
  const { server, url } = await startDashboard(project ? { project } : {})
  servers.push(server)
  expect(server.address()).toMatchObject({ address: '127.0.0.1' })
  return url
}

async function snapshot(url: string, params: Record<string, string> = {}, status = 200) {
  const response = await fetch(url + '/api/snapshot?' + new URLSearchParams(params))
  expect(response.status).toBe(status)
  expect(response.headers.get('cache-control')).toBe('no-store')
  return await response.json() as Snapshot
}

const taskDir = (root: string, id = 'shared') => join(root, '.torch/tasks', id)

async function writeTask(root: string, title: string, status: TaskStatus = TaskStatus.PLANNING, id = 'shared') {
  const store = fileTaskStore(root)
  const now = new Date().toISOString()
  await store.write({
    version: 1, id, title, status, complexity: TaskComplexity.NORMAL, planRevision: 1,
    approval: { approved: false, revision: null, approvedAt: null },
    review: { result: null, round: 0 }, createdAt: now, updatedAt: now,
  })
  writeFileSync(join(taskDir(root, id), 'prd.md'), title)
  if (id === 'shared') await store.writeCurrentId(id)
}

function tree(root: string) {
  return readdirSync(root, { recursive: true, encoding: 'utf8' }).sort().map(name => {
    const path = join(root, name)
    return [name, statSync(path).isFile() ? readFileSync(path, 'base64') : null]
  })
}

it('仅聚焦登记项目，区分同名项目和同 ID 任务，保留两个项目各自的当前指针', async () => {
  const url = await serve(a)
  expect(await snapshot(url)).toMatchObject({ projects: [], recent: [], warning: expect.stringContaining('project add') })
  expect(existsSync(registry)).toBe(false)
  await writeTask(a, '甲', TaskStatus.COMPLETED)
  await writeTask(b, '乙', TaskStatus.REVIEWING)
  await writeTask(a, '甲归档', TaskStatus.ARCHIVED, 'old')
  await addProject(a)
  await addProject(b)
  const before = tree(base)
  const { projects, recent, focusId } = await snapshot(url)
  const [first, second] = projects
  expect(first!.id).not.toBe(second!.id)
  expect(focusId).toBe(first!.id)
  expect(first).toMatchObject({ name: '同名', path: a, current: { id: 'shared', title: '甲', stage: 4 } })
  expect(second).toMatchObject({ name: '同名', path: b, current: { id: 'shared', title: '乙', stage: 3 } })
  expect(recent).toMatchObject([{ projectId: first!.id, task: { id: 'old', title: '甲归档' } }])
  for (const [project, taskId, title] of [[first!, 'shared', '甲'], [second!, 'shared', '乙'], [first!, 'old', '甲归档']] as const) {
    const { detail } = await snapshot(url, { projectId: project.id, taskId, file: 'prd.md' })
    expect(detail).toMatchObject({ task: { id: taskId, title }, preview: { content: title } })
  }
  expect(tree(base)).toEqual(before)

  await removeProject(a)
  const removed = await snapshot(url, { projectId: first!.id, file: 'prd.md' }, 403)
  expect(removed.projects).toEqual([second])
  expect(removed.detail).toBeUndefined()
  expect(removed.recent).toEqual([])
  writeFileSync(registry, '{')
  const invalid = await snapshot(url, { projectId: second!.id, file: 'prd.md' }, 503)
  expect(invalid.projects).toEqual([])
  expect(invalid.detail).toBeUndefined()
  expect(invalid.warning).toMatch(/登记表/)
  expect(readFileSync(registry, 'utf8')).toBe('{')
})

it('轮询读取十种状态和独立保存的文档，浏览历史不随指针跳转', async () => {
  await writeTask(a, '当前')
  for (const status of Object.values(TaskStatus)) await writeTask(a, status, status, status)
  await addProject(a)
  const url = await serve()
  const overview = await snapshot(url)
  expect(overview.recent).toHaveLength(8)
  const projectId = overview.projects[0]!.id
  const latest = overview.recent[0]!.task
  await writeTask(a, '独立更新', latest.status, latest.id)
  expect((await snapshot(url)).recent.some(item => item.task.title === '独立更新')).toBe(true)
  const { detail } = await snapshot(url, { projectId })
  expect(detail!.tasks).toHaveLength(11)
  expect(new Set(detail!.tasks.map(t => t.label)).size).toBe(10)
  for (const t of detail!.tasks) expect(t.next).toMatch(/[\u4e00-\u9fa5]/)
  expect(detail!.files).toHaveLength(8)
  expect(detail!.files.filter(f => f.exists).map(f => f.name)).toEqual(['prd.md', 'task.json'])
  const file = 'implement.md'
  const preview = () => snapshot(url, { projectId, file }).then(s => s.detail!)
  expect((await preview()).preview?.error).toMatch(/尚未生成/)
  const path = join(taskDir(a), file)
  writeFileSync(path, '## T01：第一步\n## T02: 第二步\n## 其他标题\n')
  expect((await preview()).steps).toEqual([{ id: 'T01', title: '第一步' }, { id: 'T02', title: '第二步' }])
  writeFileSync(path, '## T01：修改')
  expect((await preview()).preview?.content).toBe('## T01：修改')
  unlinkSync(path)
  expect((await preview()).steps).toEqual([])
  await writeTask(a, '当前', TaskStatus.APPROVED)
  expect((await preview()).task?.status).toBe(TaskStatus.APPROVED)
  await fileTaskStore(a).writeCurrentId(TaskStatus.FAILED)
  expect((await preview()).task?.id).toBe(TaskStatus.FAILED)
  expect((await snapshot(url, { projectId, taskId: 'shared' })).detail?.task?.id).toBe('shared')
  expect(await fileTaskStore(a).readCurrentId()).toBe(TaskStatus.FAILED)
  const changed = await snapshot(url)
  expect(changed.recent.some(item => item.task.id === TaskStatus.FAILED)).toBe(false)
})

it('隔离空闲、项目失联、指针损坏和单项坏记录，保留其余历史', async () => {
  mkdirSync(taskDir(a, '.'), { recursive: true })
  await writeTask(b, '正常')
  await addProject(a)
  await addProject(b)
  const url = await serve()
  const first = (await snapshot(url)).projects[0]!
  expect(first.current).toBeNull()
  expect(first.error).toBeUndefined()
  const state = async () => {
    const data = await snapshot(url, { projectId: first.id })
    expect(data.projects[1]!.current?.title).toBe('正常')
    expect(data.detail!.task).toBeNull()
    return data.projects[0]!.error
  }
  await writeTask(a, '归档', TaskStatus.ARCHIVED, 'old')
  await fileTaskStore(a).writeCurrentId('old')
  expect(await state()).toMatch(/归档/)
  writeFileSync(join(a, '.torch/.current-task'), '../outside')
  expect(await state()).toMatch(/指针/)
  await writeTask(a, '损坏')
  const record = join(taskDir(a), 'task.json')
  const text = readFileSync(record, 'utf8')
  writeFileSync(record, text.replace('"shared"', '"different"'))
  expect(await state()).toMatch(/ID/)
  writeFileSync(record, '{')
  expect(await state()).toMatch(/损坏/)
  const { detail } = await snapshot(url, { projectId: first.id, taskId: 'old', file: 'prd.md' })
  expect(detail!.preview?.content).toBe('归档')
  expect(detail!.tasks).toHaveLength(1)
  renameSync(join(a, '.torch'), join(a, 'removed'))
  expect(await state()).toMatch(/未初始化/)
  renameSync(a, join(base, 'missing'))
  expect(await state()).toMatch(/失联/)
})

it('只预览白名单内普通文件，超限、无效文本和损坏 JSON 局部提示', async () => {
  await writeTask(a, '正常')
  await addProject(a)
  const url = await serve()
  const projectId = (await snapshot(url)).projects[0]!.id
  const read = async (file: string) => (await snapshot(url, { projectId, file })).detail!.preview!
  const file = join(taskDir(a), 'context.json')
  writeFileSync(file, '{"common":[{"file":"../../outside"}]}')
  expect((await read('context.json')).content).toBe(JSON.stringify(JSON.parse(readFileSync(file, 'utf8')), null, 2))
  writeFileSync(file, '{')
  expect((await read('context.json')).error).toMatch(/损坏/)
  writeFileSync(file, Buffer.from([0xff]))
  expect((await read('context.json')).error).toMatch(/UTF-8/)
  writeFileSync(file, Buffer.alloc(1024 * 1024 + 1))
  expect((await read('context.json')).error).toMatch(/上限/)
  writeFileSync(file, '['.repeat(100) + '0,'.repeat(22000) + '0' + ']'.repeat(100))
  expect((await read('context.json')).error).toMatch(/上限/)
  mkdirSync(join(taskDir(a), 'check.md'))
  expect((await read('check.md')).error).toMatch(/普通文件/)
  expect((await read('prd.md')).content).toBe('正常')
  for (const params of [
    { file: 'prd.md' }, { taskId: 'shared' }, { projectId: a }, { projectId, taskId: '../shared' },
    { projectId, file: '../../projects.json' }, { projectId, file: 'other.md' }, { projectId, path: a },
  ] as Record<string, string>[]) {
    const response = await fetch(url + '/api/snapshot?' + new URLSearchParams(params))
    expect(response.status).toBe(400)
  }
})

it('拒绝从项目根、工作区、任务目录、当前指针和文件的符号链接读取', async () => {
  await writeTask(a, '正常')
  await writeTask(b, '禁止读取')
  await addProject(a)
  const url = await serve()
  const projectId = (await snapshot(url)).projects[0]!.id
  for (const name of [
    '.torch/tasks/shared/prd.md', '.torch/tasks/shared/task.json', '.torch/.current-task',
    '.torch/tasks/shared', '.torch/tasks', '.torch', '.',
  ]) {
    const target = join(a, name)
    const outside = join(b, name)
    const backup = join(base, 'backup')
    renameSync(target, backup)
    symlinkSync(outside, target, statSync(outside).isFile() ? 'file' : 'dir')
    const data = await snapshot(url, { projectId, file: 'prd.md' })
    expect(JSON.stringify(data)).not.toContain('禁止读取')
    expect(data.detail?.preview?.content).toBeUndefined()
    expect(data.projects[0]!.error ?? data.detail?.preview?.error).toMatch(/符号链接/)
    unlinkSync(target)
    renameSync(backup, target)
  }
})

it('校验 Host 和来源，拒绝写方法、重复参数及越界地址', async () => {
  const url = await serve()
  const send = (method: string, headers: Record<string, string> = {}, path = '/api/snapshot') =>
    new Promise<number | undefined>((ok, fail) => {
      request(url, { method, path, headers }, response => {
        response.resume()
        ok(response.statusCode)
      }).on('error', fail).end()
    })
  expect(await send('GET', { Origin: url })).toBe(200)
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) expect(await send(method)).toBe(405)
  expect(await send('GET', { Host: 'localhost:' + new URL(url).port })).toBe(403)
  expect(await send('GET', { Origin: 'http://127.0.0.1:1' })).toBe(403)
  expect(await send('GET', { Origin: 'null' })).toBe(403)
  expect(await send('GET', { 'Sec-Fetch-Site': 'cross-site' })).toBe(403)
  expect(await send('GET', { 'Sec-Fetch-Site': 'same-site' })).toBe(403)
  expect(await send('GET', {}, '/../api/snapshot')).toBe(404)
  expect(await send('GET', {}, '/.torch/tasks/shared/task.json')).toBe(404)
  const id = '0'.repeat(64)
  expect(await send('GET', {}, '/api/snapshot?projectId=' + id + '&projectId=' + id)).toBe(400)
  const response = await fetch(url)
  expect(response.headers.get('content-security-policy')).toContain("default-src 'none'")
  expect(response.headers.get('content-security-policy')).not.toContain('unsafe-inline')
  expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
  expect(response.headers.get('access-control-allow-origin')).toBeNull()
})

it('拒绝非法或占用的端口，-C 聚焦失联项目时保留原登记路径', async () => {
  for (const port of ['0', '-1', '65536', '123abc', '1.2', ' ']) {
    await expect(startDashboard({ port })).rejects.toThrow(/端口/)
  }
  await writeTask(a, '原项目')
  await writeTask(b, '另一项目')
  await addProject(a)
  await addProject(b)
  renameSync(a, join(base, 'moved'))
  const url = await serve(a)
  const data = await snapshot(url)
  expect(data.focusId).toBe(data.projects[0]!.id)
  expect(data.projects[0]!.error).toMatch(/失联/)
  symlinkSync(b, a, 'dir')
  const linked = await snapshot(await serve(a))
  expect(linked.focusId).toBe(data.focusId)
  expect(linked.projects[0]!.error).toMatch(/符号链接/)
  const port = new URL(url).port
  const cli = resolve('dist/torch.mjs')
  for (const [value, error] of [['65536', /端口/], [port, /占用/]] as const) {
    expect(() => execFileSync(process.execPath, [cli, 'dashboard', '--port', value], {
      cwd: base, stdio: 'pipe', timeout: 3000,
    })).toThrow(error)
  }
})

// 从临时项目以真实 CLI 启动，等到实际 URL 输出后再发请求。
async function withDashboard(args: string[], check: (url: string) => Promise<void>) {
  const child = spawn(process.execPath, [...args, 'dashboard', '-C', a], { cwd: base })
  const exited = once(child, 'exit')
  let stderr = ''
  child.stderr.on('data', chunk => { stderr += chunk })
  try {
    const first = await Promise.race([once(child.stdout, 'data'), exited])
    const url = String(first[0]).trim()
    expect(url, stderr).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    await check(url)
  } finally {
    child.kill('SIGINT')
    await exited
  }
}

it('源码、构建产物与安装脚本同样可启动，移除旧项目不改动任务或指针', async () => {
  const cli = resolve('dist/torch.mjs')
  const run = (...args: string[]) => execFileSync(process.execPath, [cli, ...args], { cwd: base, encoding: 'utf8' })
  const installed = JSON.parse(run('init', a))
  expect(installed.created.join('\n')).not.toMatch(/index\.html|app\.js|skills\.js|style\.css/)
  await writeTask(a, '新版项目')
  await writeTask(b, '旧项目')
  const store = fileTaskStore(a)
  const dag = parseDag('- DAG 并发上限：1\n## T01：准备\n- 对应验收：AC-01\n- 前置依赖：无')!
  const node = claimDag(dag)[0]!
  doneDag(dag, node.id, node.runId!, '完成', ['report.txt'])
  await store.write({
    ...await store.read('shared'), id: 'archive', version: 2, dag, status: TaskStatus.ARCHIVED,
  })
  const before = tree(b)
  run('project', 'add', b)

  const script = join(a, '.torch/scripts/torch.mjs')
  for (const args of [['--import', import.meta.resolve('tsx'), resolve('src/cli.ts')], [cli], [script]]) {
    await withDashboard(args, async url => {
      const data = await snapshot(url)
      expect(data.projects.map(p => p.current?.title)).toEqual(['新版项目', '旧项目'])
      expect(data.focusId).toBe(data.projects[0]!.id)
      const history = { projectId: data.focusId!, taskId: 'archive' }
      expect((await snapshot(url, history)).detail?.dag).toMatchObject({
        completed: 1, nodes: [{ id: 'T01', label: '已完成', artifacts: ['report.txt'] }],
      })
      const denied = await fetch(url + '/api/snapshot?' + new URLSearchParams({ ...history, file: 'report.txt' }))
      expect(denied.status).toBe(400)
      for (const [file, path] of [['index.html', '/'], ['app.js', '/app.js'], ['skills.js', '/skills.js'], ['style.css', '/style.css']] as const) {
        const response = await fetch(url + path)
        expect(response.status).toBe(200)
        const body = await response.text()
        expect(body).toBe(readFileSync('src/dashboard/web/' + file, 'utf8'))
        if (file === 'index.html') expect(body).toContain('<title>全局工作台 · torch</title>')
      }
      if (args[0] !== script) return
      const projectId = data.projects[1]!.id
      expect((await snapshot(url, { projectId, file: 'prd.md' })).detail?.preview?.content).toBe('旧项目')
      run('project', 'remove', b)
      const revoked = await snapshot(url, { projectId, file: 'prd.md' }, 403)
      expect(revoked.detail).toBeUndefined()
      expect(revoked.projects).toHaveLength(1)
      expect(tree(b)).toEqual(before)
    })
  }
})

import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { claimDag, doneDag, failDag, parseDag, retryDag } from '../../src/core/task/dag.js'
import { DagStatus, ReviewResult, TaskComplexity, TaskStatus } from '../../src/core/task/enums.js'
import { snapshotReader } from '../../src/dashboard/snapshot.js'
import { addProject } from '../../src/storage/project-registry.js'
import { fileTaskStore } from '../../src/storage/task-store.js'

// 直接加载浏览器分发的 ES 模块，用真实快照验证进程节点与连线。
const { taskFlow } = await import(import.meta.resolve('../../src/dashboard/web/app.js'))

let home: string, root: string, projectId: string
let reader: ReturnType<typeof snapshotReader>

function graphTask(id: string, dependencies = ['无', 'T01', 'T01', 'T02,T03']) {
  const now = new Date().toISOString()
  const steps = dependencies.map((parents, i) =>
    '## T0' + (i + 1) + '：' + id + ' 的步骤\n- 对应验收：AC-01\n- 前置依赖：' + parents)
  return {
    version: 2 as const, id, title: id, status: TaskStatus.IMPLEMENTING,
    complexity: TaskComplexity.NORMAL, planRevision: 1, planDigest: 'a'.repeat(64),
    approval: { approved: true, revision: 1, approvedAt: now },
    review: { result: null, round: 0 }, createdAt: now, updatedAt: now,
    dag: parseDag(['- DAG 并发上限：2', ...steps].join('\n'))!,
  }
}

beforeEach(async () => {
  home = mkdtempSync(join(realpathSync(tmpdir()), 'torch-dashboard-dag-'))
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  root = join(home, 'project')
  const store = fileTaskStore(root)
  await store.write(graphTask('current'))
  await store.writeCurrentId('current')
  await addProject(root)
  reader = snapshotReader()
  projectId = (await reader(new URLSearchParams())).data.projects[0]!.id
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true })
})

async function snapshot(params: Record<string, string> = {}) {
  const { data, status } = await reader(new URLSearchParams({ projectId, ...params }))
  expect(status).toBe(200)
  return data
}

async function flow(taskId?: string) {
  const { detail } = await snapshot(taskId ? { taskId } : {})
  return taskFlow(detail!.task, detail!.dag)
}

it('无图历史任务只连接六个阶段，计划中的步骤不产生进度', async () => {
  const { dag, ...legacy } = graphTask('legacy')
  await fileTaskStore(root).write({ ...legacy, version: 1 })
  writeFileSync(join(root, '.torch/tasks/legacy/implement.md'), '## T01：回归验证')
  expect((await snapshot({ taskId: 'legacy' })).detail!.steps).toEqual([{ id: 'T01', title: '回归验证' }])
  expect(await flow('legacy')).toMatchObject({
    done: 2, running: 0, current: { id: 'stage-2', tone: 'active' },
    layers: [
      [{ title: '需求规划', parents: [], file: 'prd.md' }],
      [{ title: '计划批准', parents: ['stage-0'], file: 'implement.md' }],
      [{ title: '开始实施', parents: ['stage-1'], file: 'execution.md' }],
      [{ title: '独立验收', parents: ['stage-2'], file: 'check.md' }],
      [{ title: '任务完成', parents: ['stage-3'], file: 'task.json' }],
      [{ title: '归档', parents: ['stage-4'], file: 'task.json' }],
    ],
  })
})

it('历史图连接全部根和不同层的叶，保留跨层依赖，优先跟随失败与运行中的步骤', async () => {
  const task = graphTask('history', ['无', '无', 'T01', 'T01,T03'])
  const { dag } = task
  const save = () => fileTaskStore(root).write(task)
  const first = claimDag(dag, ['T01'])[0]!
  doneDag(dag, first.id, first.runId!, '完成')
  const third = claimDag(dag, ['T03'])[0]!
  await save()
  expect(await flow('history')).toMatchObject({
    done: 4, running: 1, jumps: 2, current: { id: 'T03', runId: third.runId },
    layers: [
      [{ id: 'stage-0' }], [{ id: 'stage-1' }], [{ id: 'stage-2', label: '已启动' }],
      [{ id: 'T01', parents: ['stage-2'], tone: 'done' }, { id: 'T02', parents: ['stage-2'], tone: 'ready' }],
      [{ id: 'T03', parents: ['T01'], tone: 'active' }],
      [{ id: 'T04', parents: ['T01', 'T03'], tone: 'idle' }],
      [{ id: 'stage-3', parents: ['T02', 'T04'] }], [{ id: 'stage-4' }], [{ id: 'stage-5' }],
    ],
  })
  claimDag(dag, ['T02'])
  await save()
  expect(await flow('history')).toMatchObject({ running: 2, current: { id: 'T02' } })
  failDag(dag, 'T03', third.runId!, '编译失败')
  await save()
  const failed = await flow('history')
  expect(failed).toMatchObject({ running: 1, current: { id: 'T03', tone: 'error', reason: '编译失败' } })
  expect(failed.nodes).toContainEqual(expect.objectContaining({ id: 'T04', tone: 'waiting', label: '受阻' }))
  retryDag(dag, 'T03', third.runId!)
  await save()
  expect(await flow('history')).toMatchObject({ running: 1, current: { id: 'T02' } })
  expect(await flow()).toMatchObject({ done: 3, running: 0, current: { id: 'T01', tone: 'ready' } })
})

it('回归验证完成后独立验收仍待开始，正式验收通过也不等于任务完成', async () => {
  const task = graphTask('current', ['无'])
  task.dag.nodes[0]!.title = '回归验证'
  const store = fileTaskStore(root)
  await store.write({ ...task, status: TaskStatus.APPROVED })
  expect(await flow()).toMatchObject({ done: 2, running: 0, current: { id: 'stage-1' } })
  const step = claimDag(task.dag)[0]!
  doneDag(task.dag, step.id, step.runId!, '回归成功', ['日志.txt'])
  await store.write(task)
  const before = await flow()
  expect(before.done).toBe(4)
  expect(before.nodes[3]).toMatchObject({
    title: '回归验证', file: 'execution.md', tone: 'done', summary: '回归成功', artifacts: ['日志.txt'],
  })
  expect(before.nodes[4]).toMatchObject({ title: '独立验收', file: 'check.md', tone: 'idle' })
  await store.write({ ...task, status: TaskStatus.REVIEWING, review: { round: 1, result: null } })
  expect(await flow()).toMatchObject({ done: 4, current: { id: 'stage-3', tone: 'active' } })
  const review = { round: 1, result: ReviewResult.PASS }
  await store.write({ ...task, status: TaskStatus.PASSED, review })
  expect(await flow()).toMatchObject({ done: 5, current: { id: 'stage-3', tone: 'done' } })
  await store.write({ ...task, status: TaskStatus.COMPLETED, review })
  expect(await flow()).toMatchObject({ done: 6, current: { id: 'stage-4' } })
})

it('只展开所选的冻结图，不把历史、项目或旧计划中的同编号步骤混入图中', async () => {
  const store = fileTaskStore(root)
  await store.write(graphTask('history'))
  const { dag, ...old } = graphTask('legacy')
  await store.write({ ...old, version: 1 })
  for (const id of ['current', 'legacy']) {
    writeFileSync(join(root, '.torch/tasks', id, 'implement.md'), '## T01：文档中的步骤')
  }
  const overview = (await reader(new URLSearchParams())).data
  expect(overview.recent).toHaveLength(2)
  expect(JSON.stringify(overview)).not.toContain('"dag"')
  const { detail, projects } = await snapshot({ file: 'implement.md' })
  expect(projects[0]!.current).not.toHaveProperty('dag')
  expect(detail!.task).not.toHaveProperty('dag')
  for (const item of detail!.tasks) expect(item).not.toHaveProperty('dag')
  expect(detail!.steps).toEqual([])
  expect(detail!.preview?.content).toBe('## T01：文档中的步骤')
  expect(detail!.dag!.nodes[0]!.title).toBe('current 的步骤')
  const history = async () => (await snapshot({ taskId: 'history' })).detail!.dag!
  expect((await history()).nodes[0]!.title).toBe('history 的步骤')
  await store.writeCurrentId('legacy')
  expect((await snapshot()).detail).toMatchObject({ steps: [{ id: 'T01', title: '文档中的步骤' }] })
  expect((await snapshot()).detail).not.toHaveProperty('dag')
  expect((await history()).nodes).toHaveLength(dag.nodes.length)
  const running = graphTask('history')
  const { runId } = claimDag(running.dag)[0]!
  await store.write(running)
  expect((await history()).nodes[0]).toMatchObject({ label: '运行中', runId })
  await store.writeCurrentId('history')
  expect((await snapshot()).detail!.dag).toEqual(await history())
  expect((await snapshot({ taskId: 'legacy' })).detail).not.toHaveProperty('dag')
})

it('快照反映并行、失败阻塞、重新加载和重试，产物保持原文且不扩展文件清单', async () => {
  const task = graphTask('current')
  const { dag } = task
  const save = () => fileTaskStore(root).write(task)
  const graph = async () => (await snapshot()).detail!.dag!
  expect(await graph()).toMatchObject({
    ready: ['T01'], completed: 0, layers: [['T01'], ['T02', 'T03'], ['T04']],
    maxParallel: 2, available: 2,
  })
  const artifacts = ['../../outside.txt', '<img src=x onerror=alert(1)>']
  const first = claimDag(dag)[0]!
  doneDag(dag, first.id, first.runId!, '完成 <script>', artifacts)
  await save()
  expect(await graph()).toMatchObject({ ready: ['T02', 'T03'], completed: 1 })
  const batch = claimDag(dag)
  await save()
  expect(await graph()).toMatchObject({ ready: [], available: 0 })
  failDag(dag, 'T02', batch[0]!.runId!, '编译失败')
  await save()
  reader = snapshotReader()
  const { detail } = await snapshot()
  expect(detail!.files).toHaveLength(8)
  expect(detail!.files.map(f => f.name)).not.toContain(artifacts[0])
  expect(detail!.dag!.nodes).toMatchObject([
    { id: 'T01', label: '已完成', artifacts, summary: '完成 <script>' },
    { id: 'T02', label: '失败', attempt: 1, reason: '编译失败', finishedAt: expect.any(String) },
    { id: 'T03', label: '运行中', runId: batch[1]!.runId, startedAt: expect.any(String) },
    { id: 'T04', label: '受阻', dependsOn: ['T02', 'T03'], level: 2, waitingReason: expect.stringContaining('T02') },
  ])
  retryDag(dag, 'T02', batch[0]!.runId!)
  await save()
  expect((await graph()).nodes[1]).toMatchObject({ label: '依赖就绪', reason: '编译失败' })
  const next = claimDag(dag)[0]!
  doneDag(dag, next.id, next.runId!, '已修复')
  await save()
  expect((await graph()).nodes[1]).toMatchObject({ status: DagStatus.SUCCEEDED, attempt: 2, reason: null })
  expect((await graph()).nodes[3]).toMatchObject({ label: '等待中', waitingReason: expect.stringContaining('T03') })
  doneDag(dag, 'T03', batch[1]!.runId!, '完成')
  await save()
  expect(await graph()).toMatchObject({ completed: 3, ready: ['T04'], available: 2 })
})

it('坏图和超限记录不会残留上次的图或阻止查看其他任务', async () => {
  const bad = graphTask('current')
  bad.dag.nodes[0]!.dependsOn.push('T04')
  await fileTaskStore(root).write(graphTask('history'))
  expect((await snapshot()).detail!.dag).toBeDefined()
  const file = join(root, '.torch/tasks/current/task.json')
  for (const text of [JSON.stringify(bad), ' '.repeat(65537)]) {
    writeFileSync(file, text)
    const data = await snapshot()
    expect(data.projects[0]!.error).toMatch(/损坏|读取上限/)
    expect(data.detail!.task).toBeNull()
    expect(data.detail).not.toHaveProperty('dag')
    expect((await snapshot({ taskId: 'history' })).detail!.dag!.nodes[0]!.title).toBe('history 的步骤')
    expect(readFileSync(file, 'utf8')).toBe(text)
  }
})

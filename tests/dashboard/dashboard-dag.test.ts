import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { claimDag, doneDag, failDag, parseDag, retryDag } from '../../src/core/task/dag.js'
import { DagStatus, TaskComplexity, TaskStatus } from '../../src/core/task/enums.js'
import { snapshotReader } from '../../src/dashboard/snapshot.js'
import { addProject } from '../../src/storage/project-registry.js'
import { fileTaskStore } from '../../src/storage/task-store.js'

let home: string, root: string, projectId: string
let reader: ReturnType<typeof snapshotReader>

function graphTask(id: string) {
  const now = new Date().toISOString()
  const steps = ['无', 'T01', 'T01', 'T02,T03'].map((parents, i) =>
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

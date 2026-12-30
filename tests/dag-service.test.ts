import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DagStatus, ReviewResult, TaskStatus } from '../src/core/task/enums.js'
import { TaskService } from '../src/core/task/service.js'
import { fileTaskStore } from '../src/storage/task-store.js'

const cli = resolve('dist/devrelay.mjs')
const prd = ['01', '02', '03', '04'].map(id => `- AC-${id}：目标${id}`).join('\n')
const plan = '- DAG 并发上限：2\n' + ['无', 'T01', 'T01', 'T02、T03'].map((deps, i) => `
## T0${i + 1}：步骤${i + 1}
- 对应验收：AC-0${i + 1}
- 修改范围：src/${i}
- 前置依赖：${deps}
- 验证方式：npm test
`).join('\n')

let home: string
let project: string
let service: TaskService

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'devrelay-dag-'))
  project = join(home, '隔离 项目')
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  service = new TaskService(fileTaskStore(project))
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(home, { recursive: true, force: true })
})

async function command(...args: string[]) {
  const { stdout } = await promisify(execFile)(process.execPath, [cli, ...args, '-C', project], { cwd: home })
  return JSON.parse(stdout)
}

const dag = (...args: string[]) => command('task', 'dag', ...args)
const record = (dir: string) => readFile(join(dir, 'task.json'), 'utf8')

async function prepare(switchCurrent = false) {
  const { id } = await service.create('并行任务', undefined, switchCurrent)
  const dir = join(project, '.devrelay/tasks', id)
  await writeFile(join(dir, 'prd.md'), prd)
  await writeFile(join(dir, 'implement.md'), plan)
  return { id, dir }
}

async function start() {
  const submitted = await service.transition(TaskStatus.PENDING_APPROVAL)
  await service.transition(TaskStatus.APPROVED)
  await service.transition(TaskStatus.IMPLEMENTING)
  return submitted.planDigest!
}

it('普通计划保留旧摘要、自然语言依赖和 v1，未启用时明确提示', async () => {
  const { id, dir } = await prepare()
  const legacy = plan.slice(plan.indexOf('## T01')).replace('前置依赖：无', '前置依赖：需求明确后')
  await writeFile(join(dir, 'implement.md'), legacy)
  const context = await readFile(join(dir, 'context.json'), 'utf8')
  const digest = createHash('sha256').update(JSON.stringify([id, 1, prd, legacy, null, context])).digest('hex')
  expect(await start()).toBe(digest)
  const task = await service.current()
  expect(task?.version).toBe(1)
  expect(task).not.toHaveProperty('dag')
  await expect(dag('status')).rejects.toThrow('未启用 DAG')
  await expect(service.claimDag(digest)).rejects.toThrow('未启用 DAG')
})

it('提交拒绝非法和过大的图，冻结后复核定义与批准，材料漂移仍允许重规划', async () => {
  const { dir } = await prepare()
  const file = join(dir, 'implement.md')
  const original = await record(dir)
  for (const invalid of [
    plan.replace('上限：2', '上限：0'),
    plan.replace('T02：', 'T01：'),
    plan.replace('- 前置依赖：无', ''),
    plan.replace('依赖：无', '依赖：T04'),
    plan.replace('步骤1', '字'.repeat(22000)),
  ]) {
    await writeFile(file, invalid)
    await expect(service.transition(TaskStatus.PENDING_APPROVAL)).rejects.toThrow()
    expect(await record(dir)).toBe(original)
  }
  await writeFile(file, plan)
  const frozen = await service.transition(TaskStatus.PENDING_APPROVAL)
  const digest = frozen.planDigest!
  expect(frozen.version).toBe(2)
  expect(frozen.dag?.maxParallel).toBe(2)
  await expect(service.claimDag(digest)).rejects.toThrow('实施阶段')
  const path = join(dir, 'task.json')
  const pending = await record(dir)
  const altered = JSON.stringify({ ...frozen, dag: { ...frozen.dag, maxParallel: 3 } })
  await writeFile(path, altered)
  await expect(service.transition(TaskStatus.APPROVED)).rejects.toThrow('replan')
  expect(await record(dir)).toBe(altered)
  await writeFile(path, pending)
  await service.transition(TaskStatus.APPROVED)
  await expect(service.claimDag(digest)).rejects.toThrow('实施阶段')
  const started = await service.transition(TaskStatus.IMPLEMENTING)
  const running = await record(dir)
  const oversized = running.padEnd(65537)
  await writeFile(path, oversized)
  await expect(service.claimDag(digest)).rejects.toThrow('64 KiB')
  expect(await record(dir)).toBe(oversized)
  const broken = Buffer.from(running)
  broken[broken.indexOf('并行任务')] = 0xff
  await writeFile(path, broken)
  await expect(service.claimDag(digest)).rejects.toThrow()
  expect(await readFile(path)).toEqual(broken)
  await writeFile(path, JSON.stringify({ ...started, approval: { ...started.approval, revision: 2 } }))
  await expect(service.claimDag(digest)).rejects.toThrow('批准')
  await writeFile(path, running)
  const old = (await service.claimDag(digest))[0]!
  const claimed = await record(dir)
  await writeFile(file, plan + '需求变更')
  await expect(service.doneDag(old.id, old.runId!, '过期')).rejects.toThrow('replan')
  expect(await record(dir)).toBe(claimed)
  const next = await service.transition(TaskStatus.PLANNING)
  expect(next).toMatchObject({ version: 1, planRevision: 2, approval: { approved: false } })
  expect(next).not.toHaveProperty('dag')
  expect(next).not.toHaveProperty('planDigest')
  const nextDigest = await start()
  await expect(service.claimDag(digest)).rejects.toThrow('--expect')
  const fresh = (await service.claimDag(nextDigest))[0]!
  expect(fresh).toMatchObject({ id: old.id, attempt: 1 })
  expect(fresh.runId).not.toBe(old.runId)
  await expect(service.failDag(old.id, old.runId!, '迟到')).rejects.toThrow('runId')
})

it('多进程竞争认领和并发回报不丢更新，空批不写，合流前须等两支成功', async () => {
  const { dir, id } = await prepare()
  const digest = await start()
  expect(await command('status')).toEqual({
    state: 'active', current: { version: 2, id, title: '并行任务', status: TaskStatus.IMPLEMENTING },
  })
  expect(await dag('status')).toMatchObject({
    id, status: TaskStatus.IMPLEMENTING, planRevision: 1, planDigest: digest,
    available: 2, ready: ['T01'], layers: [['T01'], ['T02', 'T03'], ['T04']],
  })
  const claim = (...args: string[]) => dag('claim', ...args, '--expect', digest)
  await expect(dag('claim')).rejects.toThrow('--expect')
  await expect(claim('--limit', '1.5')).rejects.toThrow('--limit')
  const compete = () => Promise.all(Array.from({ length: 5 }, () => claim('--limit', '1')))
  const first = (await compete()).flat()
  expect(first).toMatchObject([{ id: 'T01', attempt: 1, status: DagStatus.RUNNING }])
  const before = await stat(join(dir, 'task.json'))
  expect(await claim()).toEqual([])
  expect((await stat(join(dir, 'task.json'))).ino).toBe(before.ino)
  await expect(dag('done', 'T01', '--summary', '无标识')).rejects.toThrow('--run')
  const done = await dag('done', 'T01', '--run', first[0].runId, '--summary', '基础完成',
    '--artifact', 'src/a.ts', '--artifact', '<示例>')
  expect(done.artifacts).toEqual(['src/a.ts', '<示例>'])
  const branch = await record(dir)
  for (const ids of [['T02', 'T04'], ['T02', 'T03', '--limit', '1'], ['T02', 'T02']]) {
    await expect(claim(...ids)).rejects.toThrow()
    expect(await record(dir)).toBe(branch)
  }
  const nodes = (await compete()).flat()
  expect(nodes.map(node => node.id).sort()).toEqual(['T02', 'T03'])
  expect(new Set(nodes.map(node => node.runId)).size).toBe(2)
  expect((await dag('status')).available).toBe(0)
  await expect(claim('T04')).rejects.toThrow()
  await Promise.all(nodes.map(node => dag('done', node.id, '--run', node.runId, '--summary', '完成' + node.id)))
  const view = await dag('status')
  expect(view.ready).toEqual(['T04'])
  expect(view.nodes.slice(1, 3)).toMatchObject([
    { status: DagStatus.SUCCEEDED, summary: '完成T02' }, { status: DagStatus.SUCCEEDED, summary: '完成T03' },
  ])
  expect(await claim('T04')).toMatchObject([{ id: 'T04', attempt: 1 }])
  expect((await readdir(dir)).filter(name => name.endsWith('.tmp'))).toEqual([])
}, 20000)

it('跨进程恢复、任务切换、失败重试均要求当前 runId，失败不妨碍独立分支', async () => {
  const { id, dir } = await prepare()
  const digest = await start()
  const [old] = await dag('claim', '--expect', digest)
  const second = await prepare(true)
  const other = await start()
  const [current] = await dag('claim', '--expect', other)
  const prior = await record(second.dir)
  await expect(dag('done', 'T01', '--run', old.runId, '--summary', '跨任务')).rejects.toThrow('runId')
  await expect(dag('claim', '--expect', digest)).rejects.toThrow('--expect')
  expect(await record(second.dir)).toBe(prior)
  await command('task', 'use', id)
  expect(await dag('claim', '--expect', digest)).toEqual([])
  await expect(dag('recover', 'T01', '--run', current.runId, '--reason', '错误尝试')).rejects.toThrow()
  expect(await dag('recover', 'T01', '--run', old.runId, '--reason', '执行者已停止'))
    .toMatchObject({ status: DagStatus.FAILED, reason: '执行者已停止', attempt: 1 })
  await dag('retry', 'T01', '--run', old.runId)
  const [fresh] = await dag('claim', '--expect', digest)
  expect(fresh.attempt).toBe(2)
  expect(fresh.runId).not.toBe(old.runId)
  const before = await record(dir)
  await expect(dag('done', 'T01', '--run', old.runId, '--summary', '迟到')).rejects.toThrow('runId')
  await expect(service.doneDag('T01', fresh.runId, '字'.repeat(22000))).rejects.toThrow('64 KiB')
  expect(await record(dir)).toBe(before)
  await service.doneDag('T01', fresh.runId, '通过')
  await expect(service.doneDag('T01', fresh.runId, '重复')).rejects.toThrow('runId')
  const left = (await service.claimDag(digest, ['T02']))[0]!
  await dag('fail', 'T02', '--run', left.runId!, '--reason', '验证失败')
  const status = await service.dagStatus()
  expect(status.nodes[3]!.waitingReason).toContain('T02')
  expect(status.ready).toEqual(['T03'])
  const right = (await service.claimDag(digest))[0]!
  const completed = await service.doneDag(right.id, right.runId!, '独立成果')
  await service.retryDag(left.id, left.runId!)
  expect((await service.current())?.dag?.nodes[2]).toEqual(completed)
  expect((await service.claimDag(digest)).map(node => node.id)).toEqual(['T02'])
}, 15000)

it('仅接受本轮完整 FAIL 证据，返工关联步骤及下游，BLOCKED 补证保留成功节点', async () => {
  const { dir } = await prepare()
  const digest = await start()
  const execution = join(dir, 'execution.md')
  const check = join(dir, 'check.md')
  const completeBatch = async (expected: string[]) => {
    const nodes = await service.claimDag(digest)
    expect(nodes.map(node => node.id)).toEqual(expected)
    for (const node of nodes) await service.doneDag(node.id, node.runId!, '已验证', [node.id + '.txt'])
  }
  await writeFile(execution, '## v1 第 1 轮\n提前记录')
  await expect(service.transition(TaskStatus.REVIEWING)).rejects.toThrow('全部节点成功')
  await completeBatch(['T01'])
  await completeBatch(['T02', 'T03'])
  await completeBatch(['T04'])
  await writeFile(execution, '## v1 第 1 轮\n')
  await expect(service.transition(TaskStatus.REVIEWING)).rejects.toThrow('execution.md')
  await writeFile(execution, '## v1 第 1 轮\n所有步骤已执行')
  const review = await service.transition(TaskStatus.REVIEWING)
  const before = await record(dir)
  const failure = `## v1 第 1 轮
结论：FAIL
| AC-01 | PASS | 单测通过 |
| AC-02 | FAIL | 左分支缺少结果 |
| AC-03 | PASS | 右分支成功 |
| AC-04 | PASS | 合流成功 |`
  for (const invalid of [
    '', failure.replace('v1', 'v2'), failure.replace('1 轮', '2 轮'),
    failure.replaceAll('FAIL', 'PASS') + '\n' + failure,
    failure + '\n  结论：FAIL', failure.replace('左分支缺少结果', ''),
    failure.replace('AC-02', 'AC-01'), failure.replace('AC-04', 'AC-05'),
    failure.replace('| FAIL |', '| PASS |'), failure.replace('| PASS |', '| 非法 |'),
    failure.slice(0, failure.indexOf('| AC-04')), failure + '\n## v1 第 2 轮\n结论：FAIL',
  ]) {
    await writeFile(check, invalid)
    await expect(service.transition(TaskStatus.FAILED)).rejects.toThrow('check.md')
    expect(await record(dir)).toBe(before)
  }
  await writeFile(check, failure)
  const failed = await command('task', 'fail')
  expect(failed.review).toEqual({ result: ReviewResult.FAIL, round: 1 })
  const nodes = failed.dag.nodes
  expect(nodes[0]).toEqual(review.dag!.nodes[0])
  expect(nodes[2]).toEqual(review.dag!.nodes[2])
  expect(nodes[1]).toMatchObject({ status: DagStatus.PENDING, attempt: 1 })
  expect(nodes[3]).toMatchObject({ status: DagStatus.PENDING, attempt: 1 })
  await expect(service.claimDag(digest)).rejects.toThrow('实施阶段')
  await service.transition(TaskStatus.IMPLEMENTING)
  await completeBatch(['T02'])
  await completeBatch(['T04'])
  await expect(service.transition(TaskStatus.REVIEWING)).rejects.toThrow('execution.md')
  await writeFile(execution, '\n## v1 第 2 轮\n修复左分支，复验合流', { flag: 'a' })
  const second = await service.transition(TaskStatus.REVIEWING)
  expect(second.dag!.nodes.map(node => node.attempt)).toEqual([1, 2, 1, 2])
  await expect(service.transition(TaskStatus.FAILED)).rejects.toThrow('check.md')
  const blocked = await service.transition(TaskStatus.BLOCKED)
  expect(blocked.dag).toEqual(second.dag)
  await expect(service.transition(TaskStatus.REVIEWING)).rejects.toThrow('execution.md')
  await writeFile(execution, '\n## v1 第 3 轮\n补齐证据', { flag: 'a' })
  expect((await service.transition(TaskStatus.REVIEWING)).dag).toEqual(second.dag)
  await expect(service.transition(TaskStatus.PASSED)).rejects.toThrow('check.md')
  const passed = failure.replace('1 轮', '3 轮').replaceAll('FAIL', 'PASS').replace('左分支缺少结果', '左分支成功')
  await writeFile(check, failure + '\n' + passed)
  await service.transition(TaskStatus.PASSED)
  await writeFile(check, passed.replace('左分支成功', ''))
  await expect(service.transition(TaskStatus.COMPLETED)).rejects.toThrow('check.md')
  await writeFile(check, passed)
  await service.transition(TaskStatus.COMPLETED)
  const archived = await service.transition(TaskStatus.ARCHIVED)
  expect(archived.dag).toEqual(second.dag)
  expect(await service.current()).toBeNull()
  await expect(service.use(archived.id)).rejects.toThrow('归档')
})

it('项目锁覆盖创建和切换，等待超时不删现有锁，错误释放自有锁，读取不加锁', async () => {
  const results = await Promise.allSettled(['甲', '乙', '丙'].map(name => command('task', 'create', name)))
  expect(results.filter(item => item.status === 'fulfilled')).toHaveLength(1)
  const tasks = await service.list()
  expect(tasks).toHaveLength(1)
  const { id, dir } = await prepare(true)
  const digest = await start()
  const path = join(project, '.devrelay/.task.lock')
  await expect(service.claimDag(digest, ['T04'])).rejects.toThrow()
  await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' })
  const store = fileTaskStore(project)
  await store.withLock(async () => {
    await unlink(path)
    await writeFile(path, '另一进程')
  })
  const original = await record(dir)
  expect((await dag('status')).id).toBe(id)
  const attempts = await Promise.allSettled([
    service.use(tasks[0]!.id), service.claimDag(digest), service.transition(TaskStatus.PLANNING),
    service.create('禁止切换', undefined, true),
  ])
  for (const result of attempts) {
    expect(result.status).toBe('rejected')
    if (result.status === 'rejected') expect(result.reason.message).toContain('任务写入忙')
  }
  expect(await readFile(path, 'utf8')).toBe('另一进程')
  expect(await store.readCurrentId()).toBe(id)
  expect(await record(dir)).toBe(original)
  expect(await service.list()).toHaveLength(2)
}, 10000)

import { describe, expect, it } from 'vitest'
import {
  assertDagCapacity, assertDagMatches, claimDag, DAG_MAX_BYTES, dagView, doneDag,
  failDag, parseDag, reopenDag, retryDag, type Dag,
} from '../../src/core/task/dag.js'
import { DagStatus, TaskComplexity, TaskStatus } from '../../src/core/task/enums.js'
import { taskSchema, taskSummary, type Task } from '../../src/core/task/schema.js'

const flag = '- DAG 并发上限：2'
function step(num: string, dependsOn = '无') {
  return `## T${num}：步骤 ${num}\n- 对应验收：AC-${num}\n- 前置依赖：${dependsOn}`
}
const diamond = [flag, step('01'), step('02', 'T01'), step('03', 'T01'), step('04', 'T02、T03')].join('\n')

function task(dag: Dag): Task {
  const now = new Date().toISOString()
  return {
    version: 2, id: 'demo', title: '示例', status: TaskStatus.IMPLEMENTING, complexity: TaskComplexity.NORMAL,
    planRevision: 1, planDigest: '0'.repeat(64), approval: { approved: true, revision: 1, approvedAt: now },
    review: { result: null, round: 0 }, createdAt: now, updatedAt: now, dag,
  }
}

describe('开关与计划定义', () => {
  it('不从标题、说明、其他上限字段或旧的自由文本依赖猜测启用', () => {
    const text = ['# DAG 任务编排', 'DAG 并发调度应保留顺序', '- API 并发上限：5', '- HTTP 并发上限：2',
      `示例 ${flag}`, '## T01：DAG 并发上限', '- 前置依赖：与 T02 一起讨论，实际以批准为准']
    expect(parseDag(text.join('\n'))).toBeUndefined()
    expect(parseDag('## T01：无依赖字段')).toBeUndefined()
  })

  it.each(['', '0', '-1', '1.5', '1e2', '9007199254740992', '1 名', 'N'])('拒绝非法上限 %j', value => {
    expect(() => parseDag(diamond.replace(flag, '- DAG 并发上限：' + value))).toThrow('上限')
  })

  it.each(['- dag 并发上限：2', '- DAG 并发上限:2', '- DAG并发上限：2', 'DAG 并发上限：2',
    '- DAG 并发上限', '- DAG 并发上限 2', flag + '\n' + flag])('拒绝错误声明 %j', line => {
    expect(() => parseDag(diamond.replace(flag, line))).toThrow('上限')
  })

  it('开关必须在首步之前且必须有步骤', () => {
    expect(() => parseDag(step('01') + '\n' + flag)).toThrow('上限')
    expect(() => parseDag(flag)).toThrow('上限')
  })

  it.each(['', '- 前置依赖：', '- 前置依赖：无\n- 前置依赖：T02', '- 前置依赖：T02,',
    '- 前置依赖：T02 T03', '- 前置依赖：无，T03', '- 前置依赖：T02 或 T03'])('拒绝非法依赖字段 %j', value => {
    expect(() => parseDag(diamond.replace('- 前置依赖：无', value))).toThrow('前置依赖')
  })

  it.each([
    [step('01') + '\n' + step('01'), '编号重复'],
    [step('01') + '\n' + step('02', 'T01,T01'), '依赖重复'],
    [step('01', 'T01'), '自身'],
    [step('01', 'T02'), '未知'],
    [step('01') + '\n' + step('02', 'T03') + '\n' + step('03', 'T02,T01'), '环'],
  ])('拒绝非法图 %s', (steps, error) => {
    expect(() => parseDag(flag + '\n' + steps)).toThrow(error)
  })

  it('支持前向引用、中英文分隔和 CRLF，同层顺序不受前置遍历顺序影响', () => {
    const dag = parseDag([flag, step('04', 'T03，T02, T01'), step('03', 'T01'), step('01'), step('02')].join('\r\n'))!
    expect(dag.nodes[0]).toMatchObject({ id: 'T04', title: '步骤 04', criteria: ['AC-04'], dependsOn: ['T03', 'T02', 'T01'] })
    expect(dagView(dag)).toMatchObject({ ready: ['T01', 'T02'], layers: [['T01', 'T02'], ['T03'], ['T04']] })
    expect(dagView(dag).nodes.map(node => node.level)).toEqual([2, 1, 0, 0])
  })

  it('冻结顺序、上限、标题、依赖与验收项，允许执行进度变化', () => {
    const dag = parseDag(diamond)!
    claimDag(dag)
    assertDagMatches(dag, parseDag(diamond))
    for (const text of [diamond.replace(flag, ''), diamond.replace(flag, '- DAG 并发上限：3'),
      diamond.replace('步骤 01', '调整'), diamond.replace('T02、T03', 'T03、T02'), diamond.replace('AC-03', 'AC-05')]) {
      expect(() => assertDagMatches(dag, parseDag(text))).toThrow('不一致')
    }
    expect(() => assertDagMatches(dag, { ...dag, nodes: [...dag.nodes].reverse() })).toThrow('不一致')
  })
})

describe('节点调度与返工', () => {
  it('按顺序和名额选择，指定批次要么全部认领要么保持原样', () => {
    const dag = parseDag([flag, step('03'), step('01'), step('02'), step('04', 'T01')].join('\n'))!
    const before = structuredClone(dag)
    for (const ids of [['T03', 'T01', 'T02'], ['T01', 'T01'], ['T01', 'T99'], ['T01', 'T04']]) {
      expect(() => claimDag(dag, ids)).toThrow()
    }
    expect(() => claimDag(dag, ['T01', 'T02'], 1)).toThrow()
    expect(() => claimDag(dag, [], 0)).toThrow()
    expect(dag).toEqual(before)
    expect(claimDag(dag, [], 1).map(node => node.id)).toEqual(['T03'])
    expect(claimDag(dag).map(node => node.id)).toEqual(['T01'])
    expect(dagView(dag).nodes[2]?.waitingReason).toContain('空闲名额')
    expect(claimDag(dag)).toEqual([])
    expect(claimDag(before, ['T02', 'T03']).map(node => node.id)).toEqual(['T03', 'T02'])
  })

  it('菱形图失败阻断全部下游，旧尝试不再生效，独立分支保留结果', () => {
    let dag = parseDag(diamond)!
    expect(dagView(dag)).toMatchObject({ ready: ['T01'], available: 2 })
    const first = claimDag(dag)[0]!.runId!
    failDag(dag, 'T01', first, '已停止旧执行者')
    expect(dagView(dag).nodes[3]).toMatchObject({ blocked: true, waitingReason: expect.stringContaining('T01') })
    expect(claimDag(dag)).toEqual([])
    retryDag(dag, 'T01', first)
    expect(() => retryDag(dag, 'T01', first)).toThrow()
    const next = claimDag(dag)[0]!
    expect(next).toMatchObject({ attempt: 2, reason: null, finishedAt: null })
    expect(next.runId).not.toBe(first)
    expect(() => doneDag(dag, 'T01', first, '迟到')).toThrow()
    doneDag(dag, 'T01', next.runId!, '已完成')
    const [left, right] = claimDag(dag)
    expect([left!.id, right!.id]).toEqual(['T02', 'T03'])
    dag = taskSchema.parse(JSON.parse(JSON.stringify(task(dag)))).dag!
    expect(claimDag(dag)).toHaveLength(0)
    expect(() => failDag(dag, 'T02', right!.runId!, '串线')).toThrow()
    expect(() => failDag(dag, 'T02', left!.runId!, ' ')).toThrow()
    failDag(dag, 'T02', left!.runId!, '测试失败')
    expect(() => doneDag(dag, 'T03', right!.runId!, '成功', [' '])).toThrow()
    expect(() => doneDag(dag, 'T03', right!.runId!, ' ')).toThrow()
    doneDag(dag, 'T03', right!.runId!, ' 成功 ', ['<b>仅文本</b>'])
    expect(() => retryDag(dag, 'T03', right!.runId!)).toThrow()
    expect(() => doneDag(dag, 'T03', right!.runId!, '重复')).toThrow()
    retryDag(dag, 'T02', left!.runId!)
    expect(dagView(dag).ready).toEqual(['T02'])
    const second = claimDag(dag)[0]!
    expect(dagView(dag).nodes[3]?.waitingReason).toContain('T02')
    doneDag(dag, second.id, second.runId!, '已修复')
    expect(dag.nodes[2]).toMatchObject({ attempt: 1, summary: '成功', artifacts: ['<b>仅文本</b>'] })
    expect(dagView(dag).ready).toEqual(['T04'])
  })

  it('返工按失败 AC 和传递依赖重开，顺序靠前的下游也要复验', () => {
    const dag = parseDag([flag, step('05', 'T04'), diamond.slice(flag.length)].join('\n'))!
    while (dagView(dag).ready.length) {
      for (const node of claimDag(dag)) doneDag(dag, node.id, node.runId!, '成功')
    }
    const before = structuredClone(dag)
    reopenDag(dag, ['AC-02'])
    expect(dagView(dag).ready).toEqual(['T02'])
    expect(dag.nodes.filter(node => node.status === DagStatus.PENDING).map(node => node.id)).toEqual(['T05', 'T02', 'T04'])
    expect(dag.nodes[3]).toEqual(before.nodes[3])
    expect(taskSchema.safeParse({ ...task(dag), status: TaskStatus.FAILED }).success).toBe(true)
    expect(claimDag(dag)[0]).toMatchObject({ attempt: 2, summary: null })
  })
})

describe('记录恢复与容量', () => {
  it('两版摘要都是四字段，拒绝版本与图不匹配和伪造进度', () => {
    const full = task(parseDag(diamond)!)
    const { dag, ...plain } = full
    const legacy = { ...plain, version: 1 }
    for (const record of [legacy, full]) {
      expect(taskSchema.parse(record)).toEqual(record)
      expect(taskSummary.parse(record)).toEqual({ version: record.version, id: record.id, title: record.title, status: record.status })
    }
    for (const record of [plain, { ...full, version: 1 }]) {
      expect(taskSchema.safeParse(record).success).toBe(false)
      expect(taskSummary.safeParse(record).success).toBe(false)
    }
    for (const status of [TaskStatus.REVIEWING, TaskStatus.PASSED, TaskStatus.BLOCKED, TaskStatus.COMPLETED, TaskStatus.ARCHIVED]) {
      expect(taskSchema.safeParse({ ...full, status }).success).toBe(false)
    }
    dag!.nodes[0]!.status = DagStatus.SUCCEEDED
    expect(taskSchema.safeParse(full).success).toBe(false)
  })

  it('恢复时校验图、依赖状态、运行上限及重复尝试', () => {
    const dag = parseDag([flag, step('01'), step('02')].join('\n'))!
    const [a, b] = claimDag(dag)
    expect(taskSchema.safeParse(task(dag)).success).toBe(true)
    expect(taskSchema.safeParse(task({ ...dag, maxParallel: 1 })).success).toBe(false)
    const duplicate = { ...dag, nodes: [a!, { ...b!, runId: a!.runId }] }
    expect(() => taskSchema.parse(task(duplicate))).toThrow('尝试标识重复')
    b!.dependsOn = ['T01']
    expect(() => taskSchema.parse(task(dag))).toThrow('前置依赖')
    a!.dependsOn = ['T02']
    expect(() => taskSchema.parse(task(dag))).toThrow('环')
  })

  it('按落盘的 UTF-8 字节预留余量，接近上限时仍能回收、重试和完成', () => {
    const dag = parseDag(diamond)!
    const full = task(dag)
    const run = claimDag(dag)[0]!.runId!
    const failed = failDag(dag, 'T01', run, '中断')
    failed.reason = '中'.repeat(Math.floor(DAG_MAX_BYTES / 3))
    expect(() => assertDagCapacity(full)).toThrow('64 KiB')
    failed.reason = '中断'
    const remaining = DAG_MAX_BYTES - Buffer.byteLength(JSON.stringify(full, null, 2) + '\n')
    failed.reason += 'x'.repeat(remaining)
    expect(() => assertDagCapacity(full)).toThrow('预留')
    failed.reason = failed.reason.slice(0, -640)
    assertDagCapacity(full)
    retryDag(dag, 'T01', run)
    assertDagCapacity(full)
    while (dagView(dag).ready.length) {
      for (const node of claimDag(dag)) {
        doneDag(dag, node.id, node.runId!, '新结果')
        assertDagCapacity(full)
      }
    }
  })
})

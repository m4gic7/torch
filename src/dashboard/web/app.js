import { skillView } from './skills.js'

const byId = id => document.getElementById(id)

/** 任务和文件中的文本只作为文本节点插入。 */
function el(tag, className, ...children) {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children)
  return node
}

function button(className, onClick, ...children) {
  const node = el('button', className, ...children)
  node.type = 'button'
  node.addEventListener('click', onClick)
  return node
}

function notice(id, message) {
  const node = byId(id)
  node.hidden = !message
  if (node.textContent !== (message || '')) node.textContent = message || ''
}

const icons = {
  left: 'M20 12H4m7-7-7 7 7 7',
  right: 'm9 6 6 6-6 6',
  panel: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM9 4v16',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M20.7 14.7A9.2 9.2 0 0 1 9.3 3.3a9.3 9.3 0 1 0 11.4 11.4Z',
  finished: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12l3 3 5-6',
  alert: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v6M12 16v.3',
  running: 'M12 3a9 9 0 0 1 9 9m-1.3 4.7A9 9 0 0 1 3 12a9 9 0 0 1 3.6-7.2',
  close: 'M6 6l12 12M18 6 6 18',
  open: 'M6 18 18 6M7 6h11v11',
  expand: 'M8 4H4v4m0 8v4h4m8 0h4v-4m0-8V4h-4',
  ready: 'M6 4v16l14-8z',
  activity: 'M2 12h5l3-9 4 18 3-9h5',
  history: 'M3 4v6h6M3 10a9 9 0 1 1 1.8 7M12 7v5l3 2',
  folder: 'M2 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z',
  next: 'M5 4v7a4 4 0 0 0 4 4h11m-5-5 5 5-5 5',
  check: 'm5 12 4 4L19 6',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  shield: 'M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5ZM9 11l2 2 4-4',
  flag: 'M5 21V4q4-2 7 0t7 0v10q-4 2-7 0t-7 0',
  archive: 'M3 3h18v5H3ZM5 8v12h14V8m-9 5h4',
  document: 'M5 3h9l5 5v13H5ZM14 3v6h5M9 12h6m-6 4h6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  blocks: 'M3 3h7v7H3ZM14 4h6v6h-6ZM3 14h7v7H3Zm11 0h7v7h-7Z',
  list: 'm3 6 2 2 4-4m3 2h9m-9 6h9M3 16l2 2 4-4m3 3h9',
  graph: 'M3 9h6v6H3ZM15 3h6v6h-6ZM15 15h6v6h-6ZM9 12h3m3-6h-3v12h3',
  terminal: 'M3 4h18v16H3Zm4 4 4 4-4 4m6-1h4',
  braces: 'M9 3H7v7l-3 2 3 2v7h2m6-18h2v7l3 2-3 2v7h-2',
  plus: 'M12 5v14M5 12h14',
  layers: 'M2 7l10-5 10 5-10 5-10-5Zm0 5 10 5 10-5M2 17l10 5 10-5',
}

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const path = document.createElementNS(ns, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  path.setAttribute('d', icons[name])
  svg.append(path)
  return svg
}

const documents = [
  ['prd.md', '需求文档', 'document'],
  ['research.md', '项目调研', 'search'],
  ['design.md', '技术设计', 'blocks'],
  ['implement.md', '实施计划', 'list'],
  ['execution.md', '执行记录', 'terminal'],
  ['check.md', '验收报告', 'shield'],
  ['context.json', '角色上下文', 'braces'],
  ['task.json', '任务数据', 'braces'],
]
const stages = [
  ['需求规划', 'document', 'prd.md'],
  ['计划批准', 'clock', 'implement.md'],
  ['开始实施', 'code', 'execution.md'],
  ['独立验收', 'shield', 'check.md'],
  ['任务完成', 'flag', 'task.json'],
  ['归档', 'archive', 'task.json'],
]

function dateTime(value) {
  const date = new Date(value)
  const pad = n => String(n).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
    + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds())
}

function stamp(value) {
  const time = el('time', 'stamp', dateTime(value).slice(0, -3))
  time.dateTime = value
  time.title = dateTime(value)
  return time
}

function badge(task, error) {
  const tone = task ? task.tone : error ? 'error' : 'idle'
  return el('span', 'badge row ' + tone, el('span', 'dot'), task?.label || (error ? '异常' : '空闲'))
}

/** 长路径显示父目录，若父目录也重名则保留完整路径。 */
function projectName(projects, index, compact = false) {
  const project = projects[index]
  const suffix = p => p.path.split(/[\\/]/).slice(-2).join('/')
  const tail = suffix(project)
  const duplicate = projects.some(p => p.id !== project.id && p.name === project.name && suffix(p) === tail)
  const short = duplicate || tail.length + 1 >= project.path.length ? project.path : '…/' + tail
  const path = el('span', 'path mono', short)
  path.title = project.path
  return el('span', 'project-name row',
    el('span', 'project-icon color-' + index % 4, icon('folder')),
    el('span', '', project.name, !compact || projects.some(p => p !== project && p.name === project.name) ? path : ''))
}

function overview(projects, recent, unavailable) {
  if (unavailable) {
    return el('div', 'empty', icon('folder'), el('h2', '', '项目清单不可用'),
      el('p', 'muted', '清单恢复后会自动重新加载。'))
  }
  const root = el('div', '', el('div', 'row title',
    el('h1', '', '全部项目'), el('span', 'muted', projects.length + ' 个项目')))
  if (!projects.length) {
    root.append(el('div', 'empty',
      icon('folder'), el('h2', '', '还没有登记项目'),
      el('p', 'muted', '在已有项目的目录中运行以下命令'),
      el('code', '', 'torch project add'),
      el('p', 'muted', '新项目运行 ', el('code', '', 'torch init'), ' 后会自动登记。')))
    return root
  }

  function projectRow(index, history) {
    const project = projects[index]
    const task = history || project.current
    const error = !history && project.error
    return button('project-row', () => navigate(project.id, history?.id),
      projectName(projects, index),
      el('span', 'task-title', task?.title || (error ? '无法读取当前任务' : '暂无当前任务')),
      badge(task, error),
      el('span', 'next', task?.next || (error ? '' : '浏览项目历史'),
        error ? el('span', 'error', error) : ''),
      task ? stamp(task.updatedAt) : el('span', 'stamp', '—'),
      icon('right'))
  }

  const table = el('div', 'table',
    el('div', 'project-row labels', ...['项目', '任务', '状态', '下一步', '更新时间'].map(label => el('span', '', label))))
  projects.forEach((_, index) => table.append(projectRow(index)))
  const history = el('div', 'table')
  for (const item of recent) {
    const index = projects.findIndex(p => p.id === item.projectId)
    if (index !== -1) history.append(projectRow(index, item.task))
  }
  if (!history.childElementCount) history.append(el('p', 'placeholder muted', '暂无历史任务'))
  root.append(
    el('h2', 'row group', icon('activity'), '各项目当前任务', el('span', 'count', String(projects.filter(p => p.current).length))),
    table,
    el('h2', 'row group', icon('history'), '近期历史任务', el('span', 'count', String(recent.length))),
    history)
  return root
}

function navigation(projects, project, tasks) {
  const nav = el('div', '', el('h2', 'nav-title', '项目'))
  projects.forEach((p, index) => {
    const selected = p.id === project.id
    const item = button('row project', () => navigate(p.id), projectName(projects, index, true))
    item.title = p.path
    if (p.error) item.append(el('span', 'row error', icon('alert'), '异常'))
    else if (selected) item.append(icon('check'))
    item.setAttribute('aria-pressed', String(selected))
    nav.append(item)
  })
  const current = project.current
  const recent = tasks.filter(t => t.id !== current?.id)
  if (current) recent.unshift(current)
  nav.append(el('h2', 'nav-title', '最近任务'))
  if (!recent.length) nav.append(el('p', 'nav-empty muted', '暂无任务'))
  const symbols = { done: 'finished', error: 'alert', active: 'running', waiting: 'clock' }
  for (const task of recent) {
    const isCurrent = task.id === current?.id
    const time = stamp(task.updatedAt)
    time.textContent = time.title.slice(5, -3)
    const item = button('row history', () => navigate(project.id, isCurrent ? undefined : task.id),
      el('span', 'row ' + task.tone, icon(symbols[task.tone])),
      el('span', '', task.title, el('span', 'small row', task.label, '·', isCurrent ? '当前任务' : time)))
    item.title = task.title + ' · ' + task.id
    item.setAttribute('aria-pressed', String(task.id === (taskId ?? current?.id)))
    nav.append(item)
  }
  return nav
}

function taskDetail(project, { task, error }) {
  const content = el('div', '')
  if (project.error) content.append(el('p', 'notice', project.error))
  if (error && error !== project.error) content.append(el('p', 'notice', error))
  if (task) {
    content.append(el('div', 'row heading', el('h1', '', task.title), badge(task),
      el('div', 'row metadata', el('span', 'row', icon('layers'), '计划 v' + task.planRevision),
        el('span', 'row', icon('clock'), '更新于', stamp(task.updatedAt)))))
  } else {
    const title = taskId ? '所选任务不可用' : project.error ? '当前任务不可用' : '暂无当前任务'
    content.append(el('h1', '', title), el('p', 'muted', '可在导航中切换项目或查看已有历史任务。'))
  }
  if (taskId) content.append(el('div', 'row crumb',
    taskId === project.current?.id ? '当前任务 · 已固定' : '历史任务',
    button('link row', () => navigate(project.id), icon('activity'), '恢复跟随')))
  return content
}

/** 层只决定横坐标。真实依赖由 parents 连接，保留原始 dependsOn 供详情查阅。 */
export function taskFlow(task, dag) {
  const ready = new Set(dag?.ready)
  const parents = new Set(dag?.nodes.flatMap(node => node.dependsOn))
  const steps = new Map(dag?.nodes.map(node => [node.id, {
    ...node, file: 'execution.md', symbol: 'code',
    parents: node.dependsOn.length ? node.dependsOn : ['stage-2'],
    // 依赖满足和实际执行在快照中共用 active，不能把就绪误算为运行。
    tone: ready.has(node.id) ? 'ready' : node.tone,
  }]))
  const phases = stages.map(([title, symbol, file], stage) => {
    const started = dag && stage === 2 && task.stage === 2
    const tone = stage < task.stage || started ? 'done' : stage === task.stage ? task.tone : 'idle'
    const label = started ? '已启动' : stage < task.stage ? '已完成' : stage === task.stage ? task.label : '待开始'
    const previous = stage === 3 && dag ? dag.nodes.filter(n => !parents.has(n.id)).map(n => n.id)
      : stage ? ['stage-' + (stage - 1)] : []
    return { id: 'stage-' + stage, title, symbol, file, stage, tone, label, parents: previous }
  })
  const layers = phases.map(phase => [phase])
  if (dag) layers.splice(3, 0, ...dag.layers.map(ids => ids.map(id => steps.get(id))))
  const nodes = layers.flat()
  const levels = new Map(layers.flatMap((layer, i) => layer.map(node => [node.id, i])))
  const jumps = nodes.reduce((count, node) => count + node.parents.filter(id =>
    levels.get(node.id) > levels.get(id) + 1).length, 0)
  const current = task.stage === 2 && dag
    ? ['error', 'active', 'ready'].map(tone => nodes.find(node => node.tone === tone)).find(Boolean)
    : null
  const done = nodes.filter(node => node.tone === 'done').length
  const running = dag ? dag.maxParallel - dag.available : 0
  return { layers, nodes, current: current || phases[task.stage], done, running, jumps }
}

/** 按圆点实际位置绘图。跨层边借用顶部留白，绕开中间的步骤和标题。 */
function drawEdges(board, svg, buttons, { layers, nodes, jumps }, selected) {
  const origin = board.getBoundingClientRect()
  const points = new Map()
  for (const [level, layer] of layers.entries()) {
    for (const node of layer) {
      const circle = buttons.get(node.id).querySelector('.node').getBoundingClientRect()
      points.set(node.id, { level, x: circle.left - origin.left + circle.width / 2,
        y: circle.top - origin.top + circle.height / 2 })
    }
  }
  const edges = []
  const highlighted = []
  let lane = 0
  for (const node of nodes) {
    const to = points.get(node.id)
    for (const id of node.parents) {
      const from = points.get(id)
      const edge = document.createElementNS(svg.namespaceURI, 'path')
      const mid = (from.x + to.x) / 2
      const start = 'M' + from.x + ' ' + from.y
      const end = 'H' + to.x
      const r = Math.min(10, Math.abs(from.y - to.y) / 2)
      const dy = Math.sign(to.y - from.y) * r
      let route = ''
      if (to.level > from.level + 1) {
        // 跨层线的进出口分居层间中线两侧，避免与普通分支的竖线重叠。
        const offset = jumps === 1 ? .5 : lane++ / (jumps - 1)
        const exit = (from.x + points.get(layers[from.level + 1][0].id).x) / 2 - 4 - offset * 5
        const entry = (to.x + points.get(layers[to.level - 1][0].id).x) / 2 + 4 + offset * 5
        route = 'H' + exit + 'V' + (3 + offset * 14) + 'H' + entry + 'V' + to.y
      } else if (r) {
        route = 'H' + (mid - r) + 'q' + r + ' 0 ' + r + ' ' + dy
          + 'V' + (to.y - dy) + 'q0 ' + dy + ' ' + r + ' ' + dy
      }
      edge.setAttribute('d', start + route + end)
      edge.classList.add(node.tone)
      if (node.id === selected || id === selected) {
        edge.classList.add('selected')
        highlighted.push(edge)
      } else edges.push(edge)
    }
  }
  svg.replaceChildren(...edges, ...highlighted)
}

function metrics(dag, { nodes, done, running }) {
  const stats = el('div', 'row dag-metrics', el('h2', '', '任务进程'),
    el('span', 'muted', '已完成 ' + done + ' / ' + nodes.length))
  if (dag) {
    const info = running > 1 ? running + ' 项并行' : running + ' 项运行中'
    stats.append(el('span', 'row parallel', icon('graph'),
      info + ' · ' + dag.ready.length + ' 项就绪 · 上限 ' + dag.maxParallel))
  }
  return stats
}

/** 复用同一版图的按钮和滚动容器。手动浏览后保留选择，未指定时跟随任务。 */
function diagram(flow) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('aria-hidden', 'true')
  const buttons = new Map()
  const board = el('div', flow.jumps ? 'dag-board crossing' : 'dag-board', svg)
  const viewport = el('div', 'dag-scroll', board)
  const panel = el('div', 'dag', el('div', ''), viewport)
  let manual, selected, signature
  const draw = () => drawEdges(board, svg, buttons, flow, selected?.id)
  const observer = new ResizeObserver(() => {
    draw()
    if (selected && !file) reveal()
  })
  observer.observe(board)
  observer.observe(viewport)

  function select(id) {
    closeFile()
    manual = id
    show()
  }

  for (const [level, layer] of flow.layers.entries()) {
    const group = el('div', 'dag-layer')
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', '第 ' + (level + 1) + ' 层')
    for (const node of layer) {
      const card = button('dag-card', () => select(node.id))
      if (layer.length > 1 && node === layer[0]) card.classList.add('above')
      buttons.set(node.id, card)
      group.append(card)
    }
    board.append(group)
  }

  /** 侧栏展开或窗口收窄时，只滚动进程区，连同上下两侧的标题一起定位。 */
  function reveal() {
    const card = buttons.get(selected.id)
    const rect = card.getBoundingClientRect()
    const title = card.querySelector('.dag-title').getBoundingClientRect()
    const port = viewport.getBoundingClientRect()
    if (rect.left < port.left || rect.right > port.left + viewport.clientWidth) {
      viewport.scrollLeft += rect.left - port.left - (viewport.clientWidth - rect.width) / 2
    }
    if (Math.min(rect.top, title.top) < port.top || Math.max(rect.bottom, title.bottom) > port.top + viewport.clientHeight) {
      viewport.scrollTop += rect.top - port.top - (viewport.clientHeight - rect.height) / 2
    }
  }

  function show() {
    const next = flow.nodes.find(n => n.id === manual) || flow.current
    const moved = selected?.id !== next.id
    selected = next
    for (const [id, card] of buttons) card.setAttribute('aria-pressed', String(!file && id === selected.id))
    if (moved && !file) {
      reveal()
      body.scrollTop = 0
    }
    if (!file) renderNode(selected, flow.nodes, select)
    draw()
  }

  function sync(data) {
    const { task, dag } = data
    const next = JSON.stringify([task, data.steps, dag])
    if (signature !== next) {
      if (signature) flow = taskFlow(task, dag)
      signature = next
      panel.firstElementChild.replaceWith(metrics(dag, flow))
      for (const node of flow.nodes) {
        const card = buttons.get(node.id)
        const symbol = { done: 'check', active: 'running', error: 'alert', ready: 'ready', waiting: 'clock' }[node.tone]
        const heading = node.stage == null ? node.id + ' ' + node.title : node.title
        card.title = [heading, node.label, node.waitingReason || node.reason].filter(Boolean).join(' · ')
        card.setAttribute('aria-label', card.title)
        card.className = 'dag-card ' + node.tone + (card.classList.contains('above') ? ' above' : '')
        card.replaceChildren(el('span', 'node', icon(symbol || node.symbol)), el('span', 'dag-title', node.title))
      }
      show()
    }
  }
  return { panel, sync, observer, show, selectedFile: () => selected.file }
}

function fields() {
  const list = el('dl', 'dag-fields')
  function field(label, value, style = '') {
    list.append(el('div', style, el('dt', 'muted', label), el('dd', '', value)))
  }
  return { list, field }
}

function approvalText(task) {
  const { approval } = task
  return approval.approved && approval.revision === task.planRevision && approval.approvedAt
    ? '已批准 · ' + dateTime(approval.approvedAt) : '未批准'
}

function reviewText(task) {
  return task.review.round ? '第 ' + task.review.round + ' 轮 · ' + (task.review.result || '待结论') : '未开始'
}

function nodeDetail(node, nodes, select) {
  const { task, steps } = shownTask
  const { list, field } = fields()
  const heading = el('div', 'row')
  if (node.stage == null) {
    heading.append(el('span', 'mono pill', node.id))
    if (node.waitingReason) field(node.blocked ? '受阻原因' : '等待原因', node.waitingReason, 'full waiting')
    if (node.reason) field('最近失败原因', node.reason, 'full error')
    if (node.summary) field('最近结果', node.summary, 'full')
    field('前置依赖', node.dependsOn.join('、') || '无')
    field('尝试次数', node.attempt + ' 次')
    field('开始时间', node.startedAt ? dateTime(node.startedAt) : '—')
    field('结束时间', node.finishedAt ? dateTime(node.finishedAt) : '—')
    field('对应验收', node.criteria.join('、'), 'full')
    // 产物为不可信文本，不创建链接或调用文件预览。
    if (node.artifacts.length) field('产物引用',
      el('ul', 'mono', ...node.artifacts.map(text => el('li', '', text))), 'full')
  } else {
    field('计划版本', 'v' + task.planRevision)
    if (node.stage === 0) field('创建时间', dateTime(task.createdAt))
    else if (node.stage <= 2) field('批准情况', approvalText(task))
    else field('独立验收', reviewText(task))
    field('下一步', task.next, 'full')
    if (node.stage === 2 && steps.length) field('计划步骤', planSteps(steps), 'full')
  }
  heading.append(el('strong', '', node.title), badge(node))
  const content = el('div', 'dag-detail', heading, list)
  const after = nodes.filter(other => other.parents.includes(node.id))
  if (after.length) {
    const links = after.map(next => button('link row', () => select(next.id),
      (next.stage == null ? next.id + ' ' : '') + next.title, icon('right')))
    content.append(el('div', 'row links', icon('next'), '后续', ...links))
  }
  return content
}

function planSteps(steps) {
  return el('div', '', ...steps.map(step => button('row entry', () => openFile('implement.md'),
    el('span', 'mono pill', step.id), step.title, icon('right'))))
}

function artifacts({ files, steps }) {
  const items = documents.map(([name, label, symbol]) => {
    const doc = files.find(f => f.name === name)
    const status = doc?.error ? '不可用' : doc?.exists ? '' : '未生成'
    const item = button('row file' + (status ? ' missing' : ''), () => openFile(name),
      icon(symbol), el('span', '', label), el('span', 'path mono', name))
    item.dataset.file = name
    if (status) item.append(el('span', doc?.error ? 'error' : 'muted', status))
    if (doc?.error) item.title = doc.error
    return item
  })
  const count = files.filter(f => f.name.endsWith('.md') && f.exists).length
  const content = el('div', '', el('h2', 'row', '任务产物', el('span', 'count', String(count))),
    el('div', 'files', ...items.slice(0, 6)))
  if (steps.length) content.append(el('details', 'extra', el('summary', '', '计划步骤 · ' + steps.length), planSteps(steps)))
  const info = el('div', '')
  info.id = 'task-info'
  content.append(el('details', 'extra', el('summary', '', '任务信息'), info, el('div', 'files', ...items.slice(6))))
  return content
}

function taskInfo({ task, path }) {
  const { list, field } = fields()
  field('项目路径', el('span', 'mono', path), 'full')
  field('任务编号', el('span', 'mono', task.id), 'full')
  field('批准情况', approvalText(task), 'full')
  field('独立验收', reviewText(task), 'full')
  field('下一步', task.next, 'full')
  return list
}

/** 仅生成固定排版节点，原始 HTML、链接和图片均保留为文本。 */
function inline(node, text) {
  let offset = 0
  for (const token of text.matchAll(/`([^`]+)`|\*\*([^*]+)\*\*/g)) {
    node.append(text.slice(offset, token.index), el(token[1] ? 'code' : 'strong', '', token[1] || token[2]))
    offset = token.index + token[0].length
  }
  node.append(text.slice(offset))
  return node
}

function markdown(content) {
  // 极多的短行或标记会生成大量节点，这类文档回退到完整纯文本。
  if ((content.match(/[\n`*|]/g) || []).length > 20000) return el('pre', '', content)
  const lines = content.split(/\r?\n/)
  const body = document.createDocumentFragment()
  const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim())
  let list
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    const item = line.match(/^([-+*]|\d+\.)\s+(.+)/)
    if (item) {
      const kind = item[1].endsWith('.') ? 'ol' : 'ul'
      if (list?.localName !== kind) {
        list = el(kind, '')
        body.append(list)
      }
      list.append(inline(el('li', ''), item[2]))
      continue
    }
    list = null
    if (!line) continue
    const heading = line.match(/^(#{1,6})\s+(.+)/)
    if (line.startsWith('```') || line.startsWith('~~~')) {
      const code = []
      while (++i < lines.length && !lines[i].trim().startsWith(line.slice(0, 3))) code.push(lines[i])
      body.append(el('pre', '', el('code', '', code.join('\n'))))
    } else if (heading) {
      body.append(inline(el('h' + heading[1].length, ''), heading[2]))
    } else if (line.includes('|') && lines[i + 1]?.includes('|') && cells(lines[i + 1]).every(cell => /^:?-+:?$/.test(cell))) {
      const row = (text, type) => el('tr', '', ...cells(text).map(value => inline(el(type, ''), value)))
      const table = el('table', '', row(line, 'th'))
      i++
      while (lines[i + 1]?.includes('|')) table.append(row(lines[++i], 'td'))
      body.append(el('div', 'scroll', table))
    } else if (/^(-{3,}|\*{3,})$/.test(line)) {
      body.append(el('hr', ''))
    } else if (line.startsWith('>')) {
      body.append(inline(el('blockquote', ''), line.slice(1).trim()))
    } else {
      body.append(inline(el('p', ''), line))
    }
  }
  return body
}

let drawer, article, body, toggle, compact, navigationPane, skills
let projectId, taskId, shownTask, file, previousPreview, graph
let request, lastSync, initial = true

function closeExpanded() {
  if (!drawer.open) return
  const top = article.scrollTop
  drawer.close()
  byId('reader').append(body)
  body.scrollTop = top
}

/** 内联和展开共用同一份内容，避免重复请求或异步返回时更新错误的文档。 */
function expand() {
  const top = body.scrollTop
  article.append(body)
  drawer.showModal()
  article.scrollTop = top
}

function highlightFile(name) {
  for (const item of byId('artifacts').querySelectorAll('[data-file]')) {
    item.setAttribute('aria-pressed', String(item.dataset.file === name))
  }
}

function readerHead(name) {
  const [, label, symbol] = documents.find(([path]) => path === name)
  const enlarge = button('row icon-btn', expand, icon('expand'))
  enlarge.title = '展开预览'
  enlarge.setAttribute('aria-label', enlarge.title)
  const filename = file ? el('span', 'mono', name) : button('link mono', () => openFile(name), name)
  const head = document.createDocumentFragment()
  head.append(icon(symbol), el('strong', '', label), filename, enlarge)
  if (file) {
    const back = button('row icon-btn', () => {
      closeFile()
      graph.show()
      body.focus({ preventScroll: true })
    }, icon('close'))
    back.title = '返回节点详情'
    back.setAttribute('aria-label', back.title)
    head.append(back)
  }
  return head
}

function setReaderTitle(title, path) {
  byId('file-name').textContent = title
  byId('file-path').textContent = shownTask.path + ' / ' + shownTask.task.id + ' / ' + path
}

function renderNode(node, nodes, select) {
  const { task, steps } = shownTask
  const data = [node, node.stage == null ? null : [task, steps]]
  update('reader-body', data, () => {
    update('reader-head', [node.file, false], () => readerHead(node.file))
    highlightFile(node.file)
    setReaderTitle(node.title, node.file)
    return nodeDetail(node, nodes, select)
  })
}

function openFile(name) {
  if (!shownTask) return
  closeExpanded()
  if (file === name) return
  file = name
  previousPreview = undefined
  graph.show()
  update('reader-head', [name, true], () => readerHead(name))
  highlightFile(name)
  setReaderTitle(documents.find(([path]) => path === name)[1], name)
  rendered.delete('reader-body')
  body.replaceChildren(el('p', 'muted', '正在读取文件…'))
  body.scrollTop = 0
  if (body.getBoundingClientRect().top < 0) byId('reader').scrollIntoView({ block: 'center' })
  refresh()
}

function closeFile() {
  closeExpanded()
  if (file) body.scrollTop = 0
  file = previousPreview = undefined
}

function renderPreview(preview) {
  if (!file || preview?.name !== file) return
  if (previousPreview && previousPreview.content === preview.content && previousPreview.error === preview.error) return
  previousPreview = preview
  const top = body.scrollTop
  const content = el('div', 'document-content')
  if (preview.error) content.append(el('p', 'notice', preview.error))
  else if (!preview.content?.trim()) content.append(el('p', 'muted', '文件内容为空'))
  else if (file.endsWith('.json')) content.append(el('pre', '', preview.content))
  else content.append(markdown(preview.content))
  body.replaceChildren(content)
  body.scrollTop = top
}

// 分区比较快照，未变化时保留焦点、滚动位置和选中的文档文字。
const rendered = new Map()
function update(id, data, build) {
  const signature = JSON.stringify(data)
  if (rendered.get(id) === signature) return
  byId(id).replaceChildren(build())
  rendered.set(id, signature)
}

function resetDetail() {
  closeFile()
  shownTask = undefined
  graph?.observer.disconnect()
  graph = undefined
  for (const id of ['summary', 'plan', 'reader-head', 'reader-body', 'artifacts']) {
    rendered.delete(id)
    byId(id).replaceChildren()
  }
  byId('reader').hidden = true
  byId('file-name').textContent = byId('file-path').textContent = ''
}

function page() {
  byId('overview').hidden = byId('scope').hidden = Boolean(projectId)
  byId('workspace').hidden = byId('back').hidden = toggle.hidden = !projectId
  if (compact.matches) setNavigation(false)
  resetDetail()
  for (const id of ['overview', 'project-label', 'nav-list']) {
    rendered.delete(id)
    byId(id).replaceChildren()
  }
  byId('project-label').hidden = true
  byId('project-label').removeAttribute('title')
  window.scrollTo(0, 0)
}

// taskId 留空表示跟随项目指针，指定后始终固定浏览该任务。
function navigate(project, task) {
  projectId = project
  taskId = task
  initial = false
  page()
  byId(project ? 'summary' : 'overview').append(el('p', 'muted', '正在读取…'))
  refresh()
}

function render(snapshot, status) {
  const { projects, recent, detail, focusId, warning } = snapshot
  if (initial && projects.some(p => p.id === focusId)) {
    navigate(focusId)
    return
  }
  initial = false
  const project = projects.find(p => p.id === projectId)
  if (projectId && (!project || detail?.projectId !== projectId)) {
    // 清单撤销授权或不可用时立即丢弃该项目的页面、文件和缓存。
    projectId = taskId = undefined
    page()
  }
  notice('warning', warning)
  if (!projectId) {
    update('overview', [projects, recent, status], () => overview(projects, recent, status === 503))
    return
  }
  const { task, tasks, dag, steps, files, preview, error } = detail
  // 跟随指针、计划重提或撤权后，旧编号相同的步骤也不能复用此前选择和文档。
  const key = task ? JSON.stringify([project.id, task.id, task.planRevision, task.planDigest, dag?.layers]) : undefined
  if (shownTask?.key !== key) resetDetail()
  shownTask = task ? { key, task, steps, path: project.path } : undefined
  const label = byId('project-label')
  label.hidden = false
  label.title = project.path
  update('project-label', project.name, () => el('span', 'row', icon('right'), icon('folder'), el('b', '', project.name)))
  update('nav-list', [projectId, taskId, projects, tasks], () => navigation(projects, project, tasks))
  update('summary', [project, taskId, task, error], () => taskDetail(project, detail))
  byId('reader').hidden = !task
  if (!task) return
  if (!graph) {
    graph = diagram(taskFlow(task, dag))
    byId('plan').append(graph.panel)
  }
  update('artifacts', [files, steps], () => {
    rendered.delete('task-info')
    return artifacts(detail)
  })
  update('task-info', [task, project.path], () => taskInfo(shownTask))
  graph.sync(detail)
  highlightFile(file || graph.selectedFile())
  renderPreview(preview)
}

function connection(online) {
  const message = online ? '' : '与本机服务断开，内容可能已过期。'
    + (lastSync ? '上次成功刷新于 ' + dateTime(lastSync) : '尚未成功连接') + '，正在重试。'
  notice('connection', message)
  notice('offline', message)
  update('sync', online, () => online
    ? el('span', 'row', el('span', 'dot done'), '已连接', el('span', 'wide', '· 每 2 秒刷新 · 只读'))
    : el('span', 'row error', el('span', 'dot'), '连接中断'))
}

/** 主动切换会取消在途请求。即使旧响应已到达，也不能覆盖新选择。 */
async function refresh() {
  if (byId('projects').hidden) return
  request?.abort()
  const active = request = new AbortController()
  const timeout = setTimeout(() => active.abort(), 5000)
  const params = new URLSearchParams()
  if (projectId) params.set('projectId', projectId)
  if (taskId) params.set('taskId', taskId)
  if (file) params.set('file', file)
  try {
    const response = await fetch('/api/snapshot' + (params.size ? '?' + params : ''), {
      signal: active.signal, cache: 'no-store',
    })
    const snapshot = await response.json()
    if (request !== active) return
    // 未登记和清单错误也返回全量项目列表，必须及时撤除过期的详情。
    if (!Array.isArray(snapshot.projects)) throw new Error('无法读取工作台')
    if (response.ok) lastSync = Date.now()
    connection(true)
    render(snapshot, response.status)
  } catch {
    if (request === active) connection(false)
  } finally {
    clearTimeout(timeout)
    if (request === active) request = undefined
  }
}

function allProjects() {
  if (byId('projects').hidden) {
    history.replaceState(null, '', location.pathname)
    showView(false)
  }
  navigate()
}

function setNavigation(open) {
  toggle.title = open ? '收起侧栏' : '展开侧栏'
  toggle.setAttribute('aria-label', toggle.title)
  toggle.setAttribute('aria-expanded', String(open))
  navigationPane.hidden = !open
}

/** 技能页独立加载，项目轮询不能覆盖正在编辑的模式或取回上一个项目的响应。 */
function showView(reload = true) {
  const active = location.hash === '#skills'
  byId('projects').hidden = byId('sync').hidden = active
  byId('skill-view').hidden = !active
  byId('scope').hidden = active || Boolean(projectId)
  toggle.hidden = active || !projectId
  byId('project-label').hidden = active || !projectId
  byId('back').hidden = !active && !projectId
  byId('skills-link').setAttribute('aria-current', active ? 'page' : 'false')
  window.scrollTo(0, 0)
  if (active) {
    const outdated = request
    request = undefined
    outdated?.abort()
    closeExpanded()
    skills.open()
  } else {
    skills.close()
    if (reload) refresh()
  }
}

function startDashboard() {
  drawer = byId('drawer')
  article = byId('document')
  body = byId('reader-body')
  toggle = byId('toggle')
  byId('home').addEventListener('click', allProjects)
  byId('back').addEventListener('click', allProjects)
  byId('close').append(icon('close'))
  byId('close').addEventListener('click', closeExpanded)
  drawer.addEventListener('cancel', event => {
    event.preventDefault()
    closeExpanded()
  })
  drawer.addEventListener('click', event => {
    if (event.target === drawer && event.clientX < drawer.getBoundingClientRect().left) closeExpanded()
  })
  compact = matchMedia('(max-width: 760px)')
  navigationPane = byId('navigation')
  toggle.append(icon('panel'))
  toggle.addEventListener('click', () => {
    setNavigation(navigationPane.hidden)
    if (compact.matches && !navigationPane.hidden) window.scrollTo(0, 0)
  })
  setNavigation(!compact.matches)
  compact.addEventListener('change', () => setNavigation(!compact.matches))
  byId('local').prepend(icon('folder'))
  const theme = byId('theme')
  theme.append(icon('moon'))
  theme.addEventListener('click', () => {
    const dark = document.documentElement.classList.toggle('dark')
    theme.replaceChildren(icon(dark ? 'sun' : 'moon'))
    theme.setAttribute('aria-label', dark ? '切换到浅色模式' : '切换到深色模式')
  })

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh()
  })
  setInterval(() => {
    if (!document.hidden && !request) refresh()
  }, 2000)
  skills = skillView({ byId, el, button, icon, notice })
  byId('skills-link').prepend(icon('layers'))
  window.addEventListener('hashchange', showView)
  showView()
}

if (typeof document !== 'undefined') startDashboard()

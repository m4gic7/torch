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
  expand: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6 6 18',
  open: 'M6 18 18 6M7 6h11v11',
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
  ['规划', 'document', 'prd.md'],
  ['批准', 'clock', 'implement.md'],
  ['实施', 'code', 'execution.md'],
  ['验收', 'shield', 'check.md'],
  ['完成', 'flag', 'task.json'],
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
function projectName(projects, index) {
  const project = projects[index]
  const suffix = p => p.path.split(/[\\/]/).slice(-2).join('/')
  const tail = suffix(project)
  const duplicate = projects.some(p => p.id !== project.id && p.name === project.name && suffix(p) === tail)
  const short = duplicate || tail.length + 1 >= project.path.length ? project.path : '…/' + tail
  const path = el('span', 'path mono', short)
  path.title = project.path
  return el('span', 'project-name row',
    el('span', 'project-icon color-' + index % 4, icon('folder')),
    el('span', '', project.name, path))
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
  const nav = el('div', '', el('h2', 'nav-title', '全部项目'))
  projects.forEach((p, index) => {
    const item = button('project', () => navigate(p.id),
      projectName(projects, index),
      el('span', 'row small', badge(p.current, p.error), p.current?.title || (p.error ? '无法读取当前任务' : '暂无当前任务')))
    item.setAttribute('aria-pressed', String(p.id === project.id))
    nav.append(item)
  })
  const history = tasks.filter(t => t.id !== project.current?.id)
  nav.append(el('h2', 'nav-title row', icon('history'), project.name + ' 的历史任务', el('span', 'count', String(history.length))))
  if (!history.length) nav.append(el('p', 'nav-empty muted', '暂无历史任务'))
  for (const task of history) {
    const item = button('history', () => navigate(project.id, task.id),
      task.title, el('span', 'small row', badge(task), stamp(task.updatedAt)))
    item.setAttribute('aria-pressed', String(task.id === taskId))
    nav.append(item)
  }
  return nav
}

function track(task) {
  const row = el('div', 'track')
  for (const [index, [label, symbol, file]] of stages.entries()) {
    const past = index < task.stage
    const here = index === task.stage
    const step = button('step ' + (past ? 'past' : here ? 'here ' + task.tone : ''), () => openFile(file),
      el('span', 'node', icon(past ? 'check' : symbol)), label)
    if (here) step.setAttribute('aria-current', 'step')
    step.title = label + '，查看 ' + file
    step.setAttribute('aria-label', step.title)
    row.append(step)
  }
  return row
}

function taskDetail(project, detail) {
  const { task, error } = detail
  const content = el('div', '')
  const crumb = el('div', 'row crumb', icon('folder'), project.path)
  if (taskId) crumb.append(button('link row', () => navigate(project.id), icon('activity'), '恢复跟随'))
  content.append(crumb)
  if (project.error) content.append(el('p', 'notice', project.error))
  if (error && error !== project.error) content.append(el('p', 'notice', error))
  if (!task) {
    const title = taskId ? '所选任务不可用' : project.error ? '当前任务不可用' : '暂无当前任务'
    content.append(el('h1', '', title), el('p', 'muted', '可在导航中切换项目或查看已有历史任务。'))
    return content
  }
  const current = task.id === project.current?.id
  const approved = task.approval.approved && task.approval.revision === task.planRevision && task.approval.approvedAt
  const review = task.review.round ? '第 ' + task.review.round + ' 轮 · ' + (task.review.result || '待结论') : '未开始'
  const stat = (label, value) => el('div', 'stat', el('span', 'muted', label), value)
  content.append(
    el('div', 'row heading', el('h1', '', task.title), badge(task)),
    el('div', 'row metadata',
      el('span', 'kind', taskId ? (current ? '当前任务 · 已固定' : '历史任务') : '跟随当前任务'),
      el('span', 'mono', task.id), el('span', 'row', '更新于', stamp(task.updatedAt))),
    track(task),
    el('div', 'stats', stat('计划版本', 'v' + task.planRevision),
      stat('批准情况', approved ? '已批准' : '未批准'), stat('独立验收', review)))
  return content
}

function taskPlan({ steps, dag }, chart) {
  const [symbol, title, count] = dag
    ? ['graph', '实施依赖图', dag.layers.length + ' 层'] : ['list', '实施计划', steps.length + ' 步']
  const content = el('div', '', el('div', 'row split',
    el('h2', 'row', icon(symbol), title, el('span', 'count', count)),
    button('link row', () => openFile('implement.md'), '查看计划', icon('open'))))
  if (chart) content.append(chart.panel)
  else if (!steps.length) content.append(el('p', 'muted placeholder', '暂无可展示的实施步骤'))
  for (const step of steps) {
    content.append(button('row entry', () => openFile('implement.md'),
      el('span', 'mono pill', step.id), step.title, icon('right')))
  }
  content.append(el('div', 'row links',
    button('link row', () => openFile('prd.md'), '查看需求', icon('open')),
    button('link row', () => openFile('check.md'), '查看验收报告', icon('open'))))
  return content
}

function nodeDetail(node) {
  const fields = el('dl', 'dag-fields')
  function field(label, value, style = '') {
    fields.append(el('div', style, el('dt', 'muted', label), el('dd', '', value)))
  }
  field('前置依赖', node.dependsOn.join('、') || '无')
  field('尝试次数', node.attempt + ' 次')
  field('开始时间', node.startedAt ? dateTime(node.startedAt) : '—')
  field('结束时间', node.finishedAt ? dateTime(node.finishedAt) : '—')
  field('对应验收', node.criteria.join('、'), 'full')
  if (node.waitingReason) field(node.blocked ? '受阻原因' : '等待原因', node.waitingReason, 'full waiting')
  if (node.reason) field('最近失败原因', node.reason, 'full error')
  if (node.summary) field('最近结果', node.summary, 'full')
  // 产物为不可信文本，不创建链接或调用文件预览。
  if (node.artifacts.length) field('产物引用',
    el('ul', 'mono', ...node.artifacts.map(text => el('li', '', text))), 'full')
  return el('div', 'dag-detail',
    el('div', 'row', el('span', 'mono pill', node.id), el('strong', '', node.title), badge(node)), fields)
}

/** 按按钮的实际边界连线。窄屏交换主轴和横轴，跨层边从外侧绕开中间节点。 */
function drawEdges(board, svg, buttons, nodes, selected) {
  const vertical = getComputedStyle(board).flexDirection === 'column'
  const point = (along, across) => vertical ? [across, along] : [along, across]
  const boxes = new Map()
  for (const { id, level } of nodes) {
    const button = buttons.get(id)
    const [start, side] = point(button.offsetLeft, button.offsetTop)
    const [length, width] = point(button.offsetWidth, button.offsetHeight)
    boxes.set(id, { level, start, end: start + length, center: side + width / 2, children: [] })
  }
  // 各端口按另一端在画布上的顺序排列，避免汇合时多条边共用一个箭头。
  const order = (a, b) => boxes.get(a).center - boxes.get(b).center
  for (const node of nodes) {
    for (const parent of node.dependsOn) boxes.get(parent).children.push(node.id)
  }
  for (const box of boxes.values()) box.children.sort(order)
  const port = (ids, id) => (ids.indexOf(id) - (ids.length - 1) / 2) * Math.min(24, 60 / ids.length)
  const edges = []
  for (const node of nodes) {
    const to = boxes.get(node.id)
    const parents = [...node.dependsOn].sort(order)
    for (const parent of parents) {
      const from = boxes.get(parent)
      const a = from.end, b = to.start - 4, mid = (a + b) / 2
      const x = from.center + port(from.children, node.id), y = to.center + port(parents, parent)
      const route = from.level + 1 === to.level
        ? 'C' + point(mid, x) + ' ' + point(mid, y) + ' ' + point(b - 7, y)
        : 'L' + point(a + 15, x) + ' ' + point(a + 15, 10) + ' ' + point(b - 15, 10)
          + ' ' + point(b - 15, y)
      const edge = document.createElementNS(svg.namespaceURI, 'path')
      edge.setAttribute('d', 'M' + point(a, x) + route + 'L' + point(b, y)
        + 'M' + point(b - 6, y - 4) + 'L' + point(b, y) + ' ' + point(b - 6, y + 4))
      if (parent === selected || node.id === selected) edge.classList.add('selected')
      edges.push(edge)
    }
  }
  svg.replaceChildren(...edges)
}

/** 同一版计划复用画布和节点按钮，轮询只更新变化的状态，保留选择、焦点和滚动。 */
function diagram(dag) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('aria-hidden', 'true')
  const buttons = new Map()
  const board = el('div', 'dag-board', svg)
  const metrics = el('div', 'row dag-metrics')
  const detail = el('div', '')
  detail.setAttribute('aria-live', 'polite')
  const viewport = el('div', 'dag-scroll', board)
  const panel = el('div', 'dag', metrics, viewport, detail)
  let nodes = dag.nodes
  let selected = (nodes.find(n => n.tone === 'error') || nodes.find(n => n.tone === 'active') || nodes[0]).id
  const draw = () => drawEdges(board, svg, buttons, nodes, selected)
  const observer = new ResizeObserver(draw)
  observer.observe(board)
  function select(id) {
    selected = id
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === id))
    detail.replaceChildren(nodeDetail(nodes.find(n => n.id === id)))
    draw()
  }
  for (const [level, ids] of dag.layers.entries()) {
    const group = el('div', 'dag-layer')
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', '第 ' + (level + 1) + ' 层')
    for (const id of ids) {
      const card = button('dag-card', () => select(id))
      buttons.set(id, card)
      group.append(card)
    }
    board.append(group)
  }

  let signature
  function update(data) {
    const next = JSON.stringify(data)
    if (next === signature) return
    nodes = data.nodes
    const done = data.completed
    const progress = el('progress', '')
    progress.max = nodes.length
    progress.value = done
    progress.setAttribute('aria-label', '完成进度')
    metrics.replaceChildren(el('span', 'row', progress, '已完成 ' + done + ' / ' + nodes.length),
      el('span', '', '依赖就绪 ' + data.ready.length),
      el('span', '', '空闲名额 ' + data.available + ' / ' + data.maxParallel))
    for (const node of nodes) {
      const card = buttons.get(node.id)
      card.title = [node.id, node.title, node.label, node.waitingReason || node.reason].filter(Boolean).join(' · ')
      card.replaceChildren(el('span', 'row', el('span', 'mono', node.id), badge(node)),
        el('span', 'dag-title', node.title))
    }
    select(selected)
    // 多分支时首选节点可能在屏外。只在首次呈现时定位，不干扰后续滚动。
    if (!signature) {
      const card = buttons.get(selected)
      viewport.scrollLeft = card.offsetLeft - (viewport.clientWidth - card.offsetWidth) / 2
      viewport.scrollTop = card.offsetTop - (viewport.clientHeight - card.offsetHeight) / 2
    }
    signature = next
  }
  return { panel, update, observer }
}

function artifacts(task, files) {
  const items = documents.map(([name, label, symbol]) => {
    const file = files.find(f => f.name === name)
    const status = file?.error ? '不可用' : file?.exists ? '' : '未生成'
    const item = button('row file' + (status ? ' missing' : ''), () => openFile(name),
      icon(symbol), el('span', '', label, el('span', 'path mono', name)),
      status ? el('span', file?.error ? 'error' : 'muted', status) : icon('right'))
    if (file?.error) item.title = file.error
    return item
  })
  const count = files.filter(file => file.name.endsWith('.md') && file.exists).length
  return el('div', '', el('h2', 'row', icon('next'), '下一步'),
    el('p', 'callout ' + task.tone, task.next),
    el('div', 'row split', el('h2', '', '中间产物'), el('span', 'muted', count + ' / 6')),
    el('div', 'files', ...items.slice(0, 6)),
    el('h2', 'sub', '任务数据'), el('div', 'files', ...items.slice(6)))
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

const drawer = byId('drawer')
const article = byId('document')
const toggle = byId('toggle')
let projectId, taskId, shownTask, file, previousPreview, graph
let request, lastSync, initial = true

function openFile(name) {
  if (!shownTask) return
  file = name
  byId('file-name').textContent = documents.find(([path]) => path === file)[1]
  byId('file-path').textContent = shownTask.path + ' / ' + shownTask.id + ' / ' + file
  article.replaceChildren(el('p', 'muted', '正在读取文件…'))
  drawer.showModal()
  article.scrollTop = 0
  refresh()
}

function closeFile() {
  file = previousPreview = undefined
  drawer.close()
  byId('file-name').textContent = byId('file-path').textContent = ''
  article.replaceChildren()
}

function renderPreview(preview) {
  if (!file || preview?.name !== file) return
  if (previousPreview && previousPreview.content === preview.content && previousPreview.error === preview.error) return
  previousPreview = preview
  const top = article.scrollTop
  if (preview.error) article.replaceChildren(el('p', 'notice', preview.error))
  else if (!preview.content?.trim()) article.replaceChildren(el('p', 'muted', '文件内容为空'))
  else if (file.endsWith('.json')) article.replaceChildren(el('pre', '', preview.content))
  else article.replaceChildren(markdown(preview.content))
  article.scrollTop = top
}

// 分区比较快照，未变化时保留焦点、滚动位置和选中的文档文字。
const rendered = new Map()
function update(id, data, build) {
  const signature = JSON.stringify(data)
  if (rendered.get(id) === signature) return
  byId(id).replaceChildren(build())
  rendered.set(id, signature)
}

function page() {
  byId('overview').hidden = byId('scope').hidden = Boolean(projectId)
  byId('workspace').hidden = byId('back').hidden = !projectId
  toggle.setAttribute('aria-expanded', 'false')
  graph?.observer.disconnect()
  graph = undefined
  for (const id of ['overview', 'summary', 'plan', 'artifacts']) {
    rendered.delete(id)
    byId(id).replaceChildren()
  }
  if (!projectId) {
    rendered.delete('navigation')
    byId('navigation').replaceChildren()
  }
  window.scrollTo(0, 0)
}

// taskId 留空表示跟随项目指针，指定后始终固定浏览该任务。
function navigate(project, task) {
  closeFile()
  shownTask = undefined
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
    closeFile()
    projectId = taskId = shownTask = undefined
    page()
  }
  notice('warning', warning)
  if (!projectId) {
    update('overview', [projects, recent, status], () => overview(projects, recent, status === 503))
    return
  }
  const { task, tasks, dag, steps, files, preview, error } = detail
  if (shownTask?.id !== task?.id) closeFile()
  shownTask = task ? { id: task.id, path: project.path } : undefined
  update('navigation', [projectId, taskId, projects, tasks], () => navigation(projects, project, tasks))
  update('summary', [project, taskId, task, error], () => taskDetail(project, detail))
  update('plan', [task?.id, task?.planRevision, task?.planDigest, steps, dag?.layers], () => {
    graph?.observer.disconnect()
    graph = dag && diagram(dag)
    return task ? taskPlan(detail, graph) : ''
  })
  graph?.update(dag)
  update('artifacts', [task, files], () => task ? artifacts(task, files) : '')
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
byId('home').addEventListener('click', allProjects)
byId('back').prepend(icon('left'))
byId('back').addEventListener('click', allProjects)
byId('close').append(icon('close'))
byId('close').addEventListener('click', closeFile)
drawer.addEventListener('cancel', event => {
  event.preventDefault()
  closeFile()
})
drawer.addEventListener('click', event => {
  if (event.target === drawer && event.clientX < drawer.getBoundingClientRect().left) closeFile()
})
toggle.prepend(icon('expand'))
toggle.addEventListener('click', () => {
  toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'))
})

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh()
})
setInterval(() => {
  if (!document.hidden && !request) refresh()
}, 2000)
const skills = skillView({ byId, el, button, icon, notice })
byId('skills-link').prepend(icon('layers'))

/** 技能页独立加载，项目轮询不能覆盖正在编辑的模式或取回上一个项目的响应。 */
function showView(reload = true) {
  const active = location.hash === '#skills'
  byId('projects').hidden = byId('sync').hidden = active
  byId('skill-view').hidden = !active
  byId('scope').hidden = active || Boolean(projectId)
  byId('back').hidden = !active && !projectId
  byId('skills-link').setAttribute('aria-current', active ? 'page' : 'false')
  window.scrollTo(0, 0)
  if (active) {
    const outdated = request
    request = undefined
    outdated?.abort()
    closeFile()
    skills.open()
  } else {
    skills.close()
    if (reload) refresh()
  }
}
window.addEventListener('hashchange', showView)
showView()

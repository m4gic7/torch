import { once } from 'node:events'
import { readFile, realpath } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import { resolve } from 'node:path'
import { taskId } from '../core/task/schema.js'
import { documents } from './files.js'
import { snapshotReader } from './snapshot.js'
import { skillEndpoint } from './skills.js'

declare const __TORCH_WEB__: Record<string, string>

const host = '127.0.0.1'

async function assets() {
  const files = new Map<string, { type: string; body: string }>()
  for (const [name, type] of Object.entries({
    'index.html': 'text/html', 'app.js': 'text/javascript', 'skills.js': 'text/javascript', 'style.css': 'text/css',
  })) {
    const body = typeof __TORCH_WEB__ === 'undefined'
      ? await readFile(new URL(`./web/${name}`, import.meta.url), 'utf8')
      : __TORCH_WEB__[name]!
    files.set(name === 'index.html' ? '/' : '/' + name, { type, body })
  }
  return files
}

function localRequest(request: IncomingMessage) {
  const expected = `${host}:${request.socket.localPort}`
  const authority = request.socket.localPort === 80 ? host : expected
  const { host: hosts, origin, 'sec-fetch-site': site } = request.headersDistinct
  return hosts?.length === 1 && (hosts[0] === authority || hosts[0] === expected) &&
    (!origin || (origin.length === 1 && (origin[0] === 'http://' + authority || origin[0] === 'http://' + expected))) &&
    (!site || (site.length === 1 && (site[0] === 'same-origin' || site[0] === 'none')))
}

function validQuery(query: URLSearchParams) {
  for (const [key, value] of query) {
    if (query.getAll(key).length !== 1) return false
    if (key === 'projectId') {
      if (!/^[a-f0-9]{64}$/.test(value)) return false
    } else if (key === 'taskId') {
      if (!taskId.safeParse(value).success) return false
    } else if (key === 'file') {
      if (!documents.includes(value)) return false
    } else return false
  }
  return query.size === 0 || query.has('projectId')
}

/** 仅在本机开放工作台，管理动作限定在独立的全局技能接口。 */
export async function startDashboard(options: { project?: string; port?: string }) {
  const { port, project } = options
  if (port !== undefined && (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)) {
    throw new Error('端口须为 1 到 65535 之间的整数')
  }
  const files = await assets()
  const focus = project === undefined ? undefined : {
    path: resolve(project), canonical: await realpath(project).catch(() => null),
  }
  const snapshot = snapshotReader(focus)
  const skills = skillEndpoint()
  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    const send = (status: number, body: string, type = 'text/plain') => {
      response.writeHead(status, { 'Content-Type': type + '; charset=utf-8' }).end(body)
    }
    if (!localRequest(request)) return send(403, '只允许本机同源请求')
    if (request.url === '/api/skills') return skills(request, send)
    if (request.method !== 'GET') return send(405, '只允许 GET 请求')
    const url = request.url ?? ''
    const asset = files.get(url)
    if (asset) return send(200, asset.body, asset.type)

    // 直接匹配请求路径，避免 URL 归一化把带有 .. 的路径映射到合法接口。
    if (url.split('?')[0] !== '/api/snapshot') return send(404, '地址不存在')
    const query = new URLSearchParams(url.slice('/api/snapshot'.length))
    if (!validQuery(query)) return send(400, '快照参数无效')
    try {
      const { status, data } = await snapshot(query)
      send(status, JSON.stringify(data), 'application/json')
    } catch {
      send(500, '读取工作台数据失败')
    }
  })
  server.listen(Number(port ?? 0), host)
  try {
    await once(server, 'listening')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') throw new Error(`端口 ${port} 已被占用`)
    throw error
  }
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('无法获取工作台地址')
  return { server, url: `http://${host}:${address.port}` }
}

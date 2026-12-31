import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'
import { startDashboard } from '../../src/dashboard/server.js'
import { changeSkill } from '../../src/core/skill/service.js'

let home: string, skill: string, url: string, endpoint: string, server: Server, csrf: string
const standalone = { mode: 'standalone' }
const metadata = '---\nname: ui-review\ndescription: "<img src=x> 界面检查"\n---\n仅作资料'

async function list() {
  const response = await fetch(endpoint)
  expect(response.status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('no-store')
  const data = await response.json()
  expect(JSON.stringify(data)).not.toContain(home)
  return data
}

function send(body: string, headers: Record<string, string> = {}) {
  return fetch(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json', Origin: url, 'x-torch-token': csrf, ...headers }, body,
  })
}

async function post(data: object, status = 200) {
  const response = await send(JSON.stringify(data))
  const text = await response.text()
  expect(response.status, text).toBe(status)
  expect(text).not.toContain(home)
  return status === 200 ? JSON.parse(text) : text
}

beforeEach(async () => {
  home = mkdtempSync(join(realpathSync(tmpdir()), 'torch-skill-web-'))
  vi.stubEnv('HOME', home).stubEnv('USERPROFILE', home)
  const local = join(home, '.agents/skills/local')
  mkdirSync(local, { recursive: true })
  skill = join(local, 'SKILL.md')
  writeFileSync(skill, metadata)
  const dashboard = await startDashboard({})
  server = dashboard.server
  url = dashboard.url
  endpoint = url + '/api/skills'
  csrf = (await list()).csrf
})

afterEach(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()))
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true })
})

it('管理请求严格限定同源、会话、格式、动作和来源，原任务接口继续只读', async () => {
  expect((await fetch(endpoint, { method: 'POST', headers: { 'x-torch-token': csrf } })).status).toBe(403)
  expect((await send('{}', { Origin: 'null' })).status).toBe(403)
  expect((await send('{}', { Origin: 'https://example.org' })).status).toBe(403)
  expect((await send('{}', { 'x-torch-token': 'invalid' })).status).toBe(403)
  expect((await send('{}', { 'content-type': 'text/plain' })).status).toBe(415)
  expect((await send('[')).status).toBe(400)
  expect((await send('x'.repeat(16 * 1024 + 1))).status).toBe(413)
  expect((await fetch(endpoint, { method: 'DELETE' })).status).toBe(405)
  expect((await fetch(endpoint + '?file=SKILL.md')).status).toBe(404)
  expect((await fetch(url + '/api/snapshot', { method: 'POST' })).status).toBe(405)
  await post({ action: 'inspect', input: home }, 400)
  await post({ action: 'inspect', input: 'user:../../test' }, 400)
  await post({ action: 'inspect', input: 'https://example.org/test' }, 400)
  await post({ action: 'analysis', name: 'ui-review', revision: 0 }, 400)
  await post({ action: 'add', input: home, revision: 0, binding: standalone, token: '0'.repeat(64) }, 400)
  await post({ action: 'enable', name: 'ui-review' }, 400)
  await post({ action: 'discover', file: skill }, 400)
  expect(existsSync(join(home, '.config'))).toBe(false)
})

it('未登记项目也能预览和管理，冲突及旧确认不生效，更新移除保留原件', async () => {
  const [{ id: input, name }] = await post({ action: 'discover' })
  const preview = await post({ action: 'inspect', input })
  expect(preview).toMatchObject({ name, description: '<img src=x> 界面检查', revision: 0, files: ['SKILL.md'] })
  expect(JSON.stringify(preview)).not.toContain('仅作资料')
  expect(existsSync(join(home, '.config'))).toBe(false)
  const add = { action: 'add', token: preview.token, input, revision: 0, binding: standalone }
  await post({ ...add, token: '1'.repeat(64) }, 409)
  await post(add)
  await post(add, 409)
  const { skills: [entry], revision } = await list()
  expect(entry.binding).toEqual(standalone)
  expect(entry.analysis).toBeUndefined()
  const analysis = { digest: entry.digest, recommendation: 'replace' as const, reason: '适用', risk: '可能重复', overlap: '前端' }
  await changeSkill(name, revision, { action: 'analysis', analysis })
  expect((await list()).skills[0]).toMatchObject({ binding: standalone, analysis })
  await post({ action: 'disable', revision, name }, 409)
  const binding = { mode: 'enhance', phase: 'check', target: '前端检查' }
  await post({ action: 'configure', revision: 2, name, binding })
  expect((await list()).skills[0].binding).toEqual(binding)
  await post({ action: 'disable', name, revision: 3 })
  expect((await list()).skills[0].enabled).toBe(false)
  await post({ action: 'enable', name, revision: 4 })
  writeFileSync(skill, metadata + '新版')
  expect((await list()).skills[0].problem).toBeTruthy()
  const update = await post({ action: 'inspectUpdate', name })
  expect(update.previous.digest).toBe(entry.digest)
  expect(update.digest).not.toBe(entry.digest)
  await post({ action: 'update', name, token: update.token, revision: update.revision })
  const now = await list()
  expect(now.skills[0].binding).toEqual(binding)
  expect(now.skills[0].analysis).toBeUndefined()
  await post({ action: 'remove', name, revision: now.revision })
  expect((await list()).skills).toEqual([])
  expect(readFileSync(skill, 'utf8')).toBe(metadata + '新版')
  expect(existsSync(join(home, '.config/torch/projects.json'))).toBe(false)
})

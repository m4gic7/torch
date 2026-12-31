import { randomBytes } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { z } from 'zod'
import { bindingSchema, digestSchema, skillNameSchema, type SkillSource } from '../core/skill/model.js'
import {
  addSkill, changeSkill, discoverSkills, inspectSkill, inspectUpdate, isPublicSkillInput, listSkills, updateSkill,
} from '../core/skill/service.js'
import { readSkillRegistry } from '../storage/skill-registry.js'

const input = z.string().min(1).max(2048).refine(isPublicSkillInput)
const revision = z.number().int().nonnegative()
const name = skillNameSchema
const actions = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('discover') }),
  z.strictObject({ action: z.literal('inspect'), input }),
  z.strictObject({ action: z.literal('inspectUpdate'), name }),
  z.strictObject({ action: z.literal('add'), revision, input, token: digestSchema, binding: bindingSchema }),
  z.strictObject({ action: z.literal('update'), revision, name, token: digestSchema }),
  z.strictObject({ action: z.literal('configure'), revision, name, binding: bindingSchema }),
  z.strictObject({ action: z.enum(['enable', 'disable', 'remove']), revision, name }),
])

/** 本机入口只按发现标识选择，不把目录、正文和真实路径发送给浏览器。 */
function sourceInfo(source: SkillSource) {
  return source.kind === 'local' ? { kind: source.kind } : source
}

async function perform(data: z.infer<typeof actions>) {
  if (data.action === 'discover') return discoverSkills()
  if (data.action === 'inspect' || data.action === 'inspectUpdate') {
    const preview = data.action === 'inspect' ? await inspectSkill(data.input) : await inspectUpdate(data.name)
    const { previous, source, files, name, description, digest, token, revision, conflicts } = preview
    return {
      name, description, source: sourceInfo(source), digest, token, revision, conflicts, files,
      previous: previous && { digest: previous.digest, source: sourceInfo(previous.source), description: previous.description },
    }
  }
  if (data.action === 'add' || data.action === 'update') {
    // 确认串还会在服务层重新绑定内容和版本，最终落盘前在锁内复核。
    if ((await readSkillRegistry()).revision !== data.revision) throw new Error('技能注册表版本已变化，请刷新后重试')
    if (data.action === 'add') await addSkill(data.input, data)
    else await updateSkill(data.name, data)
  } else await changeSkill(data.name, data.revision, data)
  return { ok: true }
}

const maxBody = 16 * 1024
type Send = (status: number, body: string, type?: string) => void

/** 每次启动签发独立会话令牌。即使已有回环地址检查，也只接受浏览器同源 JSON 操作。 */
export function skillEndpoint() {
  const csrf = randomBytes(32).toString('hex')
  return async (request: IncomingMessage, send: Send) => {
    const json = (status: number, value: unknown) => send(status, JSON.stringify(value), 'application/json')
    try {
      if (request.method === 'GET') {
        const { revision, skills } = await listSkills()
        return json(200, {
          csrf, revision, skills: skills.map(s => ({
            ...s, source: sourceInfo(s.source), problem: s.problem && message(s.problem),
          })),
        })
      }
      if (request.method !== 'POST') return send(405, '不支持该方法')
      const headers = request.headersDistinct
      // Host 和 Origin 的具体取值已由 localRequest 限定。POST 不能省略 Origin。
      if (!headers.origin || headers['x-torch-token']?.length !== 1 || headers['x-torch-token'][0] !== csrf) {
        return send(403, '技能管理会话无效，请刷新页面')
      }
      if (headers['content-type']?.length !== 1 || !/^application\/json(?:;\s*charset=utf-8)?$/i.test(headers['content-type'][0]!)) {
        return send(415, '仅支持 JSON')
      }
      if (Number(request.headers['content-length']) > maxBody) return send(413, '请求过大')
      let bytes = 0
      const chunks: Buffer[] = []
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        bytes += chunk.length
        if (bytes > maxBody) {
          request.resume()
          return send(413, '请求过大')
        }
        chunks.push(chunk)
      }
      const result = actions.safeParse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))))
      if (!result.success) return send(400, '技能操作或参数无效')
      return json(200, await perform(result.data))
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof z.ZodError) return send(400, '技能操作或数据格式无效')
      send(409, error instanceof Error ? message(error.message) : '技能操作失败，请刷新后重试')
    }
  }
}

function message(text: string) {
  if (/^[A-Z_]+:/.test(text)) return '无法访问技能文件，请检查来源和权限'
  return text.split('：/')[0]!
}

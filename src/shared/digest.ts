import { createHash } from 'node:crypto'

/** 计算文本的 SHA-256 十六进制摘要。 */
export function digest(content: string) {
  return createHash('sha256').update(content).digest('hex')
}

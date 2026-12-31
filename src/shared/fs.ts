import { randomUUID } from 'node:crypto'
import { lstat, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** 仅缺失路径视作可补齐，权限等异常直接中止。 */
export async function inspect(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/** 自上而下预检目录，不跟随项目内的符号链接。 */
export async function checkDirectories(root: string, dirs: Set<string>) {
  for (const dir of dirs) {
    const info = await inspect(join(root, dir))
    if (info && !info.isDirectory()) throw new Error(`目标不是普通目录或为符号链接：${dir}`)
  }
}

/** 同目录临时写入再替换，保留原文件权限。 */
export async function replaceFile(path: string, content: string) {
  const temp = path + '.' + randomUUID() + '.tmp'
  const info = await lstat(path)
  if (!info.isFile()) throw new Error(`目标不是普通文件：${path}`)
  await writeFile(temp, content, { flag: 'wx', mode: info.mode & 0o777 })
  try {
    await rename(temp, path)
  } catch (error) {
    await unlink(temp)
    throw error
  }
}

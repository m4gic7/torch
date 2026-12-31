import { TaskService } from '../core/task/service.js'
import { fileTaskStore } from '../storage/task-store.js'

/** 任务与 DAG 命令始终使用本次请求指定的项目。 */
export function taskService(project: string) {
  return new TaskService(fileTaskStore(project))
}

/** 命令结果统一输出缩进两格的 JSON，便于脚本读取。 */
export function printJson(value: unknown) {
  console.log(JSON.stringify(value, null, 2))
}

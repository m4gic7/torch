[返回首页](../README.md) / 命令参考

# 命令参考

在已安装的项目根目录，用 `node .torch/scripts/torch.mjs` 加上本文列出的命令。开发 torch 时，在源码根目录用 `npm run --silent dev --` 或构建后的 `node dist/torch.mjs` 作为前缀。

```sh
node .torch/scripts/torch.mjs --help
node .torch/scripts/torch.mjs task --help
node .torch/scripts/torch.mjs task dag claim --help
```

## 安装与查询

| 命令 | 说明 |
| --- | --- |
| `init [path]` | 初始化并登记项目，保留已有内容 |
| `version [path]` | 查询当前脚本和项目安装版本 |
| `--version` | 只输出当前脚本版本 |
| `update [path] --dry-run` | 预览托管资源的变化 |
| `update [path]` | 使用当前脚本升级项目，详见[升级指南](installation.md#升级已有安装) |
| `status` | 返回工作区状态和当前任务摘要 |
| `task current` | 返回完整任务记录，未选择任务时为 `null` |

`init`、`version`、`update` 可用 `-C <path>` 代替位置参数。`status` 和各个 `task` 子命令支持在具体命令后加 `-C <path>` 或 `--project <path>`，默认使用当前目录。示例为 `node .torch/scripts/torch.mjs task list -C ../other-app`。

`status` 的 `state` 可能为 `not_initialized`（没有 `.torch/`）、`idle`（无当前任务）或 `active`（有当前任务）。后者的 `current` 是摘要。排查审批、版本或验收轮次时请用 `task current`。

## 项目登记与工作台

| 命令 | 说明 |
| --- | --- |
| `project add [path]` | 登记已有 torch 项目，省略路径时使用当前目录 |
| `project list` | 列出已登记的真实路径，含已失联的项目 |
| `project remove <path>` | 取消登记，保留仓库、任务和指针 |
| `dashboard` | 打开本机服务，默认显示所有已登记项目的总览 |
| `dashboard -C <path> --port 4310` | 从指定项目详情开始，两个选项均可独立使用 |

`init` 成功后会尝试登记。旧项目即使没有安装清单也可以手动加入。登记表 `~/.config/torch/projects.json` 只保存格式版本和去重后的项目路径。项目搬迁时，先用 `project list` 找到旧路径，用 `project remove` 移除后再 `project add` 新位置。

服务只监听 `127.0.0.1`，默认选取空闲端口。打开终端输出的地址即可查看任务和文件。前台每 2 秒刷新一次，切回标签页会立即刷新。查看历史不会改动当前任务。按 `Ctrl+C` 停止服务。

## 任务管理

日常工作可以直接用 [Codex 技能](workflow.md#六个技能)。想单独体验 CLI 时，可以从已安装项目里运行下面的命令。这个例子使用临时目录，避免切换原项目的当前任务。

```sh
demo="$(mktemp -d)"
node .torch/scripts/torch.mjs task create "增加状态筛选" -C "$demo"
node .torch/scripts/torch.mjs task current -C "$demo"
node .torch/scripts/torch.mjs task list -C "$demo"
```

| 命令 | 用途 |
| --- | --- |
| `task create <title>` | 创建并选中任务。`--complexity` 可选 `simple`、`normal`（默认）、`complex` |
| `task create <title> --switch` | 已有当前任务时，明确另建并切换 |
| `task list`、`task use <id>` | 列出任务，或切换到指定的未归档任务 |
| `task context implement`、`task context check` | 列出当前任务共享规范及角色资料 |
| `task submit`、`task approve` | 提交计划等待批准，在用户明确批准当前版本后记录批准 |
| `task replan` | 进入下一版规划，清除旧批准和依赖图 |
| `task start`、`task review` | 开始实施或返工，记录本轮执行证据后送审 |
| `task pass`、`task fail`、`task block` | 记录独立验收的通过、失败或阻塞结果 |
| `task complete`、`task archive` | 验收通过后完成，经用户确认后归档 |
| `task dag` | 查看和调度[有依赖的步骤](dag.md#查看与恢复) |

任务材料位于 `.torch/tasks/<id>/`。项目的 `.torch/templates/` 优先，缺少模板时使用内置版本。提交前填写 `prd.md` 中的验收标准和 `implement.md` 中的步骤。提交后要改计划或旧任务缺少摘要时，用 `task replan` 重新规划，再提交审批。

送审和验收都要提供与当前计划版本、轮次匹配的记录。CLI 检查材料一致性，用户批准和独立验收分别由用户与验收角色给出。完整格式见[核心工作流](../.torch/workflow.md)。

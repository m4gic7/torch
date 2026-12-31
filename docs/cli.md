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

服务只监听 `127.0.0.1`，默认选取空闲端口。任务视图只读，前台每 2 秒刷新一次，切回标签页会立即刷新。查看历史不会改动当前任务。顶部「技能管理」可更改全局技能，即使没有登记项目也可使用。按 `Ctrl+C` 停止服务。

## 全局技能

同一个用户只需引入一次。无需进入项目或创建任务，在任意目录用独立脚本的完整路径即可管理。已有项目可按[升级指南](installation.md#升级已有安装)更新 Codex 入口。

**通过 Codex 选择**　发送 `$torch-skill 分析 ~/my-skills/java-review 的适用范围，先不要引入`。当前会话检查第三方说明和已有能力，解释重叠、风险及推荐依据。确认前可以改选，也可以取消。推荐本身不修改设置。

**通过工作台选择**　运行 `node .torch/scripts/torch.mjs dashboard`，打开「技能管理 → 引入技能」，搜索本机技能或指定公开 GitHub 来源。预览后确认引入。工作台与 CLI 没有内置 AI 服务。显示「待分析」时，可复制「交给 Codex 分析」的请求发到活动会话。CLI 预览中的 `codexRequest` 用途相同。

| 模式 | 何时使用 |
| --- | --- |
| 独立 `standalone`（默认） | 点名或任务需要时按需使用，不绑定工作流阶段 |
| 增强 `enhance` | 在指定阶段补充某项专业能力，例如验收阶段检查 Java 事务 |
| 替换 `replace` | 在适用时接替指定阶段的同一专业方法，保留审批、DAG 和独立验收 |

增强和替换都需指定阶段 `--phase` 与专业目标 `--target`。同一阶段和目标只能启用一个替换者。阶段可选 `brainstorm`、`plan`、`research`、`architect`、`implement`、`check`、`finish`。Codex 还会结合实际文件与调用关系决定是否使用该技能。

### 用命令行引入

从已安装项目运行下面的示例。将 `dir` 改为包含 `SKILL.md` 的目录。只做预览时执行前两行即可。核对内容后，将 `TOKEN` 替换成预览返回的 `token`，再执行第三行。

```sh
dir="$HOME/my-skills/java-review"
node .torch/scripts/torch.mjs skill inspect "$dir"
node .torch/scripts/torch.mjs skill add "$dir" --confirm TOKEN --mode enhance --phase check --target java-review
```

省略 `--mode`、`--phase`、`--target` 即按独立模式引入。同名异源和 `torch-` 保留名会被拒绝。预览与确认之间如果内容或注册表已变化，请重新预览并核对差异。

| 命令 | 用途 |
| --- | --- |
| `skill discover` | 列出 `~/.agents/skills`、`~/.codex/skills` 可识别的本机技能，可用返回的 `user:` 标识作为来源 |
| `skill inspect <source>`、`skill add <source>` | 预览来源、内容、资源、摘要和冲突。只有 `add` 加 `--confirm <token>` 才登记 |
| `skill list` | 查看注册表修订号 `revision`、当前模式、分析记录及失效原因 |
| `skill configure <name> --revision <n> --mode standalone` | 改回独立模式。其他模式另附阶段和目标 |
| `skill enable <name> --revision <n>`、`skill disable <name> --revision <n>` | 启用或禁用 |
| `skill analyze <name>` | 获取重分析请求。附 `--revision <n> --analysis '<JSON>'` 可保存本次建议，不改变模式 |
| `skill update <name>` | 预览新旧差异。附 `--confirm <token>` 确认更新，保留启用状态和模式，内容变化后旧分析失效 |
| `skill remove <name> --revision <n>` | 解除登记，仅回收未被修改且无引用的托管副本 |
| `skill candidates [--phase <phase>]` | 列出可选摘要及跳过的失效项。省略阶段时只列独立技能 |
| `skill read <name> --expect <digest>` | 核验候选的完整内容摘要后读取正文和资源清单 |

修改时用最近一次 `skill list` 返回的 `revision` 替换 `<n>`。`add` 确认时也可附 `--analysis`。分析 JSON 由 Codex 根据预览生成，包含完整摘要 `digest`、建议模式 `recommendation`、理由 `reason`、重叠 `overlap` 和风险 `risk`。

### 来源与存储

- 全局登记写入 `~/.config/torch/skills.json`。本机目录只读引用，禁用和移除只影响 torch 的选用，不会删除原件或更改 Codex 的原生技能发现。入口链接会记录真实目标，包内链接会被拒绝。
- 公开 GitHub 来源可写成 `github:owner/repo/目录#ref` 或 `https://github.com/owner/repo/tree/main/目录`。省略 `#ref` 使用仓库 HEAD。确认后按固定提交取回的文件保存在 `~/.config/torch/skills/<digest>/`，不会自动运行第三方脚本。匿名请求遇到限额时可稍后重新预览。
- 每个技能最多 256 个文件和目录项，单个文件最多 2 MiB，总计最多 8 MiB。GitHub 每次取回的超时为 30 秒。来源失联、链接改向或内容漂移时会跳过该技能，核对原件后再更新或重新引入。

## 任务管理

日常工作可以直接用 [Codex 技能](workflow.md#内置技能)。想单独体验 CLI 时，可以从已安装项目里运行下面的命令。这个例子使用临时目录，避免切换原项目的当前任务。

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

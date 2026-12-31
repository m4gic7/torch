[返回首页](../README.md) / 安装与升级

# 安装与升级

按[快速开始](../README.md#快速开始)构建一次，得到 `dist/torch.mjs`。下文从 torch 源码目录运行命令，以旁边的 `../my-app` 作为目标项目。也可以把脚本复制到另一台装有 Node.js 22.12 或更高版本的机器上使用。

## 首次安装

```sh
node dist/torch.mjs init ../my-app
node dist/torch.mjs status -C ../my-app
```

`init`、`version` 和 `update` 接受位置参数或 `-C <目录>`，二选一。省略路径时操作当前目录。如果你已经进入业务项目，可以用 `node /path/to/torch.mjs init` 安装。

| 目标项目中的路径 | 用途 |
| --- | --- |
| `AGENTS.md` | 在原文后追加带有 `torch:start` 和 `torch:end` 标记的 Codex 入口 |
| `.codex/agents/`、`.agents/skills/` | 五个协作角色和七个内置技能，含 `$torch-skill` 管理入口 |
| `.torch/scripts/torch.mjs` | 带有工作台和模板的独立脚本 |
| `.torch/workflow.md`、`.torch/templates/` | 工作流和五份任务文档模板 |
| `.torch/spec/` | 只补齐缺失的规范索引和通用规范模板，保留已有规则 |
| `.torch/install.json` | 安装版本及托管内容摘要，升级时用于识别本地改动 |
| `.torch/tasks/`、`.torch/.current-task` | 任务材料和当前任务指针，创建任务后才有指针 |

重复执行 `init` 会跳过相同内容，补齐缺失资源。同名文件内容不同、托管标记异常或路径检查失败时，预检会中止本次写入。安装不会复制源码仓库的任务、项目规范或 Git 配置。

安装成功后，torch 将真实路径登记到本机工作台。如果终端提示“安装已成功，项目登记失败”，修复提示中的配置问题后执行 `node dist/torch.mjs project add ../my-app` 即可。详情见[项目登记](cli.md#项目登记与工作台)。

独立脚本内嵌管理命令和工作台，不包含你的第三方技能或注册表。同一用户的项目共享[全局技能](cli.md#全局技能)。旧项目需要按下文升级脚本、入口和角色指引，已有技能无需重新引入。换到另一台机器时需在该机器上重新选择来源。

如果团队希望共享工作流并把任务留在本机，保留安装资源和清单，在业务项目的 `.gitignore` 加入以下条目。`init` 不会修改 Git 忽略规则。

```gitignore
.torch/tasks/
.torch/.current-task
.torch/.current-task.*.tmp
.torch/.task.lock
```

## 升级已有安装

先备份项目，避免升级期间并发修改文件。在你要使用的新版 torch 源码目录重新构建并预览。

```sh
npm run build
node dist/torch.mjs version ../my-app
node dist/torch.mjs update ../my-app --dry-run
```

- `version` 返回调用脚本的 `cliVersion` 和项目的 `installedVersion`。缺少清单时后者为 `null`。`--version` 只显示脚本自身版本。
- 升级内容来自正在运行的脚本。同一版本号的不同构建也可能有差异。命令不会联网获取新版。
- 预览列出将创建的 `created`、将更新的 `updated` 和无需修改的 `unchanged`。确认目标路径和文件列表后再执行升级。

```sh
node dist/torch.mjs update ../my-app
```

升级只替换仍匹配旧摘要的托管内容，保留 `AGENTS.md` 标记外的指令、项目规范、任务和指针。它会补齐缺失的托管资源，保留已停止分发的文件，也不会重新登记项目。需要补齐空白规范模板时，用相同构建再运行 `init`。

## 出现冲突时

| 情况 | 处理方式 |
| --- | --- |
| 本地改过托管内容 | 用新版脚本在空目录执行 `init`，逐项比对。把需要保留的规则移到项目规范或入口标记外，核对备份后再预览。没有强制覆盖选项。 |
| 托管标记缺失、重复，清单损坏或路径含符号链接 | 先检查报错路径，用备份恢复正确的入口、清单或普通文件。避免手工猜测摘要。 |
| 旧安装没有清单 | 保留原有的 `.torch/scripts/torch.mjs`。已有托管内容与新构建一致时可直接补建清单，有差异时先备份并比对。 |
| 升级写入中断 | 文件逐个替换，清单最后写入。可用同一构建重新预览和重试。如果有残缺文件，先核对备份。整批改动不会自动回滚。 |

**旧名称下的项目**使用独立目录。`init` 和 `update` 不会迁移旧数据。请先用原脚本收尾，备份已有规范和任务记录，再核对旧的 `AGENTS.md`、角色和技能，避免两套工作流同时生效。

# torch

本项目按需使用 torch 管理正式开发任务。始终保留用户已有改动，不自动提交或推送。

## 开发任务入口

先看用户明确意图，再看适用的项目约定，最后由 Codex 按实际影响和风险判断。无需用户选择任务流程。处理改动请求或操作任务前读 `.torch/workflow.md` 第 4 节。

- 问答、建议、查代码和排查原因直接只读处理。新想法、方案比较和单独调用 `$torch-brainstorm` 默认只讨论。
- 独立、明确、可逆、易验证的低风险小改由主会话直接做，说明验证结果或限制。
- 以上都不走任务流程。提到 torch、匹配技能或存在无关任务，不触发查询当前任务、建单或切换。
- 用户明确要求建单或主动调用 `$torch-start` 时进入正式规划。实施复杂、高风险或项目规定须走正式流程的改动也要规划。已有正式任务的推进与变更沿用原流程。

主会话按意图读取项目 Skill，子角色只完成委派，不重复启动流程。

- 启动正式规划：`.agents/skills/torch-start/SKILL.md`
- 讨论想法或澄清正式计划：`.agents/skills/torch-brainstorm/SKILL.md`
- 继续正式任务、批准、调整计划或返工：`.agents/skills/torch-continue/SKILL.md`
- 收尾或归档：`.agents/skills/torch-finish/SKILL.md`
- 调研并初始化项目规范：`.agents/skills/torch-init-spec/SKILL.md`
- 增补、修订或废弃规范：`.agents/skills/torch-update-spec/SKILL.md`
- 引入、分析或管理本机全局 Skill：`.agents/skills/torch-skill/SKILL.md`

规范维护和技能管理不创建任务，不切换当前任务。规范草案未经用户确认不得写入。

用户点名技能或当前工作可能需要专项方法时，主会话按 `.torch/workflow.md` 第 4.1 节用 `skill candidates` 按需选择。无关问答跳过。每个角色只用交接给它的技能，不重复执行同一工作。

## 正式任务

规划先读 `.torch/spec/index.md` 并选择适用规则。执行与验收按工作流读取各自的规范。

在项目根目录运行。Skill 中的 `task ...` 和 `skill ...` 都是 CLI 参数，例如：

```sh
npm run --silent dev -- status
npm run --silent dev -- task current
npm run --silent dev -- skill list
```

已安装独立脚本时改用 `node .torch/scripts/torch.mjs` 作前缀。用 `task current` 获取完整记录，不以 `status` 摘要代替。任务目录为 `.torch/tasks/<id>/`。写入前核对当前 ID、版本和状态。命令失败时停止并报告，不手改状态或指针。角色不可用时说明阻塞，不冒充角色。

### 正式任务强制规则

- 主 Codex 会话负责协调用户、任务文件和 Agent 委派。
- 未经用户批准当前计划版本，不得实施。
- Implement 只修改明确批准的范围。
- Check 必须独立验收；没有 PASS 不得完成任务。

可用角色位于 `.codex/agents/`：`torch-plan`、`torch-research`、`torch-architect`、`torch-implement`、`torch-check`。

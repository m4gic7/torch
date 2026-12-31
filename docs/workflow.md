[返回首页](../README.md) / 使用指南

# 在 Codex 中使用 torch

打开[已安装 torch 的项目](installation.md)，直接告诉 Codex 你想做什么。问代码在哪里、比较方案，或者修正几处明确的错字，都可以直接处理。跨模块实施、修改权限逻辑等需要规划的工作会进入正式任务。你也可以用 `$torch-start` 主动建一个任务。

## 从需求到验收

以“给任务列表增加状态筛选”为例，先描述能观察到的结果。

> $torch-start 给任务列表增加状态筛选。只显示选中状态的任务，切换状态时回到第一页，清空后恢复全部结果。

1. **看计划。** 主会话组织规划，按需调研代码和设计方案。查看 `prd.md` 里的验收标准和 `implement.md` 里的步骤，确认筛选范围、分页行为及验证方式。
2. **批准具体版本。** 如果第 1 版符合预期，可以回复“批准 v1，开始实施”。要改范围就直接提出修改意见。回答澄清问题只会补充需求。
3. **查看进度。** 实施角色按批准范围修改，主会话把运行结果记到 `execution.md`。查询和控件可以在约定参数后[并行开发](dag.md)。
4. **核对结果。** 独立验收角色根据实际变更和测试逐条检查，证据写入 `check.md`。`FAIL` 退回修复，`BLOCKED` 等待补证，全部 `PASS` 才能完成。明确要求归档后，任务目录作为历史保留。

正式任务保存在 `.torch/tasks/<id>/`。主会话协调 [Plan、Research、Architect、Implement 和 Check](../.codex/agents/) 五个角色，CLI 负责校验材料和记录状态。工作流不会自动提交或推送代码。

## 换会话时

在同一项目里发 `$torch-continue 继续上次的任务`。Codex 会核对当前任务、计划版本、工作区和执行记录。等待批准的任务会再次展示计划，实施中的任务会先核对在途步骤，已完成的任务只需查看结果。

找不到预期任务时，先在项目根目录查询，再明确告诉 Codex 要继续哪个 ID。一个项目同时只指向一个当前任务。

```sh
node .torch/scripts/torch.mjs task current
node .torch/scripts/torch.mjs task list
```

## 内置技能

| 直接在 Codex 输入 | 用途 |
| --- | --- |
| [`$torch-brainstorm`](../.agents/skills/torch-brainstorm/SKILL.md) 第一版应该支持哪些筛选条件 | 先讨论取舍，单独调用时不会建单 |
| [`$torch-start`](../.agents/skills/torch-start/SKILL.md) 给任务列表增加状态筛选 | 启动规划，已有任务时先确认是否另建和切换 |
| [`$torch-continue`](../.agents/skills/torch-continue/SKILL.md) 继续上次的任务 | 按原阶段恢复，处理计划调整或返工 |
| [`$torch-finish`](../.agents/skills/torch-finish/SKILL.md) 总结验收结果 | 核对交付和证据，按需归档 |
| [`$torch-init-spec`](../.agents/skills/torch-init-spec/SKILL.md) 调研现有约定 | 从源码提取候选规范，确认后增量保存 |
| [`$torch-update-spec`](../.agents/skills/torch-update-spec/SKILL.md) 补充接口分页约定 | 检查重复与冲突，展示差异供你确认 |
| [`$torch-skill`](../.agents/skills/torch-skill/SKILL.md) 分析本机的代码审查技能 | 比较重叠和风险，推荐接入模式，按你确认的选择全局登记 |

技能管理不会创建或切换任务。Codex 会根据用户意图、实际改动和当前步骤选择相关能力，也可以全部跳过。在并行任务中，只有需要该技能的角色或节点才收到名称、摘要和用途。第三方技能不能代替审批、调度或独立验收。详见[全局技能](cli.md#全局技能)。

## 让项目规范参与实施和验收

首次使用可以先运行 `$torch-init-spec`。索引 `.torch/spec/index.md` 说明哪些模块适用哪些约定。通用规范放在 `common.md`，模块规范按需要添加。维护规范不会新建或切换任务。

规划时，Codex 按索引选取相关规范，写入任务目录里的 `context.json`。例如让实施和验收都遵守同一份约定。

```json
{
  "common": [{ "file": ".torch/spec/common.md", "reason": "通用开发约定" }],
  "implement": [],
  "check": []
}
```

`common` 供双方读取，`implement` 和 `check` 放角色专用资料。文件必须已存在，使用相对项目根目录的路径，不能通过符号链接引用。下面的命令显示去重后的文件路径和用途。

```sh
node .torch/scripts/torch.mjs task context implement
node .torch/scripts/torch.mjs task context check
```

计划提交后，已选规范和计划材料一起固定。要改动已选规范，先让 Codex 重新规划并再次提交确认。未选中的规范不影响这次批准。完整规则见[核心工作流](../.torch/workflow.md)。

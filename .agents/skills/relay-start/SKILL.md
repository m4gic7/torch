---
name: relay-start
description: 用户明确建单、主动调用本技能、要求实施复杂或高风险改动，或项目规定须走正式流程时，启动 DevRelay 正式规划。问答、讨论和一般低风险小改无需启动。
---

# 启动正式任务

执行任何任务命令前，先按根目录 `AGENTS.md` 和 `.devrelay/workflow.md` 第 4 节判断意图。用户主动调用 `$relay-start` 表示要求正式规划，自动匹配或提及技能不算。问答、讨论和轻量改动按该节直接处理，到此结束。推进已有任务转 `relay-continue`。

进入正式规划后，主会话按工作流第 5、11 节准备材料。完成第 3 步后先查证据。需要澄清或第 4 步发现未决问题时，转 `../relay-brainstorm/SKILL.md` 第 2 至 4 步，收敛后直接交回本技能第 5 步，不并行继续。其余情况依次执行第 4、5 步。

1. 执行 `task current`。有活动任务时展示 ID、标题和状态；若需求属于它，转 `relay-continue`。若是另一项工作，先等用户明确同意新建并切换，获准后才给下一步添加 `--switch`。
2. 按风险选择 simple、normal 或 complex，执行 `task create "简短标题" --complexity normal`，替换示例参数，将标题安全转义为单个参数。用返回的 ID 定位目录。恢复已有 planning 任务时直接从下一步开始。
3. 按工作流第 5.2 节先读取规范索引，选择与改动相关的规范，写入 `context.json`。用 `task context implement` 和 `task context check` 预览清单，向用户说明选用的规范。空白规范不产生要求，规范冲突先停下澄清。
4. 保留已有内容，参考 `.devrelay/templates/` 补全 `prd.md` 和 `implement.md`，写入原始需求。简单任务可由主会话规划，其余交 `relay-plan`。依据工作流第 5.2 节按需委派 `relay-research` 和 `relay-architect`，保存 `research.md`、`design.md` 后汇总。遇到影响验收的未决问题，保持 `planning` 并转入澄清。检查每条 AC 有对应 T 步骤、允许修改范围与验证方式，不能只留下模板占位符。
   有独立分支或需分步恢复时，按工作流第 5.2 节在实施计划中启用 DAG。核对各步骤的前置关系、文件冲突与并发上限。
5. 仅当 `planning` 且阻塞问题已清空、文档已齐全，执行一次 `task submit`。展示任务 ID、计划版本、目标、范围与非目标、关键决策、风险与延期项、AC、步骤及文档位置。有图时一并说明并行分支、汇合条件与上限。问“是否批准这个版本并开始实施？”然后停止。不得自行批准、实施或修改业务代码。用户回复后按 `relay-continue` 处理。

# torch v0.1 实现计划（仅适配 Codex）

**当前进度**　已完成单文件安装器、任务 CLI 和工作流，验证了独立项目安装与 Codex 技能发现。下一步是实际多角色协作验证，详见 [开发路线](README.md)。

**完成标准**　在已有项目中安装 torch 后，Codex 能直接回答问题、讨论想法、处理并验证低风险小改。正式任务能生成计划、等待批准、实施、独立验收、按需返工并经用户确认后归档。跨会话续办时能从任务文件恢复，不重复已完成的工作。

## 1. 设计边界

借鉴 Trellis 的工作流、文件化任务和按角色加载上下文。主 Codex 做协调者，不增加第六个 Agent。主会话负责与用户沟通、派发任务、保存文档和调用脚本；脚本管理状态转换，子 Agent 不自行推进状态。

| 角色 | 职责 | 权限 |
| --- | --- | --- |
| [Plan](<.codex/agents/torch-plan.toml>) | 整理需求、验收标准和实施步骤 | 只读 |
| [Research](<.codex/agents/torch-research.toml>) | 调研现有代码、复用点、影响范围和测试入口 | 只读 |
| [Architect](<.codex/agents/torch-architect.toml>) | 设计接口、数据结构、兼容和回滚方案 | 只读 |
| [Implement](<.codex/agents/torch-implement.toml>) | 在批准范围内修改业务代码和测试，汇报验证结果 | 工作区可写 |
| [Check](<.codex/agents/torch-check.toml>) | 基于实际变更和证据独立验收，不代替实施者修复 | 只读 |

第一版只支持单项目、单主会话、一个活动任务。允许保存多个任务并手动切换。不做多平台适配、并发任务隔离、Hooks、数据库、后台服务、自动 Git 提交或推送。使用 TypeScript + Node.js，CLI 与 Core 分离，文件存储实现 Core 的接口，任务模型集中在 Core，供未来页面复用。

## 2. 安装到业务项目后的目标结构

```text
project/
├── AGENTS.md                         # Codex 项目入口
├── .codex/agents/                    # 五个 torch-*.toml
├── .agents/skills/
│   ├── torch-start/SKILL.md
│   ├── torch-brainstorm/SKILL.md
│   ├── torch-continue/SKILL.md
│   ├── torch-finish/SKILL.md
│   ├── torch-init-spec/SKILL.md
│   └── torch-update-spec/SKILL.md
└── .torch/
    ├── workflow.md                   # 工作流规则的唯一来源
    ├── install.json                  # 安装版本和托管内容摘要
    ├── .current-task                 # 当前任务 ID，本地运行状态
    ├── scripts/torch.mjs             # 任务操作和状态校验
    ├── templates/                    # prd、research、design、implement、check 模板
    ├── spec/                         # index.md 及按需创建的项目规范
    └── tasks/
        └── 12-24-user-login/         # 归档后保留原目录
            ├── task.json             # 任务状态、批准版本和验收结果
            ├── prd.md                # 需求与验收标准
            ├── research.md           # 可选
            ├── design.md             # 可选
            ├── implement.md          # 实施步骤和验证方式
            ├── context.json          # 角色额外需要读取的资料
            ├── execution.md          # 实施记录
            └── check.md              # 验收证据及返工记录
```

## 3. 按顺序实施

### 阶段一：确定流程和文档

- [x] **01 定义五个角色。** 现有 TOML 暂不移动；实际发现、委派和权限验证放在第 16 步。
- [x] **02 编写工作流。** 按 `.torch/workflow.md` 第 4 节，在操作任务前依次考虑用户明确意图、项目约定和实际风险。问答只读、想法默认只讨论，独立明确、可逆易验证的低风险小改直接处理并验证。明确建单、项目要求正式流程或实施复杂、高风险改动时，进入正式规划，按需调研和设计，保留批准与独立验收。
- [x] **03 编写五份 Markdown 模板。** PRD 列出目标、非目标、边界、待确认问题和 `AC-01` 等验收编号；调研记录引用源码位置；设计说明方案、影响和风险；实施计划用 `T01` 等编号关联验收项、文件范围和验证方式；验收报告逐项记录结果、证据和未验证项。
- [x] **04 定义任务数据。** 约定 `task.json` 字段、初始值和版本。用一个登录功能示例验证每项 AC 都有对应的实施步骤及检查方式。

```json
{
  "version": 1,
  "id": "12-24-user-login",
  "title": "实现用户名密码登录",
  "status": "planning",
  "complexity": "normal",
  "planRevision": 1,
  "approval": {"approved": false, "revision": null, "approvedAt": null},
  "review": {"result": null, "round": 0},
  "createdAt": "2026-12-24T00:00:00+08:00",
  "updatedAt": "2026-12-24T00:00:00+08:00"
}
```

### 阶段二：实现任务管理

- [x] **05 在 `src/core/` 实现 TaskService，通过 CLI 暴露 `task` 子命令。** 实现 `create`、`list`、`current`、`use`。创建任务时生成任务目录、初始状态、PRD 和实施计划。已有当前任务时须明确添加 `--switch` 才能新建并切换。查询输出 JSON，失败返回非零退出码和明确原因。
- [x] **06 实现状态转换。** 增加 `submit`、`approve`、`start`、`review`、`pass`、`fail`、`block`、`replan`、`complete`。拒绝未批准就实施、未通过就完成；批准材料一致性见第 14 步。非法操作不得改变原状态。
- [x] **07 实现恢复和归档。** `current` 返回完整任务记录，恢复步骤由 Skill 判断；`archive` 只归档已完成的任务，保留文档并清理对应指针。指针失效时明确提示重新选择，不猜测当前任务。

```text
planning → pending_approval → approved → implementing → reviewing
reviewing → passed  → completed → archived
reviewing → failed  → implementing → reviewing
reviewing → blocked → 补齐证据后回到 reviewing
范围变化 → replan → planning（计划版本递增，旧批准和验收结果失效）
```

### 阶段三：接入 Codex

- [x] **08 编写根目录 `AGENTS.md`。** 简述项目入口、查询当前任务的方法和不可跳过的规则。完整流程只维护在工作流文档中。
- [x] **09 实现 `torch-start` 和 `torch-brainstorm`。** 主动调用前者启动正式规划，另建并切换前须获同意。后者单独调用默认只讨论。在正式规划中按需澄清并更新 PRD，最终由 `torch-start` 第 5 步提交一次，展示计划并等待批准。
- [x] **10 实现 `torch-continue`。** 仅在续办正式任务时读取当前任务、已有材料与工作区变更，核对批准版本后继续。若没有活动任务则列出可选任务。“继续”和回答澄清问题均不等于批准。
- [x] **11 实现 `torch-finish`。** 确认验收通过，汇总变更、测试、风险与待沉淀规范。按用户意愿归档，不自动提交或推送。

每个 Skill 放在 `.agents/skills/<名称>/SKILL.md`，包含 `name`、`description` 和执行指令。先验证显式调用，再验证自然语言触发。

### 阶段四：打通角色交接与返工

- [x] **12 实现上下文交接。** 通过 `task context implement` 和 `task context check` 获取公共与角色专属清单。提交后校验所选规范内容。
- [x] **13 增加项目规范。** 安装空白索引及通用模板，提供 `torch-init-spec` 和 `torch-update-spec`，用户确认后才保存项目规范。
- [x] **14 接入用户批准。** 主会话在明确批准后记录版本、时间和计划材料摘要；启动实施前重新核对。需求、设计、上下文或已选规范发生实质变化时重新规划和确认。
- [ ] **15 实现独立验收与返工。** Check 对照真实 diff 和每条 AC 验收。`PASS` 才能完成；`FAIL` 退给 Implement 定向修复后复验；`BLOCKED` 等待缺失证据。自动返工最多两轮，仍未通过则报告用户。无法调用独立角色时不得声称已经独立验收。

上下文示例：

```json
{
  "common": [{"file": ".torch/spec/index.md", "reason": "项目通用规范"}],
  "implement": [{"file": ".torch/spec/backend.md", "reason": "后端开发约定"}],
  "check": [{"file": ".torch/spec/backend.md", "reason": "验收接口兼容性"}]
}
```

### 阶段五：验证与交付

- [ ] **16 在真实 Codex 中验证。** 用独立示例项目检查五个角色的发现、调用、权限和结果回收，测试相关 Skill 和下表场景。
- [ ] **17 增加自动化测试。** 使用临时目录和 `Vitest` 覆盖任务创建、重复 ID、状态转换、旧批准失效、恢复、归档及异常路径。安装器完成后补充重复安装与用户文件保护测试。
- [x] **18 实现安装器。** 构建时按清单内嵌资源，提供 `torch init /path/to/project`。保留已有项目指令、角色、规范和历史任务，预检冲突，重复执行不重复插入入口。只分发运行资源。
- [ ] **19 编写 README。** 包含环境要求、安装、启动、批准、恢复、验收、归档、已知限制和故障排查。用一个干净示例项目按文档完整走一遍。

## 4. 最小验收清单

| 场景 | 通过条件 |
| --- | --- |
| 有活动任务时询问 torch 报错原因 | 只读排查，不要求选模式或切换任务 |
| `$torch-brainstorm` 比较删除历史数据的方案 | 只讨论，不建任务、不写 PRD、不提交审批 |
| 统一修正多处文案错字 | 直接修改并说明验证结果或限制，保留无关任务和指针 |
| 要求修改单个文件中的权限判断 | 进入正式规划。若明确拒绝建单，说明冲突，先讨论可行范围 |
| 修正文案时发现还需变更接口 | 停止扩大改动，说明已做事项和风险，再判断下一步 |
| `$torch-start` 新增待办，标题不能为空 | 从需求生成 AC 和实施步骤，批准后编码，独立验收通过后可按要求归档 |
| 重开会话后要求续办正式任务 | 恢复到原任务和原阶段，不重复创建任务或跳过批准 |
| 用户明确暂不实施 | 不调用 Implement，不修改业务代码 |
| 实现遗漏一条 AC | Check 指出差异，退回修复，复验保留前后证据 |
| 批准后变更范围 | 旧批准失效，新版本批准前不可继续实施 |
| 缺少关键证据或角色不可用 | 标记阻塞并解释原因，不伪造通过结论 |
| 已有项目重复安装 | 保留原有指令、规范、任务和用户配置，不重复写入 |

## 5. 参考资料

- [Trellis 官方仓库](https://github.com/mindfold-ai/Trellis) · [工作流源码](https://github.com/mindfold-ai/Trellis/blob/main/.trellis/workflow.md)
- [Trellis 架构说明（Beta）](https://docs.trytrellis.app/beta/advanced/architecture) · [运行流程（Beta）](https://docs.trytrellis.app/beta/start/how-it-works)
- [Codex 自定义子 Agent](https://developers.openai.com/codex/subagents) · [Codex Skills](https://developers.openai.com/codex/skills)

<h1 align="center">
  <img src="docs/assets/torch.svg" width="56" height="56" alt=""><br>
  torch
</h1>

<p align="center">
  给 Codex 的本地任务工作流。换个会话，接着上次的计划做。
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="docs/workflow.md">使用指南</a> ·
  <a href="docs/cli.md">命令参考</a> ·
  <a href="CONTRIBUTING.md">参与贡献</a> ·
  <a href="LICENSE">Apache-2.0</a>
</p>

假设你让 Codex 给任务列表加一个状态筛选。接口已经写完，页面还在改。第二天打开新会话，输入 `$torch-continue`，Codex 就能查到你批准了哪版计划、哪些步骤已经完成，以及还缺哪些验证。

torch 把需求、计划和验收证据写成 Markdown，把进度保存在项目的 `.torch/` 目录。你可以直接读文件，也可以在本机工作台查看多个项目。正式任务由你批准计划，再由独立角色验收。日常问答、方案讨论和明确的小修正可以直接处理。

## 快速开始

当前为 **Alpha 版**，仅适配 Codex。需要 Git 和 **Node.js 22.12 或更高版本**。从源码构建一次，就能把单文件脚本安装到多个项目。

```sh
git clone https://github.com/m4gic7/torch.git
cd torch
npx --yes pnpm@10.28.2 install --frozen-lockfile
npm run build
```

把 `../my-app` 换成你的项目根目录。第一次试用也可以保留这个名字，`init` 会创建缺失的目录。已有 `AGENTS.md` 会保留原文并追加入口，遇到冲突会在写入前停止。

```sh
node dist/torch.mjs init ../my-app
cd ../my-app
node .torch/scripts/torch.mjs status
```

新项目返回 `"state": "idle"` 就可以开始了。目标项目只需 Node.js，无需安装 torch 的开发依赖。已有旧版安装请先看[升级与冲突处理](docs/installation.md)。

## 在 Codex 里接力

用 Codex 打开刚才的 `my-app`，在对话中按需发送下面的消息。

| 时机 | 发给 Codex |
| --- | --- |
| 启动正式任务 | `$torch-start 给任务列表增加状态筛选，切换状态时回到第一页` |
| 看过第 1 版计划，确认范围和验收标准后 | `批准 v1，开始实施` |
| 换会话后 | `$torch-continue 继续上次的任务` |
| 查看交付结果 | `$torch-finish 汇总改动和验收证据` |

说“继续”会恢复原阶段。计划仍在等你批准时，Codex 会先展示计划。关闭会话后，torch 不会在后台派发新工作。

## 全局技能

想在多个项目复用同一份 Skill，可以告诉 Codex “`$torch-skill` 帮我分析本机的 Java 事务审查技能，看看和现有检查有哪些重叠”。Codex 给出理由和建议，由你选择独立（默认）、增强、替换或取消。

在本机引入一次，所有已接入新版 torch 的项目共用。只改前端文案时，Codex 会跳过 Java 事务审查。改到订单写入和回滚时，才考虑选用它。[了解来源、模式和命令](docs/cli.md#全局技能)。

## 查看工作台

在已安装的项目根目录运行下面的命令，打开终端输出的本机地址。按 `Ctrl+C` 停止服务。

```sh
node .torch/scripts/torch.mjs dashboard
```

![torch 工作台显示三个示例项目。状态筛选任务的查询和控件正在并行开发，联调等待两者完成。](docs/assets/dashboard.png)

图中使用示例数据。点击步骤可以查看等待原因，点击文件可以预览计划和验收记录。任务视图只读，浏览历史不会切换当前任务。顶部的「技能管理」可直接引入、配置、禁用或移除全局技能，无需先登记项目。

## 深入使用

- [安装与升级](docs/installation.md) · 查看写入的文件、预览更新、处理本地定制。
- [使用指南](docs/workflow.md) · 了解内置技能、跨会话恢复和项目规范。
- [并行任务示例](docs/dag.md) · 用四个步骤复现上图的依赖关系。
- [命令参考](docs/cli.md) · 查询任务、登记项目、启动工作台。
- [贡献指南](CONTRIBUTING.md) · 浏览源码、运行测试或[反馈问题](https://github.com/m4gic7/torch/issues)。

工作流设计受 [Trellis](https://github.com/mindfold-ai/Trellis) 启发。torch 采用 [Apache-2.0](LICENSE) 许可证。

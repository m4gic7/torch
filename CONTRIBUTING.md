[返回首页](README.md) / 贡献指南

# 参与 torch 开发

可以从修正文档示例、补充一个失败用例或修复具体问题开始。遇到问题时，请在 [Issues](https://github.com/m4gic7/torch/issues) 写明最短复现步骤、Node.js 版本、操作系统和使用的入口。公开日志与截图前，请移除令牌、个人路径和私有任务内容。

## 本地开发

需要 Git 和 Node.js 22.12 或更高版本。仓库用 pnpm 10.28.2 锁定依赖，以下命令从源码根目录执行。

```sh
npx --yes pnpm@10.28.2 install --frozen-lockfile
npm run --silent dev -- --help
npm run check
```

`npm run check` 依次执行 TypeScript 类型检查、单文件构建、Vitest 和 CLI 状态查询。开发时可以缩小测试范围。

```sh
npm test -- tests/installer
npm test -- tests/cli tests/core
npm run build
npm pack --dry-run --ignore-scripts
```

`npm test` 会先构建脚本。预览 npm 包时请确认包含 `dist/torch.mjs`、`package.json`、`README.md` 和 `LICENSE`。工作流资源、工作台页面和许可证文本都随脚本分发。

## 从哪里开始改

| 想改动的部分 | 源码入口 | 测试 |
| --- | --- | --- |
| 命令、参数、帮助 | [src/cli.ts](src/cli.ts) 组装 [src/commands/](src/commands/) | [tests/cli/](tests/cli/) |
| 任务状态、审批、依赖图 | [src/core/](src/core/) 中的[任务服务](src/core/task/service.ts)和[状态机](src/core/task/state-machine.ts) | [tests/core/](tests/core/) |
| 磁盘读写、项目登记 | [src/storage/](src/storage/) | [tests/storage/](tests/storage/) 和任务服务测试 |
| 初始化、升级、安装清单 | [src/installer/](src/installer/) | [tests/installer/](tests/installer/) |
| 只读工作台 | [src/dashboard/](src/dashboard/) 与 [web/](src/dashboard/web/) | [tests/dashboard/](tests/dashboard/) |

通用文件检查、原子替换和内容摘要放在 [src/shared/](src/shared/)。任务状态和验收结果复用[统一枚举](src/core/task/enums.ts)。公共方法和不直观的业务规则用简洁中文注释，具体见[开发约定](.torch/spec/common.md)。

## 修改工作流与安装资源

- [AGENTS.md](AGENTS.md)、[角色](.codex/agents/) 和[技能](.agents/skills/) 保留在 Codex 使用的项目路径。工作流规则集中在 [.torch/workflow.md](.torch/workflow.md)。
- [.torch/templates/](.torch/templates/) 存放任务模板。分发给新项目的空白规范来自 [templates/spec/](templates/spec/)。[.torch/spec/](.torch/spec/) 只描述本仓库的开发约定。
- [scripts/build.mjs](scripts/build.mjs) 只收集列出的资源。增加分发文件时，同步检查构建列表、安装预检和升级测试。在新目录试装，确认没有带入本机任务或项目规范。

## 在隔离目录验证安装

下面的脚本适用于 macOS 和 Linux。它会把项目和登记表都放在临时目录中，结束时会打印位置，便于检查安装结果。

```sh
npm run build
(
  set -e
  demo="$(mktemp -d)"
  export HOME="$demo"
  node dist/torch.mjs init "$demo/app"
  node dist/torch.mjs update "$demo/app" --dry-run
  node "$demo/app/.torch/scripts/torch.mjs" status -C "$demo/app"
  echo "$demo"
)
```

首次查询应为 `idle`，同一构建的升级预览中 `created` 和 `updated` 应为空。调试工作台时，在子 Shell 内追加 `node dist/torch.mjs dashboard` 即可使用同一份登记表。

## 提交 Pull Request

说明要解决的问题、对用户的影响和实际运行过的验证。改动命令、升级流程或任务格式时，补充兼容性说明和对应测试。页面改动可附示例数据截图。请将本地任务、当前指针和构建产物留在提交之外。

[CI](.github/workflows/ci.yml) 在 Node.js 22.12.0 和 24 上执行完整检查与打包预览。[早期实现计划](docs/history/v0.1.md) 供查阅设计背景。

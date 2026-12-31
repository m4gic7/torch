import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

// 只分发列出的资源，避免打包本地任务、个人配置或其他项目技能。
const files = [
  'AGENTS.md', '.torch/workflow.md',
  ...['plan', 'research', 'architect', 'implement', 'check'].map(role => `.codex/agents/torch-${role}.toml`),
  ...['start', 'brainstorm', 'continue', 'finish', 'init-spec', 'update-spec', 'skill'].map(skill => `.agents/skills/torch-${skill}/SKILL.md`),
  ...['prd', 'research', 'design', 'implement', 'check'].map(name => `.torch/templates/${name}.md`),
]
const assets = {}
for (const file of files) {
  assets[file] = await readFile(new URL(`../${file}`, import.meta.url), 'utf8')
}
// 安装时只分发空白规范，不能把本仓库已经确认的规则带到其他项目。
for (const name of ['index.md', 'common.md']) {
  assets[`.torch/spec/${name}`] = await readFile(new URL(`../templates/spec/${name}`, import.meta.url), 'utf8')
}
// 业务项目无需安装源码工程的开发依赖。
assets['AGENTS.md'] = assets['AGENTS.md'].replaceAll('npm run --silent dev --', 'node .torch/scripts/torch.mjs')

// 工作台页面只内嵌进运行脚本，不写入目标项目的安装清单。
const web = {}
for (const file of ['index.html', 'app.js', 'skills.js', 'style.css']) {
  web[file] = await readFile(new URL(`../src/dashboard/web/${file}`, import.meta.url), 'utf8')
}

// 业务项目只复制单个脚本，随脚本保留项目及内嵌依赖的许可证。
const licenses = []
for (const name of ['torch', 'commander', 'yaml', 'zod']) {
  const file = name === 'torch' ? '../LICENSE' : `../node_modules/${name}/LICENSE`
  const text = await readFile(new URL(file, import.meta.url), 'utf8')
  licenses.push(`// ${name}\n${text.trimEnd().replace(/^/gm, '// ')}`)
}

await build({
  entryPoints: ['src/cli.ts'],
  bundle: true,
  define: { __TORCH_ASSETS__: JSON.stringify(assets), __TORCH_WEB__: JSON.stringify(web) },
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'dist/torch.mjs',
  // Commander loads Node built-ins with CommonJS require.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  footer: { js: licenses.join('\n\n') },
})

# ADR-001: 纯前端确定性单页应用 + 单文件构建

- **Status**: Accepted (2026-12-20)
- **关联**: CHANGELOG 0.1.0、`docs/decisions/OPEN-DECISIONS.md`

## Background

有据 Agent是一个面向内容运营周报场景的分析工具演示版。演示必须能发链接给评审者直接打开，不依赖账号、后端、API Key 与网络；同一条输入在任何时候都要得出同一份结论，才能"每个结论都有据可查"。

## Decision

1. **前端**：React 19 + Vite + TypeScript，纯前端 SPA，hash 路由（`#/route`），可部署到任意静态托管。
2. **分析**：全部计算在浏览器内完成（`src/lib/dataset.ts` 解析、`src/lib/analysis.ts` 生成五类洞察、`buildReportCopyWithAdopted` 生成成稿文案），确定性、无随机、无网络请求。
3. **数据**：不上传服务器；CSV 在浏览器解析，`localStorage` 持久化数据集、请求与已采纳发现。
4. **设计系统**：全部颜色/字体/间距走 `:root` CSS Token，单一事实源 `docs/design/design-tokens.json`；界面为 macOS 浅色水玻璃。
5. **构建**：`vite-plugin-singlefile` 产出单文件 `dist/index.html`，离线可双击打开。
6. **验证**：每次改动跑 `tsc --noEmit`、`vite build`、`scripts/qa.mjs`、`scripts/qa-p0.mjs`，并留存截图。

## Consequences

- 正面：零后端成本；断网可演示；结果可复现；部署简单。
- 负面：无法做真实多用户协作与服务端存储；包体集中在单文件（约 3.25 MB，gzip 1.63 MB）。
- 约束：任何新能力（如 0.3.0 的 Agent 能力）**必须保留确定性离线回退**，不得让演示依赖外部服务是否可用。

# ADR-013: 工作区备份/恢复与证据引用关系

- **Status**: Accepted (2026-12-22)
- **关联**: `src/lib/workspaceBackup.ts`、`src/components/WorkspaceBackup.tsx`、`src/lib/useHashFocus.ts`、`src/components/WorkspaceBar.tsx`

## Background

本轮按用户点选的建议编号 5、6、9 实施：

- 5：工作区一键导出 / 导入；
- 6：证据引用继续向前，能到达决策简报 / PRD 的具体章节与反馈回归；
- 9：统一 README 中残留的旧术语，并给历史设计稿加状态说明。

## Decision

### 1. 作用域明确的本地工作区备份

- 新库 `workspaceBackup.ts` 的 `WORKSPACE_STORAGE_KEYS` 只有 6 个：`reportManualDraft`、`prdDraft`、`prdForm`、`evalRuns`、`agentFeedback`、`customEvalCases`。
- 格式固定为 `{ format: 'corollary-workspace-backup', version: 1, exportedAt, data }`，`data` 存原始 JSON 字符串。
- 导出不包含 `corollary:agent-settings`（内含 API Key）、上传的 CSV 会话、语言偏好和界面提示。
- 导入必须通过 format/version/data 检查、键名白名单、值类型与 JSON 合法性；只应用已知键；空备份或未知格式直接拒绝。确认后用 `window.location.reload()` 恢复所有页面状态。
- 清空只删 6 个工作区键并确认；API Key 与上传数据保持不变。
- 共享 `WorkspaceBar` 的「备份」详情面板承载导出（下载 `corollary-workspace-YYYY-MM-DD.json`）、导入（隐藏 file input）与清空；包含明确说明与错误区。样式与证据袋一致，移动端复用既有 bar 换行。

### 2. 证据引用关系

- `WorkspaceBar` 的证据袋每个发现改为可展开的 details：摘要行仍显示类型、标题、PRD 标记与引用数；展开显示引用列表。
- 引用来源：
  - 决策简报：当前采纳即属于对应发现节；链接 `#/report?focus=report-finding-{insightId}`。
  - PRD：`loadPrdDraft()` 的章节正文包含该发现标题（中/英任一）→ 每节链接 `#/prd?focus=prd-section-{sectionId}`；仅入选 evidenceIds 但未匹配正文 → 通用 PRD 链接并明确说明。
  - 内置评测：仅当前 `analysis.meta.source === 'sample'` 时显示“AI 质量 · 8 个黄金任务使用这份样本”，链接 `#/eval`。
  - 自定义回归：`EvalCustomCase.evidenceIds` 含该发现，或标题/指令/来源摘要/必须包含事实的文字提到该发现标题（至少 4 字符）→ 链接 `#/eval?focus=eval-regression-{caseId}`。
- 目标元素加稳定 id 与 `tabIndex=-1`：Report `<section id="report-finding-...">`、PRD `<section id="prd-section-...">`、EvaluationLab `<li id="eval-regression-...">`。
- 新 hook `useHashFocus` 监听 mount + hashchange，读取 `?focus=`，160ms 后对目标 `scrollIntoView({block:'center'})` 并聚焦。`useHashRoute` 的 `.split('?')[0]` 保证 query 不影响路由匹配。

### 3. 让反馈和证据真正关联

- `AgentTaskView` 在评分时从任务结果的标题/卡片/证据文字中匹配当前 5 条发现的标题与证据值（中英任一，至少 2 字符），写入 `AgentFeedbackEvent.sourceEvidenceIds`。
- `RegressionDraft` → `EvalCustomCase.evidenceIds` 继承该列表；旧事件无此字段时仍允许创建，显示 0 条证据或不显示该行。
- `cleanCustomCase` 将白名单字符串列表读回 `evidenceIds`；后续可以从证据袋直接跳到该回归用例。

### 4. 文档一致性

- README 旧章节中「报告协作」→「简报协作」，「报告页」→「决策简报页」，「报告预览」→「决策简报预览」，修正「决策简报版面」与帮助标题。
- `docs/design/page-prompts.md` 标题标为「早期界面提示词（历史记录）」，并在 `aqua-glass-design.md`、`design-direction.md` 顶部加历史说明与当前 README 指针；不再让六个路由 / 旧命名误导读者。

## Verification

- QA 第 28 段覆盖：base lineage（brief + golden eval）、brief focus 精确 id、PRD section focus、评分 sourceEvidenceIds、回归 evidenceIds、evidence bag 到回归用例 focus、备份导出数据键与计数、无 mock API Key、清空后仅工作区键消失且 key 保留、导入恢复、非法备份错误且不改数据。
- 2026-12-22：完整 QA 通过（71 requests / `failures none`）；重新部署 Cloudflare 成功，当前 Version ID `a9a7d18c-1b66-4ec4-bce7-cba77a7aa46c`（由 `wrangler deployments list` 确认 100% 流量）；重新打包 v0.4.0、推送 GitHub，并同步更新桌面简历的明析项目经历。
- 本轮 live browser check 未能在部署机重跑：后续环境 DNS 对 workers.dev 返回污染地址，HTTPS 连接被重置；上一版 `cbc...` 曾通过 live check。本结论不把未执行的线上浏览器回归写成已通过。
- 边界：`evidenceIds` 由标题/证据文字启发式匹配，不等于领域级引用溯源；自定义回归仍在内置黄金样本上重跑；`reportManualDraft` 可能因无手动编辑而缺席备份。备份不包含上传 CSV 与模型 Key。

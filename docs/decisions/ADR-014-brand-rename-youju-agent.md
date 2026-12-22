# ADR-014: 对外展示品牌更名为「有据 Agent」

- **Status**: Accepted (2026-12-22)
- **关联**: `src/components/Brand.tsx`、`src/App.tsx`、`index.html`、README、CHANGELOG

## Background

「明析 Corollary」中的 Corollary 对中文用户不够直观；用户需要更简洁、易懂、能在简历和面试中一句话讲清的名称。用户选定 **有据 Agent**。

## Decision

- 中文展示名统一为：**有据 Agent**；英文界面展示名为 **Youju Agent**。
- 页面 `<title>`、HTML meta、品牌字标、`aria-label`、Agent 助手标题、案例页介绍、导出的 Markdown/JSON 文件名、README、CHANGELOG、ADR/设计文档同步新名。
- 保留技术兼容标识：
  - `corollary:*` 本地存储键与 `corollary.lang`（防止已有 Key、反馈、评测与草稿丢失）
  - `corollary-workspace-backup` 备份格式与 `corollary` Worker 名称
  - 当前 `corollary.mingxi-corollary.workers.dev` 域名、GitHub 仓库 URL `freedom1232/Corollary`
  - CSS 类名、包名 `corollary`、环境变量 `COROLLARY_LIVE_URL` / `COROLLARY_LOCAL_URL`
- 个人简历及 `RESUME.md` 按用户要求**不参与本次更名**；后续用户明确要求时再单独同步。
- README 与 CHANGELOG 明确记录曾用名，避免历史读者困惑。

## Verification

- 构建后完整 QA 通过（71 requests / `failures none`）；重新生成 15 张 README 截图以反映新品牌；重新部署 Cloudflare，Version ID `196110d6-50ea-4241-99da-97a83a2be3a3`；重新打包并推送 GitHub。
- 技术保留项由 QA 原有 storage/backup 兼容断言覆盖；导出的工作区文件名已改为 `youju-agent-workspace-YYYY-MM-DD.json`，备份内部格式仍为 `corollary-workspace-backup` 以兼容旧备份。
- 本轮部署机网络对 workers.dev 的 DNS/HTTPS 仍不可用，未执行线上浏览器 live check；`pnpm check:live` 的品牌断言已更新，待可访问网络时运行。

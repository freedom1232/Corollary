# ADR-012: Cloudflare Workers 线上部署与同源模型桥接

- **Status**: Accepted (2026-12-22)
- **关联**: ADR-009、`worker/entry.js`、`wrangler.jsonc`、`scripts/check-live.mjs`

## Background

线上旧版 `https://corollary.mingxi-corollary.workers.dev/` 仍停留在 2026-12-20 的构建；本地 8788 虽能通过 `scripts/local-server.mjs` 调用智谱，但把静态 `dist/index.html` 直接上传到纯静态站点后，浏览器对智谱官方端点的请求仍会被 CORS 拦截。用户要求把最新版部署上线。

## Decision

### 1. Cloudflare Workers + Assets

- 复用已登录的 Cloudflare 账号下现有 Worker `corollary`，不新建项目、不更换域名。
- `wrangler.jsonc` 指定 `main: worker/entry.js`、`assets.directory: ./dist`、`assets.binding: ASSETS`、`assets.run_worker_first: ['/zhipu-api/*']` 和 `not_found_handling: single-page-application`。
- `pnpm deploy:cloudflare` = `tsc --noEmit && vite build && wrangler deploy`；本次发布 Version ID `cbc6950c-d590-41f8-89b5-bd96929d47c2`。

### 2. 线上同源智谱桥接

- `worker/entry.js` 仅处理 `/zhipu-api/chat/completions` 的 POST；其余路径交回 `env.ASSETS.fetch(request)`。
- 只允许同源 `Origin`（无 Origin 的非浏览器健康检查仍可到达）；要求请求自带 `Authorization`，原样转发到 `https://open.bigmodel.cn/api/paas/v4/chat/completions`。
- 限制请求体 1.5M 字符；未授权返回 401、跨源返回 403、错误方法返回 405、上游不可达返回 502；响应 `Cache-Control: no-store`。
- Worker 不保存、不记录 Key；不开第三方 CORS 代理；不在仓库写任何 Key 或账号凭据。
- 前端已有 `requestBaseUrl()` 把默认智谱官方 base URL 映射到同源 `/zhipu-api`，因此本地 Vite、本地 preview 与线上 Worker 共用同一个请求路径。

### 3. 验证

- `wrangler deploy --dry-run` 通过：1 个静态文件，Worker bundle 2.66 KiB gzip 0.96 KiB。
- 线上返回的 HTML 与本地 `dist/index.html` SHA-256 完全一致（2,787,733 bytes）。
- 从 workers.dev 同源发起真实小请求 `glm-4-flash`（`max_tokens:16`，仅 `OK`）返回 200、11 total tokens；无 Authorization 返回 401。
- `pnpm check:live` 覆盖：首页新文案与 4 步工作流、二次入口按钮字重 600、入口过渡的 holding/revealing、工作台前置提要、决策简报页、9 步指南、案例页真实评测记录（7/8→8/8）、PRD 10 节草稿生成、AI 质量规则基线 8/8、差评回归/反馈/红队面板、无 Key 代理 401、390 手机无溢出、console errors []、external requests []、failures []。
- 首个线上 `check-live` 的唯一失败是测试自身把「故意不带 Key 的 401 健康检查」记入 console error；改为未监控页面后再次全绿。没有产品逻辑改动。

### 4. 边界

- 线上真实模型调用依赖访客自己在浏览器设置里填写 Key；不提供共享 Key、不代管额度。
- 本次没有重新跑完整线上模型 8 题（真实 7/8→8/8 记录来自 2026-12-21 的 Edge 运行，完整 JSON 在 docs/eval/），线上只做一次极小的桥接连通性验证。
- 若需回滚，可在 Cloudflare 控制台/`wrangler rollback` 选择之前的部署版本。

## 2026-12-22 后续发布

- 新增工作区备份/恢复与证据引用后再次执行 `pnpm deploy:cloudflare`，成功返回 Version ID `a9a7d18c-1b66-4ec4-bce7-cba77a7aa46c`（当前 100% 流量）；`wrangler deployments list` 已确认该版本为最新部署。
- 本轮本地完整 QA 通过（71 requests / `failures none`），但部署机后续网络对 workers.dev 的 DNS 返回污染地址、HTTPS 被重置，无法在该环境重跑浏览器 live check；上一版 `cbc...` 的 live check 曾全绿。部署成功证据为 Wrangler 上传成功与当前 Version ID，而非本轮 live check。
- 2026-12-22 品牌更名「有据 Agent」后再次发布，成功返回 Version ID `196110d6-50ea-4241-99da-97a83a2be3a3`；本地构建与完整 QA 通过。线上域名、Worker 名和 API 路径继续沿用 `corollary`。

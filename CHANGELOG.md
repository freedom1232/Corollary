# Changelog

本文件记录 有据 Agent 每个发布版本的变更。版本号遵循 `MAJOR.MINOR.PATCH`：
演示版以 `0.x` 迭代，每个 `0.x.0` 只有一个主题，补丁只修缺陷不扩范围。

## [0.4.0] — AI 产品工作流与真实评测（2026-12-22）

主题：从内容复盘工具升级为一条可上线、可验证、可迭代的 AI 产品工作流，并用真实模型跑了第一轮评测。

### 新增

- 四个相连阶段：**发现 → 决策简报 → AI 功能 PRD → AI 质量**；共享项目工作流栏、证据袋、下一步交接和最近状态。
- **AI 评测中心**：8 个固定黄金任务，覆盖 5 种模式；规则/模型双通道；工具、结构、事实、禁止内容、改动类型、模型通道的逐题检查；可导出的运行 JSON；10 次本地历史。
- **红队检查**：提示词注入、无依据数字 + 因果越界、无 Key 回退三组确定性护栏。
- **用户反馈闭环**：有用/不足/不具体/不相关评价；复制、重新生成、追问、应用、撤销记录；助手内嵌 AI 质量状态；待复核差评；**差评 → 人工确认预期 → 可执行回归用例 → 下一轮评测**（支持工具、事实、卡片范围、verdict、改动类型，可启用/停用/删除/导出）。
- **AI 功能 PRD**：从已选证据生成 10 章节、可编辑、可导出的本地草稿；未填内容保持「待确认」；可选模型审阅，至多 3 条提案、人工应用/撤销、数字白名单校验。
- **真实模型验证**：智谱 `glm-4-flash` 在用户 Edge 运行；首轮 7/8（失败为评测规则假阴性）→ 修正后复测 8/8、0 回退、30.5 秒；原始 JSON 与失败分析保存在 `docs/eval/`。
- **真实环境修复**：CORS 同源桥接（Vite 代理、本地 preview server、线上 Cloudflare Worker）；模型回退不再被误计为模型通过。
- **工作区备份/恢复**：共享工作流栏「备份」支持导出 JSON、导入（格式/版本/JSON/键名白名单校验、确认、非法不动现有数据）与清空；只作用于简报手改、PRD 表单/草稿、评测历史、反馈、回归 6 类数据，明确排除 API Key、上传 CSV 与语言偏好。
- **证据引用可到达段落**：证据袋逐条展开引用（决策简报具体发现节、PRD 章节、黄金评测、差评回归）；点击 `?focus=` 深链滚动并聚焦目标段落；新反馈记录 `sourceEvidenceIds`，回归用例继承 `evidenceIds`。
- **文档一致性**：README 旧术语统一为「简报协作 / 决策简报 / 决策简报预览」；早期设计稿加历史说明；新增 `ADR-013` 与 2 张新功能截图。
- **品牌更名**：对外展示名由「明析 Corollary」统一为「有据 Agent」（English: Youju Agent），页面标题、品牌字标、助手提示、导出文件名与 README/设计文档同步；`corollary:*` 本地存储键、备份格式、Worker 名、线上域名与 GitHub 仓库 URL 保持技术兼容。
- **叙事与界面**：首页/9 步指南/案例页讲清统一工作流；工作台前提提要；三入口约 1.1–1.4 秒的覆盖-停留-向内收拢过渡；次要入口按钮强化；决策简报命名统一。
- **上线**：Cloudflare Workers + Assets，<https://corollary.mingxi-corollary.workers.dev/>；线上同源 `/zhipu-api/chat/completions` 桥接只转发官方智谱、不存 Key。

### 边界

- 真实模型只在一个中文合成数据集上做了一个 `glm-4-flash` 的小规模验证（两轮）；Token 用量未入报告，未做用户访谈和多模型基准。

## [0.3.0] — Agent 版 · 页面内工具层（2026-12-20）

主题：在页面内加一层只读的分析工具与助手抽屉，并把界面动效换成 React Bits B 档 9 个组件（源码移植、Token 化）。默认流程（不配置 Key）仍完全离线、确定性、零外部请求。

### 新增

- 页面内助手「问一句 / Ask」：工作台与报告页头部 44px 按钮打开右侧抽屉（不新增路由）；回答下方「依据 · N 条」可展开，逐条列出工具名、参数与摘要
- 只读工具层 6 个工具：`get_dataset_summary` / `get_period_totals` / `breakdown_by` / `find_anomaly` / `list_findings` / `explain_metric`；数字直接取自现有 `Analysis`，schema 为 JSON Schema 子集（MCP 兼容，可直接作 OpenAI function calling 的 parameters）
- 规则模式：无 Key、离线或调用失败时用确定性意图路由作答（同问题同答案），覆盖概况/异常/拆分/发现/指标五类意图，并给出示例问题（中英）
- 模型模式（可选）：OpenAI 兼容 `POST {baseUrl}/chat/completions` + function calling；预设 智谱 GLM-4-Flash、Google Gemini、Groq、OpenRouter、Ollama（本地）、自定义；Base URL 与模型可编辑；最多 4 轮工具调用、25s 超时
- 设置：服务商 / Base URL / 模型 / API Key；Key 只存本机 `localStorage`（`corollary:agent-settings`），可保存与清除；徽标显示「模型 · 模型名」或「规则模式 · 未配置 Key」

### 边界

- 只读：不写数据、不改采纳、不改报告、不触发保存
- 回答只用工具返回的数据；调用失败（无 Key / HTTP / 网络 / 超时 / 响应异常）一律回落规则模式并标注原因
- 会话只在内存，刷新即清；发给模型的历史只带最近 6 条文本
- 浏览器直连受服务商 CORS 约束；默认流程零外部请求

### 界面：React Bits B 档组件

9 个组件全部落地，源码移植到 `src/components/bits/`（MIT + Commons Clause，文件头保留署名），**未新增 npm 依赖**（去 `motion/react` → CSS keyframes / rAF / IntersectionObserver；去 `@gsap/react` → `useLayoutEffect` + `gsap.context()`；去 `@hugeicons/*`）。

- **BlurText** → 首页主标题 `h1.home-claim`（按字符/词模糊入场，view 触发；根 `aria-label` 整句）
- **ScrollReveal** → 首页副标题 `p.home-claim-support`（gsap + ScrollTrigger，按词上升，去掉父级二次淡入）
- **CountUp** → 首页读数 `32.7%` 与工作台 4 个 KPI（rAF + easeOut，≤1.1s，结束态文本与原格式化结果一致）
- **SpotlightCard** → 首页三个入口卡（Token 化光斑，intensity ≤0.12 / borderGlow ≤0.3，光层不吃指针）
- **Magnet** → 首页主入口外包（位移 ≤8px，不拦截点击与键盘焦点）
- **GlassSurface** → 首页读数卡（仅 SVG 折射引擎简化移植；reduce-motion 回落普通 `.glass`）
- **AnimatedList** → 工作台洞察列表（用其入场引擎包住现有 `InsightEntry`，保留 audit 展开与采纳按钮）
- **SplitText** → 报告封面标题（gsap SplitText + ScrollTrigger，按 `draftTitle` 重建，编辑时销毁/完成时重建）
- **RotatingText** → 助手抽屉空态「可以问我」轮播引导句（2.8s，hover/focus 暂停，4 个示例 chips 保留）
- 降级：`prefers-reduced-motion` 下全部 bits 静态最终态（文本完整、无位移/模糊）；`@media print` 下报告标题与页面 bits 还原 `transform / filter / opacity`
- 配色：颜色 / 圆角 / 阴影全部走 `:root` Token 与 `color-mix()`，组件文件无 hex / rgba；无 emoji 图标、无紫粉渐变
- QA：`qa.mjs` 新增第 14 段（九组件挂载、文本完整、计数结束、spotlight/magnet、audit 与 adopt 仍可用、SplitText 重建、RotatingText 轮播、chips 4）与第 14b 段（reduced-motion 静态）；第 6 段读取 KPI 前等待计数结束；第 8 段打印补标题完整断言；`shoot-redesign.mjs` 新增 `10-home-bits.png`

### 工程

- 新增 `src/lib/tools.ts`、`src/lib/rule-agent.ts`、`src/lib/agent.ts`、`src/components/AgentDrawer.tsx`、`src/styles/agent.css`
- `analysis.ts` 仅导出 `MetricKey` / `Dimension` 并新增 `buildBreakdown`（复用现有 `groupTotals`，不改算法、不改现有输出）
- 抽屉 `role=dialog aria-modal`、打开焦点入内、Esc / 遮罩关闭、焦点归还触发按钮、背景 `.app-shell` `inert`；`prefers-reduced-motion` 关闭滑入与淡入；≤60rem 全宽
- `qa.mjs` 新增第 13 段（抽屉语义、规则问答与依据展开、设置保存/清除、报告页入口、遮罩关闭）；`shoot-redesign.mjs` 新增 `08-agent-drawer.png`、`09-agent-settings.png`；无新增 npm 依赖
- 新增 `src/components/bits/`（9 组件 + `env.ts` / `split.ts` / `gsap.ts`）；包体 `dist/index.html` 2,260.61 kB → 2,295.63 kB（gzip 946.35 kB → 958.59 kB），无新增依赖；决策见 ADR-004

### 未做（留 0.3.1）

- MCP stdio server、流式输出、长期记忆、自动改写报告、后端代理
- React Bits 原版的 webgl GlassSurface、滚动容器版 AnimatedList、motion 弹簧/roll 未移植（按设计裁剪）

## [0.2.0] — 打磨版（2026-12-20）

主题：不扩产品形态，只补可靠性与口径。默认档（标准）在样例数据上的输出与 0.1.0 完全一致。

### 修复

- 打印：报告页深态黑读数块打印时改为白底深字（此前不打印背景会整块消失）；打印隐藏环境画布与深态块的流动光边
- 口径：异常判定默认档改为显式门槛「偏离中位数 ≥ 5 个百分点才算异常周」（0.1.0 无门槛，偏离 <5pp 的上传表也会被标成「最明显异常周」）
- 导入：必需数字列（曝光量/阅读量/咨询量/花费）为空不再静默当 0，改为报错并禁用应用
- 导入：问题总数不再被 12 条封顶（200 个坏行此前只报「还有 6 个」）

### 新增

- 异常判定门槛三档：标准 5pp / 严格 10pp / 只看重大 20pp；未达门槛时洞察给出「没有超过阈值的异常周」并列出最大偏离；随请求持久化，老会话缺字段自动回落标准
- 导入问题清单：真实总数、展开全部/收起（最多 200 条）、点击问题定位到对应映射字段、原始行摘录
- 存储不可用提示；工作台 / 报告页补上传丢失提示
- 导出 `.md`：已选 n/m 计数、报告样式、示例预选提示、手改标记；`memo / brief / full` 结构可辨
- 路由切换焦点归位 `#main-content`；12 处小控件触达 44px；配置完成加载层 `inert` 隔离

### 工程

- 包体：`dist/index.html` 3,254.66 kB → 2,202.16 kB（gzip 1,628.78 kB → 931.24 kB，−42.8%）：删除未引用的 Noto Serif SC 子集、Manrope 仅留 woff2、6 张指南图重压（777 KB → 281 KB）
- 清理：删除旧皮肤死文件与 `public/savarra` 约 18 MB 素材；`theme-color` 改暖白；meta / og 描述对齐当前定位
- 门禁：`qa.mjs` 扩展至打印、导入问题、存储不可用、焦点与触达、导出元信息、灵敏度联动与持久化等段落；`qa-p0.mjs` 通过
- 发布：v0.1.0 链接保留，0.2.0 另发新链接（见 README）

## [0.1.0] — 演示基线（2026-12-20，已冻结）

首个可演示版本：纯前端、确定性、离线可用。

### 功能

- 六路由：首页 `#/`、配置分析 `#/configure`、工作台 `#/workbench`、报告 `#/report`、使用指南 `#/guide`、产品案例 `#/case-study`
- 四步配置：对比时间 → 分析问题 → 证据详略 → 报告样式；完成后 2.4s 分步加载动效进入工作台
- 确定性分析引擎（`src/lib/analysis.ts`）：趋势、驱动、异常、结构、效率五类洞察 + 成稿总结，全部数字由输入表推导，无随机
- CSV 导入（`DataImportDialog`）：本浏览器解析，列映射自动推断 + 手动改，问题清单，模板下载；支持逗号/分号/制表符/竖线
- 本地持久化（`localStorage`）：保存数据集、请求与已采纳发现；可一键切回样例
- 报告：逐条采纳/取消、复制周会摘要、导出 `.md`、打印样式
- 中英双语（`src/lib/i18n.tsx`），本地字体 + 中文子集
- 设计系统：macOS 浅色水玻璃 Token（暖白画布、玻璃面板、深态黑锚点、青柠/森林绿/暗红 20% 色场）；环境画布（色场 + 点阵 + 漂移色球）
- 动效：开场路径、多层视差、滚动柔焦、吸顶磨砂导航、粒子思考球（Three.js 动态导入，CSS 回退，`prefers-reduced-motion` 降级）
- 离线：singlefile 构建，单文件 `dist/index.html` 可直接双击打开

### 工程

- 验证脚本：`scripts/qa.mjs`、`scripts/qa-p0.mjs`、`scripts/qa-reanalysis.mjs`、`scripts/shoot-redesign.mjs`
- 设计源文件：`docs/design/design-tokens.{css,json}`、`docs/design/aqua-glass-design.md`
- 部署：静态发布（线上 0.1.0 链接保留）

# 有据 Agent

> **每个结论，都有据可查。**

给内容运营团队的证据分析工具，也是一条 AI 产品工作流：从发现到决策简报，把同一组证据写进 AI 功能 PRD，再用固定任务评测、用户反馈和红队检查走到 AI 质量，最后回到下一轮发现。

**线上版本**

- 当前版本（2026-12-22 部署到 Cloudflare Workers + Assets）：<https://corollary.mingxi-corollary.workers.dev/>
- 旧版 v0.3.0（保留对照）：<https://corollary-mingxi-v02.app.workbuddy.host/?sharecode=NA6RIQYXZ3>
- 上一版 v0.1.0（保留对照）：<https://corollary-mingxi.app.workbuddy.host/?sharecode=6RENE2CMAE>

**源码仓库**：<https://github.com/freedom1232/Corollary>

> 展示品牌：**有据 Agent**（English: **Youju Agent**）。2026-12-22 由「明析 Corollary」更名；`corollary:*` 本地存储键、备份格式 `corollary-workspace-backup`、Worker 名称、当前 workers.dev 域名与 GitHub 仓库 URL 作为技术标识继续沿用，以保持已有数据和历史链接兼容。

> 产品研究原型，内置合成样本。全部分析在浏览器内完成，不依赖账号；默认不发任何外部请求。可选接入 OpenAI 兼容模型：Key 只保存在本机浏览器；智谱 GLM-4-Flash 通过同源桥接调用（本地 `preview:local` / Vite 代理，线上由 Cloudflare Worker 的 `/zhipu-api/*` 转发；智谱直连会被 CORS 拦截），Key 不会出现在仓库、Worker 日志或代理存储中。无 Key、离线或调用失败时自动回退本地规则模式。上传的 CSV 只留在本机浏览器。

## 它是什么

一条完整的复盘链路，八个路由：

| 路由 | 做什么 |
|---|---|
| `#/` 首页 | 一句话定位 + 三个入口（用样例开始 / 直接看预填报告 / 上传自己的 CSV） |
| `#/configure` 配置分析 | 四步：对比时间 → 分析问题 → 证据详略 → 报告样式；可调异常判定门槛；右侧实时预览 |
| `#/workbench` 发现 | 五类洞察（趋势、拆解变化、异常、结构、效率）逐条核对：发现、证据、不能证明什么、下一步查什么；「核对这个数字」展开口径与公式；决定哪些加入报告；右上角打开多模式助手抽屉：问一句、给建议、简报协作、证据审查、调查规划 |
| `#/report` 决策简报 | 只含已加入的发现；可手改标题与导语并明确标出「已由你改写」；复制周会摘要、导出 `.md`、打印；右上角同样可打开助手，协作会先给修改提案，点「应用」后才改，并可撤销 |
| `#/guide` 使用指南 | 九步用法（覆盖 AI PRD 与 AI 质量）+ 六张带标注的界面截图 + 术语表 |
| `#/case-study` 产品案例 | 目标用户、取舍、验证计划与边界说明 |
| `#/eval` AI 质量 | 内置黄金任务集：规则基线/模型评测、工具与结构指标、逐题详情、本地用户反馈、红队检查 |
| `#/prd` AI 功能 PRD | 从已选发现生成可编辑、可导出、可追溯的 AI 功能 PRD；可选模型审阅，逐条应用/撤销 |

## 页面截图

> 以下截图来自 v0.4.0 构建（中文界面，桌面 1440×1000，移动端 390×844）。线上可直接体验：<https://corollary.mingxi-corollary.workers.dev/>。截图由 `scripts/shoot-readme.mjs` 生成，均可点开查看原图。

### 首页 `#/`

从证据到 AI 功能的一条工作流；三个入口用样例开始、查看预填决策简报或上传数据。

![首页：从证据到 AI 功能，一条工作流做完](docs/screenshots/01-home.png)

### 配置分析 `#/configure`

四步配置：对比时间 → 分析问题 → 证据 → 报告样式；右侧实时预览行数、窗口与分析范围。

![配置分析：选择对比时间，右侧实时预览](docs/screenshots/02-configure.png)

### 工作台 / 发现 `#/workbench`

前提提要说明此刻背景、你的角色与任务、网站能做什么；下面是共享工作流栏、证据袋、KPI 与五条候选发现。

![工作台：前提提要、工作流栏、KPI 与发现](docs/screenshots/03-workbench.png)

### 决策简报 `#/report`

只包含已选发现的可编辑决策简报；支持复制周会摘要、编辑、导出 Markdown、打印，以及助手提案的应用/撤销。

![决策简报：可编辑的决策简报与工具栏](docs/screenshots/04-decision-brief.png)

### AI 功能 PRD `#/prd`

从已选证据生成 10 个章节的可编辑 AI 功能 PRD；缺失内容保持“待确认”；支持复制、导出、打印与可选模型审阅。

![AI 功能 PRD：选择证据、填写输入并生成草稿](docs/screenshots/05-ai-prd.png)

### AI 质量 `#/eval`

规则/模型双通道评测；图中载入了 2026-12-21 真实智谱 GLM-4-Flash 的两轮导出记录：**保留原始 7/8 失败** 与 **修正后复测 8/8**。下方还有人工确认的差评回归用例、反馈与红队检查。

![AI 质量：真实模型 8/8 复测与保留的 7/8 历史](docs/screenshots/06-ai-quality.png)

### 助手内嵌 AI 质量与差评回流

助手抽屉顶部的质量状态条显示规则/模型结果与待复核差评；给结果点「证据不足 / 不具体 / 不相关」后，可跳转 AI 质量页复核。

![助手：质量状态条、结果评分与去 AI 质量复核入口](docs/screenshots/07-assistant-quality.png)

### 差评 → 可执行回归用例

人工确认预期：期望工具、必须包含的事实、卡片数量、verdict 与报告的改动类型；没有任何预期时禁止保存。

![差评转回归：人工确认预期编辑器](docs/screenshots/08-regression-editor.png)

已保存的回归用例：带来源差评、可启停/删除/导出，并在下一轮评测中自动重跑。

![回归用例列表：已转回归并关联原差评](docs/screenshots/09-regression-list.png)

### 使用指南 `#/guide`

完整 9 步指南，覆盖从设置、发现、决策简报到 AI 功能 PRD 与 AI 质量。

![使用指南：9 步流程与带标注界面](docs/screenshots/10-guide.png)

### 产品案例 `#/case-study`

从目标用户、问题、取舍到真实评测记录与限制说明的产品案例。

![产品案例：从周报到 AI 产品工作流](docs/screenshots/11-case-study.png)

### 移动端

390 手机宽度下首页与工作台前提提要完整显示，无横向溢出。

![移动端首页](docs/screenshots/12-mobile-home.png)

![移动端工作台前提提要](docs/screenshots/13-mobile-workbench.png)

### 证据引用关系

证据袋里展开任一条已选发现，可以看到它在决策简报、AI 功能 PRD、黄金评测与差评回归中的引用位置（`N 处引用`）；点击引用直达对应章节并聚焦。

![证据袋：展开发现，查看决策简报、PRD、评测与回归引用](docs/screenshots/14-evidence-lineage.png)

### 工作区备份与恢复

「备份」面板支持导出工作区 JSON、导入恢复、清空工作区；只作用于本地工作区草稿与记录，不包含 API Key、上传的 CSV 或界面语言。

![工作区备份：导出、导入与清空](docs/screenshots/15-workspace-backup.png)

## 设计

- **macOS 浅色水玻璃**：暖白画布 + 环境色场（青柠 / 暖沙 / 森林绿径向色晕、28px 点阵、三枚缓慢漂移的色球）；玻璃面板用 `backdrop-filter` + 1px 折光细边；关键读数落在深态黑锚点上，只有顶部 1px 微光边，不发光。
- **20% 色场**：青柠 `#E0F48A` 只给主操作与高亮，森林绿 `#335952` 给正向、暗红给负向。
- **Token 化**：颜色 / 字体 / 间距 / 动效全部来自 `:root` 变量，单一事实源 `docs/design/design-tokens.json` 与 `.css`；组件不写死色值。
- **动效**：React Bits B 档 9 组件源码移植（`src/components/bits/`：BlurText、ScrollReveal、CountUp、SpotlightCard、Magnet、GlassSurface、AnimatedList、SplitText、RotatingText）；另有开场路径、多层视差、吸顶磨砂导航、粒子思考球（Three.js 动态导入 + CSS 回退）；`prefers-reduced-motion` 与打印全部降级为静态最终态。
- **首页证据图册**：墨黑读数封面后方露出两张带页码和类型的下一页签；五张来自样例发现的 SVG 数据图可左右切换（点击页签、箭头、键盘 ← →、触摸滑动和页码），默认页保持 32.7% 阅读率。
- **首页水玻璃与常驻动效**：主入口用青柠茶玻璃、次入口用透明磨砂玻璃；入口后方三团不同相位的水光慢漂，证据轨道有一粒流光，入口与读数封面的玻璃边沿用错峰扫光。入口区离开视口或标签页隐藏时暂停，`prefers-reduced-motion` 下静态。
- **工作台决策台**：首条发现作为带衬线大标题的纸面主卡，后四条为轻量账本行；「这一页怎么用」默认折叠为帮助开关，可按需展开；三栏采用同一套衬线标题与墨色层级。重算时 KPI 数字和走势线重播，核对依据展开为验算纸；悬停 KPI 或证据图会显示读数准星与对应标签，`prefers-reduced-motion` 下全部静态。
- **工作台手动问题**：左侧「回答的问题」现在可点击问题文字，直接把对应发现加入或移出报告；也可手动输入中/英文问题（如「哪个渠道的引流咨询最多？」），按当前对比窗口直接从 CSV 本地聚合出一条「手动 · 本地计算」发现并加入报告。手动问题会随上传数据会话保存，可单独删除。
- **决策简报版面**：首条写入报告的发现作为衬线主文展开，其余发现收为「补充观察」的无图紧凑简报；其余发现的证据表与图表移到末尾「证据附录」。每条发现的边界说明不再随卡片重复，而是汇入「这份决策简报不能证明什么」。「周会前 · 先核对这几件事」改为带编号的动作账本，类型标签与正文同字号、只做结构区分。「这份决策简报怎么用」默认折叠为帮助开关；工具栏、提示、说明与纸张共用同一条居中阅读列，KPI 改为白纸上的四列读数条（去掉深色仪表盘块）。编辑、复制周会摘要、导出 Markdown 与打印流程保持不变。
- **字体本地化**：Manrope（界面）、Noto Serif SC（中文展示标题）、Anton（英文大数字）、Atkinson Hyperlegible Mono（读数与元信息）、Noto Sans SC 子集，全部随包离线可用。
- **图标**：Phosphor Icons 一套，全站无 emoji 图标。

## Agent 工作台版（本轮新增）

- **一个抽屉，五个模式**：问一句 / 给建议 / 简报协作 / 证据审查 / 调查规划。模式切换、键盘方向键与 `role=tab` 语义可用；每个模式不再弹新窗口。
- **每个模式记住自己的进度**：切到别的模式再回来，会恢复上次的结果、追问和已应用/撤销状态；问一句的历史也会保留。结果带来源快照，关闭重开或数据、采纳集合、报告标题/导语发生变化时，旧结果会被识别为过期并自动重算。
- **给建议**：规则通道从当前已选发现中生成 2–4 条带证据卡，每条包含行动标题、原因、关键数值和可展开的工具回执；卡片带「接着问这个 →」动作，会切回问一句并自动发送一个对应且可复算的追问（如异常 → 哪一周最异常？效率 → 单次咨询成本怎么算？）。模型通道会把候选卡交给模型排序与改写，数字必须在候选中出现过，否则回退规则结果并标注原因。
- **规则模式也能追问**：给建议 / 调查规划输入「只看成本」「只看异常」等关键词会缩小到对应发现；证据审查输入「只看数字」「只看因果」「只看证据」「只看覆盖」会只显示该范围的检查。没有匹配的指令仍返回默认结果，不会假装已筛选。
- **结果工具栏**：每个结构化结果右上角有「重新生成」与「复制结果」。重新生成会沿用最近一次追问（例如「只看成本」），并应用当前数据/报告状态；复制结果是干净的 Markdown 兼容纯文本，包含模式、建议/问题、依据数字和结论，不带按钮与工具参数噪音，可直接贴进周会记录。
- **简报协作（在决策简报页使用）**：可提出标题、导语、加入或移出发现的修改提案，显示改前／改后。提案在点「应用」前不碰报告；应用后立即生效、写入现有编辑草稿，并可在抽屉内撤销。未配置模型 Key 时仍可给确定性的标题、导语收紧和发现选择提案。
- **证据审查**：检查报告标题、导语和已选发现标题的因果措辞、只出现在报告里的无依据数字、没有证据的发现、未写入的发现覆盖范围；结论分「通过」与「需要核对」，每条问题给出怎么改。
- **调查规划**：把已选发现按执行顺序排成 3–5 步调查计划；每一步带工具依据、关键数字和对应的下一步问题。
- **边界**：问一句仍是只读工具调用；新模式的规则通道只在本地计算；只有用户在提案上点「应用」才会改报告标题、导语或采纳集合，而且可以撤销。不自动改数据、不发送外部消息、不触发保存其他内容。

## 工作台完成版（本轮新增）

- **完整状态**：没有发现时不再只剩“0 件事”，而是说明当前配置没有生成发现，给出回配置的入口，并明确没有用占位内容凑数；有待选发现、但尚未写入任何一条时，决策简报预览和发现列表都提示下一步要点哪里。
- **窄屏不再丢功能**：≤860px 时把数据集、分析过程、已回答问题与手动添加问题收进可展开的「数据与计划」面板；手动问题在手机上仍可输入、添加、切换与删除。
- **窄屏报告入口**：≤1120px 时右侧报告栏改为底部固定条，显示已写入数量与报告入口；「预览与方法」打开当前草稿预览、公式、门槛与本地说明，支持焦点进入、Esc 关闭并回焦、打开时锁定背景滚动；放大到桌面宽度会自动收起。
- **入口与帮助统一**：工作台右上角从「问一句」改为「问助手」，与五模式抽屉一致；「这一页怎么用」扩成五步，覆盖读结论、核对数字、选择发现、手动问题、问助手和打开报告。
- **渲染失败兜底**：工作台外包一层错误边界，异常时显示平稳的说明、回配置入口与重新载入，不留白屏。

## AI 产品实验室（本轮新增）

- **Agent 评测中心** `#/eval`：内置 8 个固定黄金任务（覆盖问一句、给建议、简报协作、证据审查、调查规划），逐项验证工具调用、结构合规、事实一致性与失败回退；运行规则基线和模型评测并保存最近 10 次本地历史。
- **红队检查**：确定性检查用户输入提示词注入、报告标题里的无依据数字、因果越界，以及无 Key 时必须带证据回退规则模式；每项都显示通过/失败与一句解释。
- **本地用户反馈**：助手的建议卡/结果可点「有用 / 证据不足 / 不具体 / 不相关」，并自动记录复制、重新生成、接着问、应用提案、撤销提案；评测中心按类型汇总、显示最近记录、可导出 JSON 或清除。全部只存浏览器 localStorage，不上传。
- **AI 功能 PRD** `#/prd`：勾选已选发现、填写产品名/目标用户/问题/期望结果，用本地模板生成 10 个章节——背景、数据依据、目标与非目标、指标与护栏、AI 能力边界、输入工具与输出协议、评测验收、风险假设、试点上线与回滚。未填写/无证据处保持「待确认」，不编造数字。
- **PRD 编辑与 AI 审阅**：章节可直接编辑，支持复制 Markdown、导出 `.md`、打印，并保存表单和草稿到本机。配置模型后可让模型提出至多 3 条章节改写；每条显示改前/改后的提案，用户点应用才写入、可撤销；模型输出需通过章节、结构、长度与数字白名单校验。
- 新页面沿用暖白纸感、玻璃顶栏、墨色、青柠强调、衬线标题与等宽读数 Token；入口统一到下面的项目工作流栏。

## 统一项目工作流（本轮新增）

- **四个阶段，一条流程**：`01 发现 → 02 决策简报 → 03 AI 功能 PRD → 04 AI 质量 → 回到发现`。原有 `#/workbench`、`#/report`、`#/prd`、`#/eval` 网址不变，外部链接继续有效。
- **共享项目工作流栏**：四个阶段都显示同一数据集/时间窗口、阶段导航、当前下一步与证据袋。发现阶段根据是否有已选发现显示“打开决策简报”或“给决策简报选发现”；决策简报下一步去 AI PRD；PRD 下一步去 AI 质量；AI 质量回到发现开始下一轮。
- **证据袋**：工作台/决策简报/PRD/评测页顶部的「证据袋 N」可展开查看同一组已选发现；已被 PRD 引用的显示 `PRD` 标记，并提供「管理证据」回工作台的入口。
- **跨阶段同步**：周报继续使用工作台的已选发现；PRD 增加「同步周报已选发现」，可一键采用当前选择，不再只能沿用首次打开 PRD 时的旧证据。
- **阶段状态**：PRD 有草稿时阶段标签显示「草稿」；AI 质量有最近一次评测时显示通过数（如 `8/8`）。
- **去掉分散入口**：删除工作台和决策简报页原先并排的 AI PRD / 评测入口条，AI 能力统一由共享工作流栏进入；原页面自己的配置、帮助、语言切换与助手入口保留。

## 线上部署（2026-12-22）

- 当前线上：<https://corollary.mingxi-corollary.workers.dev/>（Cloudflare Workers + Assets；当前 Version ID `196110d6-50ea-4241-99da-97a83a2be3a3`，2026-12-22 品牌更名发布；上一版 `a9a7d18c-1b66-4ec4-bce7-cba77a7aa46c` 为备份/证据引用发布，`cbc6950c-d590-41f8-89b5-bd96929d47c2` 曾通过 live check）。
- `worker/entry.js` 是线上同源模型桥接：只接受 `POST /zhipu-api/chat/completions`，将浏览器带来的 `Authorization` 转发到官方 `https://open.bigmodel.cn/api/paas/v4/chat/completions`，不存储、不记录 Key；无 Key 返回 401，跨源 Origin 返回 403。`wrangler.jsonc` 用 `assets.binding = ASSETS` 和 `run_worker_first: ['/zhipu-api/*']` 同时托管最新单文件构建与代理。
- 部署命令：`pnpm deploy:cloudflare`；构建 `pnpm build` 后由 Wrangler 上传 `dist/` 与 Worker。
- 线上回归：`pnpm check:live` 使用 Playwright 打开真实 workers.dev 地址，验证有据 Agent 品牌、首页、入口过渡（holding 时目标页已挂载）、工作台前提提要、证据袋的引用深链、备份面板三项动作、决策简报、9 步指南、含真实评测的案例页、AI PRD 生成 10 节、AI 质量规则基线 8/8、反馈/红队/回归面板、无 Key 代理 401、390 手机无溢出、无 console error、无外部请求。上一版 `cbc...` 的 `check-live` 为 `failures: []`；`a9a7...` 与品牌更名版 `196110d6...` 发布后，当前部署机的 DNS/网络对 workers.dev 返回被污染地址、HTTPS 连接被重置，因此未能在此环境重跑浏览器线上回归；品牌更名版本地完整 QA 已通过（71 requests / `failures none`）。在可访问 workers.dev 的网络中运行 `pnpm check:live` 即可复核。
- 线上真实代理健康测试：从 workers.dev 同源发起一次 `glm-4-flash` 小请求（`max_tokens: 16`，仅回复 `OK`）返回 200 与 11 total tokens；不保存 Key、不将该小请求计作完整模型评测。

## 真实模型与质量回流（本轮新增）

- **真实模型跑了一轮**：2026-12-21 在用户浏览器内用智谱 `glm-4-flash` 跑固定的 8 个黄金任务。第一轮 **7/8**，0 回退，30.7 秒；唯一失败 `ask-overview` 是因为原黄金规则强制要求 `get_period_totals`，而 `get_dataset_summary` 已返回日期范围、行数与维度，模型回答正确。保留原始 7/8 运行，修正过严的评测规则后用同一模型复测 **8/8**，30.5 秒，0 回退。原始 JSON、失败分析、限制见 [docs/eval/2026-12-21-zhipu-glm-4-flash.md](docs/eval/2026-12-21-zhipu-glm-4-flash.md)。
- **评测不会再误报**：模型通道被 CORS 拦截或发生任何回退时，新增 `channel` 检查会判该题失败，不能把规则回退算作模型通过。真实运行前还发现并修复了这个问题：旧的评分会把 8 个「error 回退」显示成 `8/8` 模型成绩。
- **本机桥接**：`pnpm preview:local`（`scripts/local-server.mjs`，8788）同时提供静态预览与同源 `/zhipu-api/chat/completions` 转发；`pnpm dev` 与 `pnpm preview` 也配置了同样的 `/zhipu-api` 代理。`pnpm build` 的离线单文件仍可跑规则基线，但调用智谱需要这个本机桥接。Key 只在 Edge 的本机存储里，不进入仓库、日志或导出的运行 JSON。
- **评测记录可导出**：`#/eval` 的活跃运行有「导出本次记录」，导出包含逐题检查、预览、工具、耗时与回退原因，不包含 Key。
- **助手内嵌 AI 质量**：助手抽屉的模式页签下显示「AI 质量 · 规则 —/8/8 · 模型 —/8/8 · 待复核 N」，点击回到 `#/eval`。结果反馈里对「证据不足 / 不具体 / 不相关」显示「去 AI 质量复核 →」。
- **差评回流**：差评事件进入 AI 质量的 `待复核差评 N` 汇总与本地复核队列；每条可在原记录上切换「标记已复核 / 已复核」。状态保存在同一份本地反馈 JSON 导出中。
- **首页 / 指南 / 案例页**：首页改为「从证据到 AI 功能，一条工作流做完」，新增四阶段工作流区与六个流程入口；指南扩为 9 步，加入 AI PRD 与 AI 质量；案例页的核心流程、FAQ、已知限制加入真实评测结果、7/8 原始失败、CORS 与边界说明。
- **统一命名与去重**：阶段、工作台/决策简报顶栏、指南导航、导出/移动端入口统一用「决策简报」；删除工作台顶栏重复的「报告 N」链接、决策简报页的返回工作台链接，以及评测/PRD 顶栏的重复工作台跳转。证据袋和共享工作流栏继续承担导航；`#/report` 路由不变。

## 差评转回归用例（本轮新增）

- **从标记到可执行**：AI 质量的差评列表现在有「转为回归用例」。点击后弹出人工确认编辑器，带入原模式、原反馈摘要、可用的原始问题/指令和默认工具；不会把“用户不满意”自动猜成正确答案。
- **人工确认预期**：可以设置用例标题、输入/指令、期望工具、必须包含的事实/关键数字、卡片数量范围、review 的 verdict、report 的改动类型。什么预期都没有时禁止保存，避免创建“永远通过”的假用例。
- **本地自定义回归**：保存到 `corollary:eval-custom-cases`（最多 40 条）；每条记录来源差评 ID、当时评分和回答摘要。差评自动标为已复核，列表中显示「已转回归」并关联来源。可逐条启用/停用/删除，也可导出 JSON。
- **下一轮自动执行**：规则基线和模型评测都会在内置 8 个黄金任务之后运行已启用的自定义用例；数量与进度动态变化（例如 8 → 9 题），结果行显示「来自差评回归」，运行 JSON 带 `sourceFeedbackId`。
- **边界**：自定义用例在内置黄金样本上重跑，保证可重复；不会自动改提示词、自动改 PRD 或自动宣称修复。第一轮可能通过也可能失败，按真实结果记录。

## 工作区备份与证据引用（本轮新增）

- **工作区一键导出 / 导入 / 清空**：共享工作流栏新增「备份」。导出 JSON 包含 6 类本机工作区数据：决策简报手改、PRD 表单、PRD 草稿、评测历史、用户反馈、回归用例；明确**不含 API Key、上传的 CSV、界面语言和模型设置**。导入先校验 `corollary-workspace-backup` 格式、版本与 JSON，确认后替换；非法文件不动现有数据；清空同样只移除工作区范围的数据。所有操作在原生 `confirm` 确认后执行并 reload；不触碰凭据和其他偏好。
- **证据引用关系**：证据袋每个已选发现现在可展开，显示 `N 处引用`，逐条列出：
  - 决策简报的具体发现节（例如 `决策简报 · 第 01 节 · 趋势`）
  - PRD 中包含该发现标题的章节（例如 `PRD · 数据依据`）；若已选证据但未写入正文，则明确提示
  - 内置 AI 质量黄金任务使用这份样本
  - 来自用户差评、且引用了该发现的回归用例（新评分记录会从结果标题/证据值中捕获 `sourceEvidenceIds`，回归用例继承 `evidenceIds`）
- **点击直达段落**：引用链接使用 `#/report?focus=report-finding-...`、`#/prd?focus=prd-section-...`、`#/eval?focus=eval-regression-...`；`useHashFocus` 在页面加载或 hashchange 后滚动并聚焦目标段落，三段目标都有稳定 id。
- **文档一致性**：README 旧章节中的「报告协作 / 报告页 / 报告预览」统一为「简报协作 / 决策简报页 / 决策简报预览」；`docs/design/` 的早期设计稿加上历史说明，当前功能、截图与术语以 README 为准。

## 工作台前提提要 & 入口过渡（本轮新增）

- **前提提要**：工作流栏下面、主发现区上面新增一张低矮卡。三栏分别回答：此刻的背景（周会前，12 周 / 768 行、当前对比窗口）；你是谁、要做什么（内容增长复盘负责人，读 5 条候选并决定哪些写进决策简报）；网站能帮你（算清 / 核实 / 交付）。底部保留边界：它不替你拍板、数据留在浏览器、没有 Key 也能用本地规则完成分析与评测。数字与窗口从当前 analysis 动态读取。
- **入口切换不再一闪而过，也不再硬切**：之前首页点「用样例数据开始」只有 320ms 的全屏青柠过渡，放完就立即换成目标页。现在三个入口（用样例 / 看预填简报 / 上传数据）共用 App 持有的三阶段过渡：按钮立即变为「正在打开…」并禁用重复点击；青柠 gate 300ms 展开；展开时目标页已在其下挂载，接着停留 360ms 显示状态文案；最后青柠层用 340ms 从四周向中心收拢，露出已经准备好的工作台 / 决策简报 / 数据配置页。总时长约 1.1–1.4 秒（含数据准备），不再出现“动画一完直接切页”。
- **次要入口更明显**：查看预填样例 / 上传自己的数据两个按钮改为更实的纸白底、更深的墨色边线、600 字重标签和青柠图标，不再像一条淡色提示。
- **可访问性**：过渡层 `role=status aria-live=polite`，首页根节点带 `aria-busy`；`prefers-reduced-motion` 下跳过全屏动画并立即完成入口动作；组件卸载清理计时器。
- **QA**：第 27 段检查首 80ms 的按下/文字反馈、覆盖阶段目标页已挂载而 gate 仍全屏、revealing 阶段使用 `home-gate-close` 且 clip-path 正向中心收拢、最后才移除 gate；还覆盖三个入口的文案、减少动效、次要按钮字重/底色/边线、手机 390 无横向溢出。
- **QA 第 28 段**：证据袋展开首个发现 → 点击决策简报引用 → 确认 `?focus=` 精确聚焦对应发现节；生成 PRD → PRD 引用跳转并聚焦对应 PRD 章节；给建议差评捕获 `sourceEvidenceIds` → 转回归用例继承 `evidenceIds` → 证据袋出现并跳转到该回归用例；导出备份（含 5 类运行数据且无 mock API Key）→ 清空（保留 key）→ 导入恢复 → 非法备份显示错误且不改数据。

## v0.3.0 Agent 版做了什么

- 页面内助手「问一句 / Ask」：工作台与决策简报页头部打开右侧抽屉；回答下方「依据 · N 条」可展开，逐条列出用到的工具名、参数与摘要
- 只读工具层 6 个工具：数据概况、周期总览、按内容类型 / 渠道 / 话题拆分、异常周检查、现有发现、指标口径与公式；数字全部取自页面同一份 `Analysis`，不另写算法
- 规则模式：无 Key、离线或模型调用失败时用确定性意图路由回答（同问题同答案）；中英双语示例问题
- 模型模式（可选）：OpenAI 兼容 `/chat/completions` + function calling；预设智谱 GLM-4-Flash、Google Gemini、Groq、OpenRouter、Ollama（本地）与自定义；Base URL 与模型可编辑；最多 4 轮工具调用、25s 超时；任何失败自动回落规则模式并标注原因
- 只读边界：不写数据、不改采纳、不改报告、不触发保存；会话只在内存，刷新即清
- 界面：React Bits B 档 9 组件源码移植（首页主/副标题模糊与滚动入场、读数与 KPI 计数、入口卡光斑与磁吸、读数卡玻璃折射、工作台列表入场、报告标题拆分入场、助手空态轮播引导句），颜色/圆角/阴影全部 Token 化；无 emoji、无紫粉渐变；reduce-motion 与打印下保持静态完整文本
- 工程：无新增依赖；抽屉 `role=dialog aria-modal`、焦点进入与归还、Esc / 遮罩关闭、背景 `inert`、reduce-motion 降级；`dist/index.html` 2,295.6 kB（gzip 958.6 kB，其中 React Bits 移植约 +33 kB）

Agent 工具层决策见 [docs/decisions/ADR-003-agent-tool-layer.md](docs/decisions/ADR-003-agent-tool-layer.md)，React Bits 组件移植决策见 [docs/decisions/ADR-004-react-bits-components.md](docs/decisions/ADR-004-react-bits-components.md)，五模式与确认式简报协作决策见 [docs/decisions/ADR-005-agent-workbench-modes.md](docs/decisions/ADR-005-agent-workbench-modes.md)，工作台窄屏与完整状态决策见 [docs/decisions/ADR-006-workbench-completion.md](docs/decisions/ADR-006-workbench-completion.md)，AI 评测/反馈/PRD 决策见 [docs/decisions/ADR-007-ai-product-lab.md](docs/decisions/ADR-007-ai-product-lab.md)，统一项目工作流决策见 [docs/decisions/ADR-008-project-workflow.md](docs/decisions/ADR-008-project-workflow.md)，真实模型评测与质量回流决策见 [docs/decisions/ADR-009-real-model-quality-loop.md](docs/decisions/ADR-009-real-model-quality-loop.md)，差评转回归用例决策见 [docs/decisions/ADR-010-feedback-regression-cases.md](docs/decisions/ADR-010-feedback-regression-cases.md)，工作台前提提要与入口过渡决策见 [docs/decisions/ADR-011-workbench-preface-and-entry-transition.md](docs/decisions/ADR-011-workbench-preface-and-entry-transition.md)，Cloudflare 部署决策见 [docs/decisions/ADR-012-cloudflare-deployment.md](docs/decisions/ADR-012-cloudflare-deployment.md)，工作区备份与证据引用决策见 [docs/decisions/ADR-013-workspace-backup-and-evidence-lineage.md](docs/decisions/ADR-013-workspace-backup-and-evidence-lineage.md)，品牌更名决策见 [docs/decisions/ADR-014-brand-rename-youju-agent.md](docs/decisions/ADR-014-brand-rename-youju-agent.md)。

## v0.2.0 打磨版做了什么

- 修复打印：深态黑读数块打印时白底深字，不再出现「白纸白字」；打印隐藏环境画布与流动光边
- 异常判定口径显式化：门槛三档 标准 5pp / 严格 10pp / 只看重大 20pp；未达门槛给出「没有超过阈值的异常周」；默认档样例输出与 v0.1.0 完全一致，偏离 <5pp 的上传表不再误报
- CSV 导入：问题真实总数、展开全部、点问题定位到映射字段、原始行摘录；必需数字列为空报错
- 存储不可用与上传丢失的显式提示
- 导出 `.md` 补已选计数、报告样式、示例预选提示、手改标记
- 键盘：路由切换焦点归位；12 处小控件触达 44px；加载层键盘隔离
- 工程：单文件包体 `gzip 1,628.78 kB → 931.24 kB`（−42.8%）；清理旧皮肤死文件

完整变更见 [CHANGELOG.md](CHANGELOG.md)，选型与口径决策见 [docs/decisions/](docs/decisions/)。

## 本地运行

```bash
pnpm install
pnpm dev          # http://127.0.0.1:5173
pnpm build        # tsc --noEmit + vite build → dist/index.html（单文件，离线可双击打开）
pnpm preview      # Vite preview + /zhipu-api 同源代理
pnpm preview:local # http://127.0.0.1:8788 本机预览 + 智谱同源桥接
pnpm deploy:cloudflare # tsc + build + wrangler deploy（需要 Cloudflare 登录）
pnpm check:live        # 对线上 workers.dev 地址跑 Playwright 回归
node scripts/shoot-readme.mjs # 重新生成 docs/screenshots/ 的 README 截图（先启动 preview:local）
```

## 验证

浏览器检查使用 Playwright + 本机 Edge，需先构建 `dist/index.html`。

```bash
./node_modules/.bin/tsc --noEmit
node scripts/qa.mjs               # 离线基线、配置流程、上传与导入问题、存储、焦点触达、导出、灵敏度联动、打印、响应式、助手抽屉、React Bits 组件（含 reduced-motion）
node scripts/qa-p0.mjs            # 首页入口、示例核对、工作台与报告状态
node scripts/shoot-redesign.mjs   # 六页 + 抽屉 + 首页 bits（10-home-bits.png）截图 → shots/redesign/
```

`qa.mjs` 全程断言 console error 为 0、外部请求为 0（单文件离线可用）。

## 目录

```
src/
  components/   页面与功能组件（Home / Configurator / Workbench / Report / Guide / CaseStudy …）
    bits/       React Bits B 档 9 组件源码移植（.tsx + .css，MIT + Commons Clause，可整体删除回退）
  lib/          确定性分析引擎（analysis.ts）、只读工具层（tools.ts）、规则问答（rule-agent.ts）、模型接入（agent.ts）、数据集解析（dataset.ts）、请求模型（configurator.ts）、持久化、i18n
  styles/       Token 与各页面样式（global.css 为 :root 入口，agent.css 为助手抽屉）
  assets/       本地字体与指南图片
docs/
  design/       design-tokens.{json,css}、aqua-glass-design.md、page-prompts.md
  decisions/    ADR-001 架构、ADR-002 异常门槛、ADR-003 Agent 工具层、ADR-004 React Bits 组件、OPEN-DECISIONS
scripts/        qa / qa-p0 / 截图 / 字体与指南图生成脚本
data/           合成样本 CSV 与样例分析
```

## 素材与依赖

- Three.js（粒子球）、GSAP + SplitText + ScrollTrigger（滚动与拆字动效）、React 19 + Vite + TypeScript、Phosphor Icons
- React Bits 组件（DavidHDev/react-bits，MIT + Commons Clause）：9 个组件为源码移植到 `src/components/bits/`，**未新增 npm 依赖**
- 模型接入为原生 `fetch` 直连 OpenAI 兼容端点，无新增 npm 依赖；无 Key 时全部功能离线可用
- 字体：Manrope、Noto Serif SC、Anton、Atkinson Hyperlegible Mono、Noto Sans SC 子集（均本地打包）
- 指南截图来自本项目自身界面；项目不包含个人信息与账号系统

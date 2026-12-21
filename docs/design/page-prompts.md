# Corollary 早期界面提示词（历史记录）

> 本文是 2026-12-20 的早期设计稿，当时为六个路由；当前产品已扩展为八个路由，并统一了「决策简报 / 简报协作」命名、项目工作流与 AI 质量闭环。当前功能、截图和操作说明以根目录 [README.md](../../README.md) 为准。

> 配套文件：`design-direction.md`（方向）、`design-tokens.json` / `design-tokens.css`（唯一颜色与字体来源）。
> 适用 scope：app screen。按 hallmark app screens 规则：主题只借调色板、字体、圆角、表面；不借布局、不借 hero、不借 section rhythm。

## 0. 全局实现公约（每个路由都适用）

1. 先 import `design-tokens.css`；组件里不得出现裸 hex、裸 `font-family`、`backdrop-filter`、渐变、发光边框、`box-shadow`。面板由 `1px solid var(--color-border-default)` + `var(--color-surface-panel)` 构成，圆角 `var(--radius-card)`。
2. 图标只用项目已装的 **Phosphor React** 一套，16 / 20 / 24px，`currentColor`，尺寸全项目一致。禁止 emoji 作图标，禁止临时引入第二套图标库。
3. 字体分工：人读的字（标题、正文、按钮、标签、表头）用 `var(--font-family-ui)`；仪器写的字（读数、单位、差值、时间戳、来源戳、ID）用 `var(--font-family-mono)` + `font-variant-numeric: tabular-nums slashed-zero`。**不让等宽字体出现在标题、按钮、导航标签上**（unslop 第 5 条）；`ui-ux-pro-max` 原建议 Heading=Fira Code，因该规则与中文字形覆盖不完整，改为 Host Grotesk。
4. 字号只用固定阶梯 12 / 14 / 16 / 18 / 21 / 24 / 28 / 32px（比例 1.125–1.167），不用 clamp/fluid 标题。标题 500 字重、字距 -0.03em；正文 16px / 1.55；label 与按钮 sentence case、字距 0，不做 tracked caps、不做 eyebrow、不做中点连接的 meta 串、不在链接文字后面粘箭头。
5. 强调色每屏可见 ≤2 处：一个琥珀主操作 + 一个冷蓝当前选中/读数。琥珀=人的决定，冷蓝=仪器读数，不互换。图表色只复用语义 token，且必须配文字标签，不能只靠颜色表意。
6. 控件 32–40px 高（目标 36px），命中区 44×44px；表格优先于卡片；相邻面板用 1px 缝而不是间距；阴影一律 `var(--elevation-none)`。
7. 动效只有两档：`--motion-duration-micro` 80ms 与 `--motion-duration-short` 150ms，唯一缓动 `--motion-easing-standard`；只动 `transform` / `opacity` / `background-color`，不动 width/height/top/left，不用 `transition: all`。`prefers-reduced-motion` 下时长归零。`ui-ux-pro-max` 原建议 smooth filter animations 等多重效果，因 app screens 的 motion is state, never decoration，改为仅状态反馈。
8. 每个加载数据的区域必须画四态：**loading**（与将来内容同形的骨架，用 `--color-state-skeleton-*`）、**empty**（这里本该有什么 + 一个填充动作，用 `--color-state-empty-ink`）、**error**（坏在哪里 + 怎么办，用中性化 `--color-state-error-surface` + `--color-state-error-ink`，不做整块红板）、**full**；交互控件再覆盖 default/hover/focus-visible/active/disabled/loading/error/success 八态。
9. 键盘与无障碍：每个交互元素有即时可见的 `:focus-visible`（2px `var(--color-focus)`，`outline-offset: 3px`）；保留 skip link、`aria-live`、按钮 `aria-label`、展开态 `aria-expanded`；`html, body { overflow-x: clip; }`，不用 `100vw`；图片网格轨道用 `minmax(0, 1fr)`。
10. 导航沿用项目 top bar（6 个路由少于 7 个目的地，不新增 sidebar）；筛选、Tab、分页状态留在 URL；破坏性操作可撤销或二次确认。英文/中文文案沿用 `lib/i18n.tsx` 的 `t`/`tx`，不新增虚构指标、用户数、推荐语或 logo。

---

## 路由 1 · home — `#/home`

**唯一核心动作**：选一条入口路径进入分析（用样例数据 / 用预填样例直接看报告 / 上传自己的数据）。

**布局骨架**：top bar（Brand + LanguageToggle + 指南/案例链接）。主区两列 `7fr / 5fr`，左列是一条真实示例发现的**读数块**，右列是三枚入口面板，用 1px 缝分隔。下方一条 1px 分隔的六屏流程索引（config → workbench → report → guide → case-study），sentence case，不用编号 eyebrow。不做居中 Hero、不做抽象 3D 图形、不做花瓣天空。

**亮点在哪里**：左列读数块——32px 等宽读数 + 单位，上方是被替换的旧值（删除线，bad 语义色），下方是来源编号、时间戳、责任人（琥珀），右缘一枚收据戳。它让产品在第一屏就展示自己的 signature object，而不是一句口号。

**保留接线**：`Home` 的三个 props `onStartSample`、`onStartPrefilled`、`onStartUpload` 原样接到新按钮；这三个回调在 `App.tsx` 中分别路由到 `#/workbench`、`#/report`、`#/configure?upload=1`，逻辑不动。前端替换 `SavarraHome` 视觉时需同时移除 `engine` 的 canvas/RAF 挂载，避免遗留动画与 reduced-motion 冲突；`document.title`、hash route、scroll restoration 不动。

**状态**：示例区是静态数据，不造 loading；三个入口按钮要实现 disabled / loading / focus-visible 态；上传入口在 `localStorage` 提示上传丢失时走 error 四态规范，不用弹窗覆盖。

**移动端**：单列，读数块在上、三枚入口纵向排布，每枚 ≥44px 高；流程索引换成两列自动换行，不横向滚动。

---

## 路由 2 · configure — `#/configure`

**唯一核心动作**：完成一次可验证的分析配置并提交到工作台。

**布局骨架**：top bar；主体三列——左侧四步步骤轨（window / skills / evidence / report），中间表单面板，右侧实时证据体（EvidenceArtifact）；底部工具条放「上一步 / 下一步 · 进入工作台」。步骤轨在窄屏折叠为进度指示，不做新导航。

**亮点在哪里**：右侧证据体随每一次勾选即时更新：行数、已选问题数、证据条目数都用等宽读数 + 单位呈现，像仪器在回读当前设置。选中项用冷蓝软底 `var(--color-surface-selected)`；唯一琥珀填充留给「进入工作台」。

**保留接线**：`Configurator` 的 `initialRequest`、`initialDataset`、`onFinish`、`uploadLost` 全部保留；`setStep`、窗口单选 `onChange`、技能多选 `onChange`、证据/报告模式单选 `onChange`、`goNext` 的 `submitError` 校验、`applyDataset(sampleDataset)` 全部不改语义。`DataImportDialog` 的 `onClose` / `onApply` 保持；上传丢失提示走 error 态 token。`configStepGuides`、`t`/`tx` 文案照旧。

**状态**：导入对话框解析中显示与数据表同形的骨架；无文件且未选样例是 empty 态（说明该填什么 + 一个「使用样例数据」动作）；解析失败是 error 态（原因 + 重试）；配置完成是 full 态。选中零个技能时提交按钮 disabled 并给出近字段说明，不只在顶部报错。

**移动端**：步骤轨变为顶部四段进度条；证据体移到表单下方；底部工具条 sticky，主按钮 44px 命中区；导入对话框改全屏 sheet，保留关闭按钮与 focus trap。

---

## 路由 3 · workbench — `#/workbench`

**唯一核心动作**：读完一条发现及其证据后，决定采纳或移出报告。

**布局骨架**：top bar；下方工具条含撤销条；主体三列——左侧「数据集与计划」上下文面板（不是导航），中间 KPI 条 + 发现列表，右侧收据边栏（报告链接与采纳计数）。发现列表用表格行而不是相同卡片网格：一行一条发现，1px 行分隔，展开后是证据行。

**亮点在哪里**：证据脊（Evidence Spine）——结论行到三条证据行之间一根 1px 冷蓝竖线；被采纳行用 `var(--color-surface-selected)`，不靠彩色左边框。右缘收据边栏按固定位置印 `SRC W04 2026-01-24 v3` 这类等宽戳，hover/focus 时展开对应原始行。KPI 用读数块：等宽数值 + 单位 + 旧值删除线 + 来源时间。

**保留接线**：`Workbench` 的 `adopted`、`setAdopted`、`request`、`analysis`、`reportCopy`、`dataset`、`presetSelection`、`onSelectionTouched` 全部保留；`toggleInsight` 的采纳/移出与 `lastChange` / `undoLastChange` 撤销逻辑不动；`aria-live="polite"` 的撤销提示保留。`InsightAudit`、`InsightChart`、`Sparkline`、`GuideNote`、`Brand`、`LanguageToggle` 继续接现有 props；`onAuditOpened` 消除提示的逻辑不动。hash 上的 `#/configure`、`#/guide`、`#/report` 链接不变。

**状态**：loading 用与发现行同形的骨架（结论行 + 三条证据行）；没有匹配发现是 empty 态（「调整筛选或重新配置」+ 指向 `#/configure` 的动作）；分析失败是 error 态（中性表面 + bad 文字 + 重试）；正常为 full。`presetSelection` 为真时保留「示例数据」提示，但不发明指标。

**移动端**：单列；左侧上下文收成一行摘要；证据脊保持但缩进减小；审计展开改为行内展开（不是弹窗）；收据边栏变成 sticky 底栏显示采纳计数与报告入口；所有按钮 ≥44px。

---

## 路由 4 · report — `#/report`

**唯一核心动作**：复制或导出已核对的报告。

**布局骨架**：top bar；工具条放复制摘要、编辑标题/导语、导出 Markdown、打印；主体是一份文档页（最大宽度按 `--layout-container-max` 内的阅读栏，不铺满），包含报头、采纳发现列表、按 `reportMode` 显示的图表与方法段；若底层数据变更，保留 stale notice 内联条。

**亮点在哪里**：每条采纳发现的右缘收据戳纵向对齐，像记录本页边签章；数字用等宽 tabular，单位与来源紧随其后。图表只显示产品已有数据，图例 + tooltip + 文字标签齐全，不靠颜色单独表意。

**保留接线**：`Report` 的 `adopted`、`request`、`analysis`、`reportCopy`、`presetSelection` 全部保留；`copyWeeklySummary`、`exportMarkdown`、`window.print()`、`setEditing`、标题/导语 draft 与 `dirtyTitle` / `dirtyStandfirst` / `staleNotice` / `copyStatus` 状态机不动；`showCharts` / `showMethod` / `showClosing` 的 mode 条件不改；`InsightChart` 与 `tx` 文案照旧。

**状态**：loading 用文档行同形骨架；`adopted` 为空是 empty 态（「还没有采纳的发现」+ 指向 `#/workbench` 的动作）；复制失败在工具条近处显示 error 态且不改动草稿；导出成功是 success 态；正常为 full。打印样式单独处理，不改变屏幕 token。

**移动端**：文档单列，图表降到最小可读宽度并保留图例；工具条换成两行自动换行，复制与导出常驻；stale notice 内联不遮挡正文。

---

## 路由 5 · guide — `#/guide`

**唯一核心动作**：找到当下那一个问题的答案。

**布局骨架**：top bar；两列——左侧流程步骤（配置 → 工作台 → 报告），右侧术语表；六张现有截图放进 1px 细线图框，下方 sentence case 图注。移除 `.glass-panel`，改为实底面板 + 1px 边。

**亮点在哪里**：流程步骤用一根 1px 冷蓝竖线串起，步骤序号用等宽数字，正文用 UI 无衬线；它复用了工作台的证据脊语言，让指南看起来像同一台仪器的一部分。

**保留接线**：`flowGuide`、`glossary` 来自 `lib/guide`，六张 `guide-*.jpg` 导入与 `Brand`、`LanguageToggle`、页内锚点全部保留；`t`/`tx` 文案不改。

**状态**：截图懒加载时用与目标图片同形的骨架；图片失败显示 alt 与「重新载入」动作；内容无数据时给出 empty 文案，不制造不存在的条目。

**移动端**：步骤改为手风琴展开，一次一个；术语表移到步骤下方；图片宽度限制在 gutter 内，保持 `minmax(0, 1fr)` 轨道，不横向滚动。

---

## 路由 6 · case-study — `#/case-study`

**唯一核心动作**：通过一个真实的降幅拆解看懂产品做了什么。

**布局骨架**：top bar；开场是一枚真实的示例发现（ExampleFindingPreview），随后依次是 WhatItDoes、DescentExample、ExamplePrimer；全部用 1px 细线面板分隔，不做卡片套卡片，不做 `.glass-panel`。

**亮点在哪里**：一枚发现从读数到证据到结论被完整走一遍，右缘同样带收据戳；用户在这个页面看到的是产品真实能力，不是营销口号。

**保留接线**：`ExamplePrimer`、`WhatItDoes`、`DescentExample`、`Brand`、`LanguageToggle` 保持现有导入；`lib/descent` 的章节数据、`t`/`tx` 文案、页内导航链接全部不改；不新增指标、推荐语或 logo。

**状态**：降幅步骤若延迟加载，用与步骤同形的骨架；无步骤时给 empty 态；步骤数据缺失时给 error 态与重试，不用占位假数字。

**移动端**：单列；降幅步骤纵向堆叠，连线保留但缩进收窄；图表与截图不溢出 gutter；所有展开控件 ≥44px。

---

## 收尾检查（前端交付前逐项确认）

- 四个产出文件都引用同一套 token；`src/` 中不存在裸 hex、裸 font-family、`backdrop-filter`、渐变、阴影。
- 六条路由的 props 与回调签名未变；hash route、i18n、localStorage/sessionStorage 行为未变。
- 数据区四态齐全；控件 focus-visible 即时可见；reduced-motion 生效。
- 全项目 Phosphor 一套图标、16/20/24px、零 emoji 图标。
- 没有新增 sidebar、没有 hero、没有 invented metric、没有照片替身。

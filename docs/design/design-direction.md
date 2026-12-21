# Corollary 视觉重建 · Phase 2 设计方向

> 历史设计记录：本文件锁定的是 2026-12-20 的视觉方向；当前功能、路由、截图与术语以根目录 [README.md](../../README.md) 为准。

> 项目：Corollary（React 19 + Vite，中英双语，证据优先的内容运营分析工作台）
> 设计师：颜好看 · 日期：2026-12-20
> 三轴刻度：Variance 3 / Motion 2 / Density 8
> 本文件锁定方向。裁定后不再改方向。

## 1. 产品一句话

Corollary 把内容运营周报里的每个结论，绑定到一条可以复查的原始读数：先问哪几周在变，再问变化来自哪里，最后只把核对过的发现写进报告。

英文一句话：Corollary turns a weekly content review into findings you can audit — every claim carries its reading, its source and its time.

## 2. 角色词（禁止 clean / modern / premium）

calm · exact · accountable · legible · instrumented

- calm：石墨灰地面，无发光、无漂浮阴影、无装饰动效。
- exact：数字用等宽字体，带单位、时间戳、来源编号；没有孤零零的百分比。
- accountable：一条结论旁边永远有它的证据行；采纳与不采纳都是可见的决定。
- legible：16px 正文、1.55 行高、三级文本对比度，密集但不挤。
- instrumented：界面像校准过的仪器，面板由 1px 细线切出，而不是卡片盒子。

## 3. 世界隐喻

**一台校准过的实验室记录本 / 测量台。**

地面是三级明度的中性石墨，面板是从同一块表面上用 1px 细线切出来的，不是浮在上面的卡片。人写的字（判断、采纳、备注）用 Host Grotesk；仪器写的字（读数、差值、时间戳、来源编号）用 Atkinson Hyperlegible Mono。琥珀色只表示「人的决定」，冷蓝只表示「仪器读数」，两者不互换。没有霓虹终端感，没有玻璃感，没有科幻控制室。

对应到产品：KPI 是读数，洞察卡片是待签字的记录，证据行是原始测量，报告是装订好的记录本。

## 4. 两套 skill 各给了什么

### 4.1 ui-ux-pro-max（已实际运行，完整输出见 `skill-outputs/ui-ux-pro-max-design-system.md` 与 `skill-outputs/ui-ux-pro-max-dtcg.json`）

命令：

```
python "C:/Users/free/.workbuddy/skills/ui-ux-pro-max/scripts/search.py" "data analytics workspace evidence review content operations tool" --design-system --tokens dtcg -p "Corollary"
python "C:/Users/free/.workbuddy/skills/ui-ux-pro-max/scripts/search.py" "data analytics workspace evidence review content operations tool" --design-system -f markdown -p "Corollary"
```

返回：

- Pattern：**App Shell (Sidebar + Filterable Data Table + Detail Panel)**。内部应用工作流，优化扫描速度、键盘导航和数据密度，不做营销 Hero；CTA 是工具栏动作按钮。区段：Sidebar / Top Navigation > Filter & Search Bar > KPI / Status Strip > Primary Data Table > Detail Panel。
- Style：**Data-Dense Dashboard**。多图表/多表格、最小内边距、网格布局、最大化可见数据；明确要求 contrast 4.5、keyboard、visible focus、reduced motion。
- Colors：Primary `#1E40AF`、Secondary `#3B82F6`、Accent `#D97706`、Background `#F8FAFC`、Foreground `#1E3A8A`、Border `#DBEAFE`、Destructive `#DC2626`。备注为「Blue data + amber highlights」。
- Typography：Heading **Fira Code**，Body **Fira Sans**，情绪为 dashboard / data / analytics / technical / precise。
- Effects：hover tooltip、click 放大图表、行悬停高亮、筛选过渡、加载 spinner。
- Anti-patterns：Ornate design、No filtering。
- 交付前清单含：无 emoji 图标、可见 focus、150–300ms 过渡、375/768/1024/1440 响应式。

### 4.2 hallmark（已实际运行，发牌记录写入 `.hallmark/log.json`）

命令：

```
node "C:/Users/free/.workbuddy/skills/hallmark/scripts/theme.mjs" deal --genre modern-minimal --prompt "evidence-first data analysis workbench for content operations, calm and exact" --log "C:/Users/free/Documents/deepseek-harness/default-workspace/corollary/.hallmark/log.json"
```

返回三套主题：

1. **Console** — dark / grotesk-sans / chromatic-amber。三级明度石墨地面、浅色墨、同源表面切出的发丝面板；Host Grotesk 用于阅读，Atkinson Hyperlegible Mono 用于测量值；琥珀表示人、冷蓝表示仪器。fits: data, operations。图景为 Audit Trail、Stage hero。
2. **Wayfind** — light / mono / cool。冷灰纸、蓝黑墨、Chivo Mono 贯穿、2px 方墨边、钴蓝表示实时、琥珀表示数字。fits: operations。图景为地铁站台照片 + Station Sequence。
3. **Dose** — light / grotesk-sans / chromatic-green。暖晨纸、纤维纹理与窗光、半透明塑料、Schibsted Grotesk + Instrument Sans + DM Mono、药房绿。fits: calm。图景为药盒照片 + Care Register。

## 5. 裁定：选 Console，理由

**选 Console。** 判据是「材质能否承载一个密集数据工作台」，不是好看程度。

- Console 的材质本身就是审计轨迹：发丝面板可以无缝承载 KPI 条、洞察列表、证据行、版本差异；等宽字体天然承担读数；琥珀/冷蓝的语义分工正好对应「人的采纳」与「仪器的数据」。它不需要照片，就不会逼出库存图或虚构场景。
- Wayfind 把 mono 用在全部文字上，长中文说明与报告正文会失去阅读节奏；它的强场景依赖一张地铁站照片，本项目没有也不该有这类素材。2px 墨边在 8 密度的数据表格里会变成视觉噪音。
- Dose 的暖纸 + 窗光 + 半透明塑料，和现有要清除的「深棕底 + 金色 + 毛玻璃」是同一种温暖 slop 的换皮；而且它的强场景是实物照片，不适合证据列表。

**冲突与取舍：** ui-ux-pro-max 给的是浅色蓝白仪表盘 + Fira Sans/Fira Code；hallmark Console 给的是深色石墨 + Host Grotesk/Atkinson Mono。两者在「蓝表示数据、琥珀表示强调」上其实一致，冲突只在明度与字体。裁定：

- 取 Console 的**材质、字声、语义分工**（深色石墨、无阴影、人=琥珀/仪器=冷蓝、mono 只写测量值）。Console 只借调色板、字体、圆角、表面，**不借布局**——这是 hallmark app screens 的硬约束。
- 取 ui-ux-pro-max 的**信息架构与密度**（筛选/工具栏、KPI 条、数据表、详情面板、150ms 过渡、响应式清单）。
- **不取新增 sidebar**：项目只有 6 个路由，少于 7 个目的地，不配侧边导航；沿用项目现有 top bar。工作台左侧是「数据集与计划」上下文面板，不是导航，不因为 App Shell 模式而升级成导航。
- **不取 Fira Code 作标题**：unslop 第 5 条要求 labels never mono unless mono is the material；Fira Code 是编程字体，中文字形覆盖不完整，会 fallback 到系统字体破坏双语一致性；hallmark app screens 也禁止 label/button/data 使用 display face。等宽只留给读数与来源戳。
- **不取浅色蓝白**：浅色会把「暖金 slop」的记忆带回来，且深底更容易让冷蓝读数与琥珀决定同时保持安静。
- **不取营销页节奏**：无 hero、无 fold、无 section rhythm、无入场揭示、无替身照片；首页第一屏直接展示一条真实收据。

## 6. 视觉亮点（1–2 个）

**亮点一：证据脊（Evidence Spine）。** 每条洞察从结论到证据用一根 1px 冷蓝竖线串起：结论行 → 三条读数 → scope/caveat。被选中的行用冷蓝软底色，不靠彩色左边框；展开时行高变化用 150ms 的 opacity/transform，不用 height 动画。它把「每个结论都有据可查」变成可见的结构，而不是一句口号。

**亮点二：读数块（Reading）。** KPI 与关键证据不写成普通数字：大号等宽读数 + 单位，上方是被替换掉的旧值（带删除线），下方是来源编号、时间戳、责任人。旧值用 bad 语义色，新值用 ink 色，责任人用琥珀。一个数字因此变成一条记录。

## 7. 签名细节

**收据边栏（Receipt Rail）。** 工作台与报告右缘固定一条窄栏，每条采纳的发现按同样位置印一行等宽收据戳：

```
SRC W04 2026-01-24 v3
```

行尾对齐，像记录本页边的签章。它不显示计数、不发光、不漂浮；只在 hover/focus 时展开对应的原始行。这是用户离开后唯一会记得的东西：结论旁边永远有一枚章。

## 8. 必须清除的现有 slop

- `.glass-panel` / `backdrop-filter: blur(28px)` / `--glass-*` 全部移除，替换为 1px 细线面板（`--color-rule`）与实底 `--color-surface`。
- 深棕 `#1c120a` / `#29190c` + 金色 `#b8641f` / `#a8641f` 全部移除，换成中性石墨 ramp 与琥珀语义色。
- `savarra/` 的花瓣天空、3D 场景、日月云层变量与 `northline` 素材不再作为首页视觉；首页改成本文的仪器台布局。
- `.micro` / `.wb-current` 等 tracked uppercase 标签改成 sentence case 的 Host Grotesk 500，不追踪字距。
- 32px / 24px / 18px 大圆角收敛为嵌套半径：面板 10px、控件 6px、chip 4px；无阴影、无渐变、无发光边框。
- 不发明指标、用户数、推荐语、logo；保留项目已有的真实文案与示例数据集。

## 9. 图标与字体边界（先冻结）

- 图标：全项目只用项目已装的 **Phosphor React** 一套，尺寸 16 / 20 / 24px，统一 currentColor 描边。禁止 emoji 作功能图标；禁止临时引入第二套图标库。
- 字体：Host Grotesk（人读的字，400/500）、Atkinson Hyperlegible Mono（仪器写的字，400/500）、Noto Sans SC（中文回退，沿用项目已有本地子集）。最多两套拉丁字体 + 一套中文回退；不使用衬线体，不使用 Fira Code 作标题。
- 标题字重 500，正文 400，局部强调 600；标题字距 -0.03em，正文 0，标签 0（sentence case）。
- **字号阶梯固定为 12 / 14 / 16 / 18 / 21 / 24 / 28 / 32px**，相邻比例 1.125–1.167，不用 fluid/clamp 标题，不用 40px 大标题。label、button、data 不用 display face：data 用 mono，label/button 用 UI 无衬线。
- 强调色每屏可见使用 ≤2 处：一个主操作（琥珀填充）+ 一个当前选中/读数（冷蓝）。图表色只复用语义色，不引入新装饰色。
- 控件高度 32–40px（目标 36px），点击命中区 44×44px；表格优先于卡片，表格可以宽于正文栏宽。

## 10. 关键 Token 值（详见 design-tokens.json / design-tokens.css）

- 地面 `--color-surface-bg` = `#14171B`；面板 `--color-surface-panel` = `#1A1E23`；下沉面 `#0E1013`。
- 文本 `--color-text-primary` = `#E8EDF2`；次级 `#B8C2CC`；三级 `#84909C`。
- 人 / 主操作 `--color-accent-base` = `#E3A13C`；仪器 / 选中 `--color-cool-base` = `#6BA8E5`。
- 状态 `--color-semantic-ok` = `#6FB98A`；`--color-semantic-bad` = `#E2705D`；`--color-semantic-warn` = `#D9A441`。
- 字体 `--font-family-ui` = Host Grotesk, Noto Sans SC, ...；`--font-family-mono` = Atkinson Hyperlegible Mono, ...
- 圆角 chip 4 / control 6 / card 10 / shell 12；间距 4px 网格；唯一缓动 `cubic-bezier(0.2, 0, 0, 1)`，只有两档时长：micro 80ms / short 150ms。
- 数据区四态 token：`--color-state-skeleton-base`、`--color-state-skeleton-sheen`、`--color-state-empty-ink`、`--color-state-error-surface`、`--color-state-error-ink`。错误态用中性化表面 + 语义 bad 文字，不做整块红色警告板。

## 11. 跨 skill 冲突裁定表（ui-ux 原建议 X，因 Y 改为 Z）

| 项 | ui-ux 原建议 | 改为 | 理由 |
|---|---|---|---|
| 标题字体 | Heading = Fira Code（等宽） | Host Grotesk 500（无衬线） | unslop 第 5 条 labels never mono unless mono is the material；等宽用于标题会让工作台伪装成代码编辑器，且 Fira Code 中文覆盖不完整会 fallback 到系统字体，破坏中英一致性；hallmark app screens 禁止 label/button/data 用 display face |
| 正文字体 | Body = Fira Sans | Host Grotesk 400 + Noto Sans SC（项目本地子集） | Hallmark 主题字声；两套拉丁字体封顶，中文必须有确定回退，不引入第三套网络字体 |
| 明度与底色 | Light mode，Background `#F8FAFC`，Border `#DBEAFE` | 深色石墨 `#14171B` / `#1A1E23` | 与现存的深棕+金色+毛玻璃是同一类温暖 slop；中性石墨才能让琥珀与冷蓝同时保持安静 |
| 强调色 | Accent `#D97706` 单色强调 | 双信号：琥珀 `#E3A13C` = 人 / 冷蓝 `#6BA8E5` = 仪器 | 保留 ui-ux 的 blue data + amber highlight 内核，但明确语义分工；Console 的材质要求两者不互换 |
| 导航骨架 | App Shell 含 Sidebar | 沿用项目 top bar，工作台左栏是数据上下文不是导航 | hallmark app screens：sidebar 要有 7 个以上目的地才配；本项目 6 个路由 |
| 动效 | smooth filter animations / hover tooltips 等多重效果 | 仅 micro 80ms + short 150ms，状态变化才动 | hallmark app screens：motion is state, never decoration；无入场揭示、无编排 |
| 字号 | 无明确比例 | 固定 12/14/16/18/21/24/28/32，比例 1.125–1.167 | hallmark app screens：fixed scale，no fluid heads |

## 12. App scope 约束（hallmark `flow.md` § App screens）

- 这是「人在里面工作」的屏幕，不是阅读页：无 hero、无 fold、无 section rhythm、无替身照片、无入场动画、无屏幕字数预算。
- 主题只借 palette / faces / radius / surfaces；布局、导航、装饰由项目自己的壳决定。
- 每个加载数据的区域必须有四态：loading（与将来内容同形的骨架）、empty（这里本该有什么 + 一个填充动作）、error（坏在哪里 + 怎么办）、full。只画 full 等于只画了四分之一。
- 控件 32–40px，命中区 44px；一个容器配方；表格优先于卡片；筛选、Tab、分页状态留在 URL；破坏性操作可撤销或二次确认。
- 数字是产品自己的数字：figure + label + tabular numerals，不加未测量的趋势箭头、不发明指标。
- 签名对象是收据边栏（ledger），不是四张 KPI 卡上方的问候语。

## 13. 方向锁定声明

本方向已裁定：Console 石墨仪器台的材质 + ui-ux 的数据密度与信息架构，按 app scope 执行。后续页面提示词、Token 与实现均按此执行；不再重新发牌、不再换主色、不再换字体。

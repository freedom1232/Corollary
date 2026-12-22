import Brand from './Brand';
import ExamplePrimer from './ExamplePrimer';
import LanguageToggle from './LanguageToggle';
import WhatItDoes from './WhatItDoes';
import type { Bi } from '../lib/i18n';
import { t, tx, useLanguage } from '../lib/i18n';
import '../styles/guide.css';
import '../styles/case-study.css';

const decisions: { title: Bi; body: Bi }[] = [
  {
    title: { en: 'Choose the comparison before reading the numbers', zh: '先定对比时间，再看数字' },
    body: {
      en: '“Up” or “down” means nothing until the two periods are stated. This choice is deliberately the first step, and every figure is recalculated when it changes.',
      zh: '不先说清“和哪几周比”，涨跌就没有意义。所以第一步就要求先选对比时间，换了时间范围，后面的数字会全部重算。',
    },
  },
  {
    title: { en: 'Evidence and a caveat travel together', zh: '证据和边界一起出现' },
    body: {
      en: 'A conclusion can be checked against its source numbers, and it must say what it does not prove. “Video accounts for most of the drop” is different from “video caused the drop”.',
      zh: '每个结论旁边都有可核对的数字，也必须说明哪里不能说得太满。“视频占了大部分降幅”不等于“视频导致了下降”。',
    },
  },
  {
    title: { en: 'Deterministic numbers, not model guesses', zh: '数字由确定性规则计算，不靠模型猜' },
    body: {
      en: 'All metrics come from explicit calculations on the table. Language can be generated from templates, but the numbers are not left to a language model to invent.',
      zh: '所有指标都由明确的公式从表里算出来。文字可以按模板组织，但数字不交给语言模型自由生成。',
    },
  },
  {
    title: { en: 'The person decides what goes in the report', zh: '最后采用哪些发现，由人决定' },
    body: {
      en: 'The workbench gives candidate findings. The user chooses which ones are written into the report, edits the title and summary, and exports it.',
      zh: '工作台只给候选发现；哪些写入报告由使用者决定，标题和导语也能自己改，再导出或打印。',
    },
  },
  {
    title: { en: 'Start narrow: content operations, not every table', zh: '先做窄场景：内容运营，不是所有表' },
    body: {
      en: 'The prototype supports a specific weekly content table so it can teach one complete flow properly. Breadth can come later; a trustworthy first flow matters more now.',
      zh: '这个原型先把内容运营周报这一个场景做完整，而不是一开始就做通用 BI。先让一条流程可信，再考虑扩展。',
    },
  },
  {
    title: { en: 'Keep the table in the browser', zh: '数据留在浏览器里' },
    body: {
      en: 'Uploaded tables are parsed, analysed and stored locally in this browser. There is no account or server-side data store in this prototype.',
      zh: '上传的数据表在当前浏览器里解析、分析和保存；这个原型没有账号系统，也没有服务器端数据存储。',
    },
  },
];

const priorities: { label: Bi; text: Bi }[] = [
  {
    label: { en: 'Now · already in the prototype', zh: '现在 · 原型已实现' },
    text: {
      en: 'Sample and CSV upload, field mapping and validation, time-window choice, five analysis questions, evidence/caveat display, workbench report selection, editable report, Markdown export and print, local browser storage.',
      zh: '内置样本和 CSV 上传、字段对应与校验、选择对比时间、五类分析问题、证据与边界展示、工作台写入报告、报告编辑、Markdown 导出与打印、本浏览器本地保存。',
    },
  },
  {
    label: { en: 'Next · validate with users', zh: '下一步 · 找用户验证' },
    text: {
      en: 'Five short task sessions with content operators: can they explain what changed, where to look next and what the conclusion does not prove? Use what they misunderstand to rewrite the guide and labels.',
      zh: '找 5 位内容运营做短任务测试：能不能自己说出哪里变了、下一步查什么、这个结论不能证明什么。根据他们看不懂的地方改说明和标签。',
    },
  },
  {
    label: { en: 'Later · only after the core is trusted', zh: '以后 · 先验证核心，再扩展' },
    text: {
      en: 'More content-operation scenarios or extra analysis templates, then team collaboration and monitoring. These are possibilities, not commitments in this version.',
      zh: '更多内容运营场景或分析模板，再往后才考虑团队协作和持续监测。这些是可能的方向，不是这个版本已有的功能。',
    },
  },
];

const privacyPoints: Bi[] = [
  {
    en: 'Computations, including charts and the report, happen in this browser.',
    zh: '计算、图表和报告都在当前浏览器中完成。',
  },
  {
    en: 'An uploaded CSV is parsed and saved in this browser so a reload can restore it. It is not sent to a server by this prototype.',
    zh: '上传的 CSV 在当前浏览器里解析并保存，刷新后才能恢复；这个原型不会把它发送到服务器。',
  },
  {
    en: 'Choose “Use sample” in Configure, then “Enter workbench”, to remove the saved upload from this browser.',
    zh: '在配置分析里选“使用样本”，再点“进入工作台”，即可移除浏览器里保存的上传数据。',
  },
  {
    en: 'This is a design prototype, not a production data platform. Report edits are kept only in the current page session.',
    zh: '这是设计原型，不是生产级数据平台；报告的标题和导语修改只在当前页面会话中保留。',
  },
];

const faqs: { q: Bi; a: Bi }[] = [
  {
    q: { en: 'Is this a forecasting tool?', zh: '它是预测工具吗？' },
    a: {
      en: 'No. It compares periods that already happened. It does not predict next month, and every analysis is an observation about the current table.',
      zh: '不是。它对比的是已经发生的时间段，不预测下个月会怎样；所有结论都是对当前这张表的观察。',
    },
  },
  {
    q: { en: 'Does my uploaded data leave my computer?', zh: '上传的数据会被传到服务器吗？' },
    a: {
      en: 'No. This prototype reads, calculates and saves an uploaded table in this browser. There is no account system or server-side upload in this build.',
      zh: '不会。这个原型在当前浏览器里读取、计算并保存上传表；当前版本没有账号系统，也不会有服务器端上传。',
    },
  },
  {
    q: { en: 'Why can’t it analyse just any Excel file?', zh: '为什么不能直接分析任意 Excel？' },
    a: {
      en: 'It is designed for weekly content-operations tables. The columns need to map to date, content type, channel, impressions, reads, leads, spend and the optional fields shown on upload.',
      zh: '它专门分析按周汇总的内容运营表，列名要能对应到日期、内容类型、渠道、曝光量、阅读量、引流咨询、投放花费，以及上传窗口中列出的可选字段。',
    },
  },
  {
    q: { en: 'Why not just let an AI write the conclusions?', zh: '为什么不是直接让 AI 写结论？' },
    a: {
      en: 'The numbers have to be traceable. Here the calculations are deterministic, and conclusions are shown with evidence and limits. The product is intentionally not a free-form chatbot.',
      zh: '因为数字必须能追溯。这里由明确规则计算，每条结论都带证据和边界；这个产品故意不做成只会聊天的机器人。',
    },
  },
  {
    q: { en: 'What can I do with the decision brief?', zh: '决策简报可以怎么用？' },
    a: {
      en: 'Choose findings in the workbench, edit the title and summary in the decision brief, then export a Markdown file or print it. You can also save it as a PDF from the print dialog or carry the same evidence into an AI feature PRD.',
      zh: '在工作台选择要写入的发现，到决策简报改标题和导语，然后导出 Markdown 或打印；也可以在打印窗口另存为 PDF，或把同一组证据带进 AI 功能 PRD。',
    },
  },
  {
    q: { en: 'Is the AI evaluation using a real model?', zh: 'AI 评测真的调用了模型吗？' },
    a: {
      en: 'Both modes exist. The rule baseline is deterministic and never calls a model. A real Zhipu GLM-4-Flash run is archived too: the first run was 7/8 because one golden task demanded a tool it did not need, and the retest after correcting that rubric was 8/8. A model request that is blocked, fails or falls back to rules never counts as a model pass.',
      zh: '两种模式都有。规则基线是确定性的，不调用模型。真实智谱 GLM-4-Flash 运行也已存档：第一次 7/8，是因为一条黄金任务强制要求了并不需要的工具；修正评测规则后复测为 8/8。模型请求被拦截、失败或回退到规则时，绝不计作模型通过。',
    },
  },
  {
    q: { en: 'Can I fully trust every finding?', zh: '每条发现都能完全相信吗？' },
    a: {
      en: 'No. Each finding shows its caveat: a comparison is not a controlled experiment, a contribution share is not a causal proof, and one unusual week may be noise. Treat them as leads for the next check.',
      zh: '不能。每条发现都有“边界”：观察对比不等于受控实验，贡献占比不等于因果证明，单周异常也可能是噪声。它们只是下一步检查的线索。',
    },
  },
];

export default function CaseStudy() {
  const { lang } = useLanguage();
  return (
    <div className="guide-page case-study-page">
      <header className="guide-top glass-nav">
        <div className="guide-top-left">
          <Brand lang={lang} />
          <span className="wb-slash" aria-hidden="true">/</span>
          <span className="wb-current">{t(lang, 'Product case', '产品案例')}</span>
        </div>
        <nav className="guide-top-nav" aria-label={t(lang, 'Product case links', '产品案例链接')}>
          <a href="#/">{t(lang, 'Home', '首页')}</a>
          <a href="#/guide">{t(lang, 'How to use', '怎么用')}</a>
          <a href="#/configure">{t(lang, 'Set up', '配置分析')}</a>
          <LanguageToggle />
        </nav>
      </header>

      <main className="guide-main case-main" id="main-content" tabIndex={-1}>
        <section className="guide-intro case-intro glass refract">
          <p className="micro">{t(lang, 'Product case · design notes', '产品案例 · 设计说明')}</p>
          <h1>{t(lang, 'This prototype is designed for content operators, and for AI product minds.', '从一张周报，到一条 AI 产品工作流。')}</h1>
          <p className="guide-lede">
            {t(
              lang,
              'This is the product case behind Youju Agent: a working analysis prototype for content operations that grows into one AI product workflow. Evidence moves through a decision brief, an AI feature PRD and an AI quality loop; the quality results then feed the next round of findings.',
              '这是有据 Agent 的产品案例：一个面向内容运营者的分析原型，也是一条完整的 AI 产品工作流。证据从发现流向决策简报、AI 功能 PRD 和 AI 质量；质量结果再回到下一轮发现。',
            )}
          </p>
        </section>

        <section className="case-quick glass" aria-labelledby="case-quick-title">
          <p className="micro">{t(lang, 'Fastest path', '最短体验路径')}</p>
          <h2 id="case-quick-title">{t(lang, 'Choose how you want to start', '不用按顺序看，选一个入口开始')}</h2>
          <div className="case-quick-links">
            <a href="#/"><span>01</span>{t(lang, 'See the worked example from the start', '从首页示例开始看')}</a>
            <a href="#/guide"><span>02</span>{t(lang, 'Read the illustrated guide', '看图文使用指南')}</a>
            <a href="#/configure"><span>03</span>{t(lang, 'Try the analysis setup', '直接体验配置分析')}</a>
            <a href="#/report"><span>04</span>{t(lang, 'Open the decision brief', '只看决策简报')}</a>
            <a href="#/prd"><span>05</span>{t(lang, 'Open the AI feature PRD', '看 AI 功能 PRD')}</a>
            <a href="#/eval"><span>06</span>{t(lang, 'Open AI quality', '看 AI 质量')}</a>
          </div>
        </section>

        <section className="case-section glass">
          <p className="micro">01</p>
          <h2>{t(lang, 'Who it is for, and when', '目标用户与场景')}</h2>
          <div className="case-grid">
            <div className="case-panel">
              <h3>{t(lang, 'Primary user', '主要用户')}</h3>
              <p>
                {t(
                  lang,
                  'Content operations and marketing teams who review results every week — especially teams without a dedicated data analyst.',
                  '每周要做内容复盘的内容运营或市场团队，尤其是没有专职数据分析师支持的人。',
                )}
              </p>
            </div>
            <div className="case-panel">
              <h3>{t(lang, 'The moment', '典型时刻')}</h3>
              <p>
                {t(
                  lang,
                  'Before the weekly meeting, the manager asks: “Why did leads fall this week compared with last month?” All the team has is a table.',
                  '周会前，老板问：“这周咨询为什么比上个月少了？” 团队手里只有一张表。',
                )}
              </p>
            </div>
          </div>
          <p className="case-small">
            {t(
              lang,
              'These are scenario hypotheses drawn from the design brief. No formal user research has been conducted yet.',
              '这些是根据题目设定的用户场景假设；目前还没有做过正式的用户调研。',
            )}
          </p>
        </section>

        <section className="case-section glass">
          <p className="micro">02</p>
          <h2>{t(lang, 'The problem, in plain words', '问题定义')}</h2>
          <div className="case-grid">
            <div className="case-panel">
              <h3>{t(lang, 'A report gives numbers', '报表给得出数字')}</h3>
              <p>{t(lang, 'But people still have to work out what changed, why it might have changed and what to check next.', '但用户还得自己判断哪里变了、可能为什么、下一步该查什么。')}</p>
            </div>
            <div className="case-panel">
              <h3>{t(lang, 'AI gives answers', 'AI 给得出答案')}</h3>
              <p>{t(lang, 'But a confident sentence is hard to check, and a number without a source is hard to trust.', '但一句听起来很确定的话很难核对，一个没有出处的数字也很难相信。')}</p>
            </div>
            <div className="case-panel case-panel--accent">
              <h3>{t(lang, 'The question this product asks', '这个产品要回答的问题')}</h3>
              <p>
                {t(
                  lang,
                  'Can someone with no data background understand a conclusion and still check its evidence?',
                  '怎样让不懂数据分析的人也能看懂结论，同时又可以核对它的证据？',
                )}
              </p>
            </div>
          </div>
        </section>

        <section className="case-section glass">
          <p className="micro">03</p>
          <h2>{t(lang, 'The product goal', '产品目标')}</h2>
          <p className="case-lede">
            {t(
              lang,
              'Help a content operator read a weekly report and come away with three things: what changed, where to look first, and how far the conclusion can be trusted — then turn that into an editable report.',
              '让不懂数据分析的内容运营看懂一份周报，能说清三件事：哪里变了、先查哪里、这个结论能信到什么程度——并把它变成一份可编辑的报告。',
            )}
          </p>
          <ul className="case-list">
            <li>{t(lang, 'Not just “show a chart”, but “answer the question behind the chart”.', '不是“多画几张图”，而是回答图背后的问题。')}</li>
            <li>{t(lang, 'Not “trust the AI”, but “check its evidence”.', '不是“相信 AI”，而是“核对证据”。')}</li>
            <li>{t(lang, 'Not “predict the future”, but “understand what already happened”.', '不是“预测未来”，而是“看懂已经发生的事”。')}</li>
          </ul>
        </section>

        <section className="case-section glass">
          <p className="micro">04</p>
          <h2>{t(lang, 'One project, one workflow: from evidence to AI quality', '一个项目，一条工作流：从证据到 AI 质量')}</h2>
          <ol className="case-flow">
            <li><strong>{t(lang, '01 Findings — what happened?', '01 发现 —— 发生了什么？')}</strong><span>{t(lang, 'Choose the data and window, then read findings with evidence and caveats. Put only the findings you trust into the evidence bag.', '选数据与对比窗口，读带证据和边界的发现；只把愿意采用的放进证据袋。')}</span></li>
            <li><strong>{t(lang, '02 Decision brief — what matters now?', '02 决策简报 —— 这周最值得管什么？')}</strong><span>{t(lang, 'Turn the same selected evidence into one page of judgement, meeting actions and limits. Edit the title and summary, export Markdown or print.', '把同一组已选证据压缩成一页判断、周会动作与边界；可改标题导语、导出 Markdown 或打印。')}</span></li>
            <li><strong>{t(lang, '03 AI feature PRD — what should we build?', '03 AI 功能 PRD —— 接下来做什么？')}</strong><span>{t(lang, 'Pick the evidence to cite and fill in the brief. The local template writes ten sections and keeps unknowns as “to confirm”; a configured model can only propose rewrites that you explicitly apply or undo.', '勾选证据并填写简报；本地模板生成 10 个章节，未知处保持“待确认”。配置模型后只能提改写提案，必须由你点应用，可撤销。')}</span></li>
            <li><strong>{t(lang, '04 AI quality — can we trust it?', '04 AI 质量 —— 做出来靠不靠谱？')}</strong><span>{t(lang, 'Run the same eight golden tasks on rule and model channels. Check tool calls, schema, grounded facts and whether the requested channel actually answered; a fallback never counts as a model pass.', '在同一组 8 个黄金任务上跑规则与模型两个通道；检查工具、结构、事实，以及请求的模型通道是否真正完成——回退不能算模型通过。')}</span></li>
            <li><strong>{t(lang, 'Feedback and red team', '用户反馈与红队')}</strong><span>{t(lang, 'Rate real assistant results. Negative ratings flow into a review queue; red-team checks cover prompt injection, unsupported numbers, causal overclaim and no-key fallback.', '给真实助手结果打分，差评回流到待复核队列；红队检查覆盖提示词注入、无依据数字、因果越界与无 Key 回退。')}</span></li>
            <li><strong>{t(lang, 'Back to findings for the next round', '回到发现，开始下一轮')}</strong><span>{t(lang, 'A failed check becomes a new question, a missing piece of evidence or a PRD revision. Every stage shares the same project context and next-step handoff.', '失败的检查变成下一轮的问题、缺失的证据或 PRD 修订；每个阶段共享同一项目上下文与下一步交接。')}</span></li>
          </ol>
          <a className="case-inline-link" href="#/guide">{t(lang, 'See the illustrated guide →', '看完整图文指南 →')}</a>
        </section>

        <section className="case-section glass">
          <p className="micro">05</p>
          <h2>{t(lang, 'Why it is designed this way: key tradeoffs', '为什么这样设计：关键取舍')}</h2>
          <div className="case-grid case-grid--decisions">
            {decisions.map((item) => (
              <article className="case-panel" key={item.title.en}>
                <h3>{tx(item.title, lang)}</h3>
                <p>{tx(item.body, lang)}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="case-section glass">
          <p className="micro">06</p>
          <h2>{t(lang, 'What comes first, next and later', '需求优先级：现在、下一步、以后')}</h2>
          <div className="case-priorities">
            {priorities.map((item) => (
              <div key={item.label.en}>
                <h3>{tx(item.label, lang)}</h3>
                <p>{tx(item.text, lang)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="case-section glass">
          <p className="micro">07</p>
          <h2>{t(lang, 'How we would know it helps', '怎么判断它有用')}</h2>
          <ul className="case-list">
            <li>{t(lang, 'A user can say, without help, what changed, where to look next and what the conclusion does not prove.', '用户不用别人解释，就能说出哪里变了、下一步先查什么、这个结论不能证明什么。')}</li>
            <li>{t(lang, 'The first useful finding takes less time than reading the raw table alone.', '第一次得到有用发现，比单看原始表更快。')}</li>
            <li>{t(lang, 'Users choose findings they trust and can explain why they left others out.', '用户能选出自己愿意采用的发现，并说出为什么放弃其他发现。')}</li>
          </ul>
          <p className="case-callout">
            {t(
              lang,
              'Current status: the mechanics have passed functional and offline checks; real user testing has not started. The next step is a short task test with about five content operators.',
              '当前状态：功能和离线检查已经通过；真实用户测试还没开始。下一步是找约 5 位内容运营做一次短任务测试。',
            )}
          </p>
        </section>

        <section className="case-section glass">
          <p className="micro">08</p>
          <h2>{t(lang, 'What the first real AI evaluation showed', '第一次真实 AI 评测看到了什么')}</h2>
          <ul className="case-list">
            <li>{t(lang, 'The deterministic rule baseline passes all 8 fixed golden tasks without calling a model.', '确定性规则基线在 8 个固定黄金任务上全部通过，不调用任何模型。')}</li>
            <li>{t(lang, 'First real Zhipu GLM-4-Flash run: 7/8 passed, 0 fallbacks, 30.7 seconds. The failing task was “what does this table cover?” — the model called get_dataset_summary only, while the rubric also demanded get_period_totals. The answer itself was correct and grounded.', '第一次智谱 GLM-4-Flash 真实运行：7/8 通过，0 次回退，30.7 秒。失败题是“这张表覆盖了什么数据？”——模型只调用 get_dataset_summary，而评测规则还强制要求 get_period_totals；模型回答本身正确且有依据。')}</li>
            <li>{t(lang, 'We kept the original 7/8 run and fixed the over-strict rubric instead of hiding the failure. Retest with the same model: 8/8, 0 fallbacks, 30.5 seconds; every case answered on the model channel. Both raw JSON runs are archived under docs/eval.', '我们保留原始 7/8 记录，修正过严的评测规则，而不是隐藏失败。同一模型复测：8/8，0 次回退，30.5 秒，全部由模型通道完成。两份原始 JSON 都保存在 docs/eval 下。')}</li>
            <li>{t(lang, 'The browser initially blocked direct Zhipu calls with CORS, and the old scorer wrongly counted rule fallbacks as model passes. The app now has an explicit model-channel check and a local same-origin bridge; the API key stays in the browser and is never committed.', '浏览器最初因 CORS 无法直连智谱，旧评分还会把规则回退误算成模型通过。现在增加了明确的“模型通道”检查与本地同源桥接；API Key 只留在浏览器，不入库。')}</li>
            <li>{t(lang, 'The red-team checks are three deterministic guardrails, not a general model red-team. This is one small Chinese run on one synthetic dataset, not a broad benchmark; token usage is not recorded.', '红队是三组确定性护栏检查，不是通用模型红队；这也只是在一个合成数据集上的一次小规模中文验证，不是广泛基准，且尚未记录 Token 用量。')}</li>
          </ul>
          <p className="case-small">
            {t(
              lang,
              'Read the evidence rather than the headline: the 8/8 came after a rubric fix, and the 7/8 failure is preserved. The detailed record and both raw runs are in docs/eval.',
              '请看证据而不是只看大数字：8/8 来自修正评测规则后的复测，原始 7/8 失败案例也完整保留。详细记录与两份原始运行在 docs/eval。',
            )}
          </p>
        </section>

        <section className="case-section glass">
          <p className="micro">09</p>
          <h2>{t(lang, 'Data and privacy', '数据与隐私')}</h2>
          <ul className="case-list">
            {privacyPoints.map((point) => <li key={point.en}>{tx(point, lang)}</li>)}
          </ul>
        </section>

        <section className="case-section glass">
          <p className="micro">10</p>
          <h2>{t(lang, 'Frequently asked questions', '常见问题')}</h2>
          <div className="case-faq">
            {faqs.map((item) => (
              <details key={item.q.en}>
                <summary>{tx(item.q, lang)}</summary>
                <p>{tx(item.a, lang)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="case-section glass">
          <p className="micro">11</p>
          <h2>{t(lang, 'Known limits and what comes next', '已知限制与下一步')}</h2>
          <ul className="case-list">
            <li>{t(lang, 'Only weekly content-operations tables with the known fields; not an arbitrary Excel or industry analysis tool.', '只支持字段匹配的按周内容运营数据表，不是任意 Excel 或任意行业的分析工具。')}</li>
            <li>{t(lang, 'A design prototype: no accounts, real-time data or team workspace; report edits live only for the current page session.', '这是设计原型：没有账号、实时数据或团队协作；报告文字修改只在当前页面会话里保留。')}</li>
            <li>{t(lang, 'It shows evidence and limits, not causal proof. An unusual week can be noise; a contribution share is not a cause.', '它展示证据和边界，不证明因果；单周异常可能是噪声，贡献占比也不是原因。')}</li>
            <li>{t(lang, 'Only the Zhipu GLM-4-Flash path has been exercised with a real key, in Chinese and on one small synthetic dataset. Token usage is not captured yet, and repeated runs or other providers are untested.', '目前只用真实 Key 验证了智谱 GLM-4-Flash、中文和一份小型合成数据集；还没有记录 Token 用量，也未验证其他 Provider 或多次重复运行。')}</li>
            <li>{t(lang, 'Zhipu does not allow direct browser calls by CORS. The local preview server or Vite dev proxy bridges it; the rule baseline needs neither a key nor the bridge.', '智谱接口不支持浏览器直连（CORS）；本地预览服务器或 Vite 开发代理提供桥接。规则基线不需要 Key，也不需要桥接。')}</li>
            <li>{t(lang, 'Next: user interviews and task tests, clearer metric explanations, then more content-operations templates.', '下一步：做用户访谈和任务测试，把指标解释写得更清楚，再考虑更多内容运营分析模板。')}</li>
          </ul>
        </section>

        <section className="guide-end case-end glass">
          <h2>{t(lang, 'See it working for yourself.', '看它实际跑一遍。')}</h2>
          <p>{t(lang, 'Start with the sample; no upload is needed.', '先用内置样本试一次，不需要上传。')}</p>
          <a className="gl-primary" href="#/configure">{t(lang, 'Set up the analysis', '去配置分析')} <span aria-hidden="true">→</span></a>
        </section>

        <div className="case-appendix">
          <WhatItDoes />
          <ExamplePrimer />
        </div>
      </main>
    </div>
  );
}

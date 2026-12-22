import {
  agentProviders,
  AgentError,
  askAgent,
  type AgentSettings,
} from './agent';
import type { Analysis } from './analysis';
import type { InsightLike } from './customQuestions';
import { t, tx, type Lang } from './i18n';
import type { AgentAnswer } from './rule-agent';
import { runTool, type ToolContext, type ToolReceipt } from './tools';

export type AgentMode = 'ask' | 'suggest' | 'report' | 'review' | 'plan';
export type TaskMode = Exclude<AgentMode, 'ask'>;

export type TaskTone = 'high' | 'medium' | 'watch' | 'risk' | 'ok';

export type TaskEvidence = {
  label: string;
  value: string;
};

export type TaskCard = {
  id: string;
  tone: TaskTone;
  eyebrow: string;
  title: string;
  body: string;
  evidence: TaskEvidence[];
  receipts: ToolReceipt[];
  fix?: string;
  followUp?: string;
};

export type ReportPatch = {
  title?: string;
  standfirst?: string;
  add?: string[];
  remove?: string[];
};

export type ReportProposal = {
  id: string;
  label: string;
  summary: string;
  changes: {
    kind: 'title' | 'standfirst' | 'add' | 'remove';
    label: string;
    before?: string;
    after?: string;
  }[];
  patch: ReportPatch;
  undoPatch: ReportPatch;
  receipts: ToolReceipt[];
};

export type AgentTaskResult = {
  mode: TaskMode;
  channel: 'rule' | 'model';
  fallbackReason?: AgentAnswer['fallbackReason'];
  fallbackDetail?: string;
  intro: string;
  cards: TaskCard[];
  proposals: ReportProposal[];
  receipts: ToolReceipt[];
  verdict?: 'clear' | 'check';
};

export type AgentTaskState = {
  ctx: ToolContext;
  lang: Lang;
  analysis: Analysis;
  all: InsightLike[];
  selected: InsightLike[];
  reportTitle: string;
  reportStandfirst: string;
  reportAutoTitle: string;
  reportAutoStandfirst: string;
  reportEditable: boolean;
};

function stripNextLead(value: string) {
  return value.replace(/^(?:Next check[：:]?\s*|下一步(?:检查|查)?[：:]?\s*)/i, '').trim();
}

function splitAction(value: string, lang: Lang) {
  const clean = stripNextLead(value);
  const match = /^(.{1,100}?)([。！？]|[.!?](?=\s|$))(?:\s*)(.*)$/su.exec(clean);
  if (!match) return { lead: clean, rest: '' };
  return { lead: match[1].trim(), rest: match[3].trim() };
}

function firstSentence(value: string) {
  const match = /^(.{1,180}?)([。！？]|[.!?](?=\s|$))/su.exec(value.trim());
  return match ? match[1].trim() : value.trim();
}

function evidenceOf(insight: InsightLike, lang: Lang, limit = 2): TaskEvidence[] {
  return insight.evidence.slice(0, limit).map((item) => ({
    label: tx(item.label, lang),
    value: tx(item.value, lang),
  }));
}

function receiptKey(receipt: ToolReceipt) {
  return `${receipt.tool}:${JSON.stringify(receipt.args)}`;
}

function uniqueReceipts(...groups: (ToolReceipt | null)[][]): ToolReceipt[] {
  const seen = new Set<string>();
  const result: ToolReceipt[] = [];
  for (const group of groups) {
    for (const receipt of group) {
      if (!receipt) continue;
      const key = receiptKey(receipt);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(receipt);
    }
  }
  return result;
}

function receiptForInsight(state: AgentTaskState, insight: InsightLike) {
  if (!['trend', 'driver', 'anomaly', 'structure', 'efficiency'].includes(insight.id)) {
    return null;
  }
  const result = runTool('list_findings', { skill: insight.id }, state.ctx);
  return result.ok ? result.receipt : null;
}

function receiptForFindings(state: AgentTaskState) {
  const result = runTool('list_findings', {}, state.ctx);
  return result.ok ? result.receipt : null;
}

function insightScore(insight: InsightLike, analysis: Analysis) {
  switch (insight.id) {
    case 'anomaly':
      return analysis.anomaly.significant ? 100 : 68;
    case 'driver':
      return 92;
    case 'structure':
      return 84;
    case 'efficiency':
      return 76;
    case 'trend':
      return 64;
    default:
      return 70;
  }
}

function toneFor(score: number): TaskTone {
  if (score >= 90) return 'high';
  if (score >= 70) return 'medium';
  return 'watch';
}

export function taskToneLabel(tone: TaskTone, lang: Lang) {
  switch (tone) {
    case 'high':
      return t(lang, 'High priority', '高优先');
    case 'medium':
      return t(lang, 'Worth doing', '值得做');
    case 'watch':
      return t(lang, 'Keep watching', '继续观察');
    case 'risk':
      return t(lang, 'Needs a look', '需要检查');
    default:
      return t(lang, 'Checked', '已核对');
  }
}

/**
 * Safe follow-up questions that the deterministic ask route already knows how
 * to answer. They turn a recommendation into a next, explainable step.
 */
function followUpQuestion(insight: InsightLike, lang: Lang) {
  switch (insight.id) {
    case 'anomaly':
      return t(lang, 'Which week was the most unusual?', '哪一周最异常？');
    case 'driver':
      return t(lang, 'Break down what changed by content type.', '按内容类型拆解一下变化。');
    case 'structure':
      return t(lang, 'How did the channel mix change?', '渠道结构有什么变化？');
    case 'efficiency':
      return t(lang, 'How is cost per lead calculated?', '单次咨询成本怎么算？');
    case 'trend':
      return t(lang, 'How is read-through calculated?', '阅读率是怎么算的？');
    default:
      return t(lang, 'Which findings are worth writing?', '有哪些值得写的发现？');
  }
}

function filterInsightsForInstruction(
  pool: InsightLike[],
  instruction: string,
) {
  const q = instruction.trim().toLowerCase();
  if (!q || /全部|所有|\ball\b|\beverything\b/.test(q)) return { pool, filtered: false };
  const wanted = new Set<string>();
  const types: { id: string; pattern: RegExp }[] = [
    { id: 'anomaly', pattern: /异常|离群|单周|anomal|outlier|unusual|worst|spike|dip/ },
    { id: 'driver', pattern: /拆解|驱动|下降来源|视频|内容类型|content|driver|decline|what changed/ },
    { id: 'structure', pattern: /结构|搜索|渠道|机会|structure|channel|search|growth/ },
    { id: 'efficiency', pattern: /成本|花费|投放|效率|单次咨询|获客|cost|spend|efficiency|expensive|budget/ },
    { id: 'trend', pattern: /趋势|整体|总览|曝光|阅读率|trend|overall|reading/ },
  ];
  for (const type of types) if (type.pattern.test(q)) wanted.add(type.id);
  if (wanted.size === 0) return { pool, filtered: false };
  const matched = pool.filter((insight) => wanted.has(insight.id));
  return matched.length > 0 ? { pool: matched, filtered: true } : { pool, filtered: false };
}

function selectedCard(state: AgentTaskState, insight: InsightLike): TaskCard {
  const lang = state.lang;
  const action = splitAction(tx(insight.action, lang), lang);
  return {
    id: `suggest-${insight.id}`,
    tone: toneFor(insightScore(insight, state.analysis)),
    eyebrow: tx(insight.typeLabel, lang),
    title: action.lead || tx(insight.title, lang),
    body: action.rest,
    evidence: evidenceOf(insight, lang),
    receipts: uniqueReceipts([receiptForInsight(state, insight)]),
    followUp: followUpQuestion(insight, lang),
  };
}

function missingCard(state: AgentTaskState, insight: InsightLike): TaskCard {
  const lang = state.lang;
  return {
    id: `suggest-${insight.id}`,
    tone: 'watch',
    eyebrow: t(lang, 'Not in the report yet', '还未写入报告'),
    title: t(lang, `Consider adding: ${tx(insight.title, lang)}`, `考虑加入：${tx(insight.title, lang)}`),
    body: tx(insight.summary, lang),
    evidence: evidenceOf(insight, lang, 1),
    receipts: uniqueReceipts([receiptForInsight(state, insight)]),
    followUp: followUpQuestion(insight, lang),
  };
}

function buildSuggestions(state: AgentTaskState, instruction = ''): AgentTaskResult {
  const lang = state.lang;
  const allFiltered = filterInsightsForInstruction(state.all, instruction);
  const pool = allFiltered.pool;
  const selectedIds = new Set(state.selected.map((insight) => insight.id));
  const scopedSelected = pool.filter((insight) => selectedIds.has(insight.id));
  const scopedMissing = pool.filter((insight) => !selectedIds.has(insight.id));
  const selectedSorted = [...scopedSelected].sort(
    (a, b) => insightScore(b, state.analysis) - insightScore(a, state.analysis),
  );
  const chosen = selectedSorted.slice(0, Math.min(4, selectedSorted.length));
  const target =
    scopedSelected.length >= 2
      ? Math.min(4, scopedSelected.length)
      : scopedSelected.length === 1
        ? Math.min(2, pool.length)
        : Math.min(4, pool.length);
  if (chosen.length < target) {
    const missing = [...scopedMissing].sort(
      (a, b) => insightScore(b, state.analysis) - insightScore(a, state.analysis),
    );
    for (const insight of missing) {
      if (chosen.length >= target) break;
      if (!chosen.some((item) => item.id === insight.id)) chosen.push(insight);
    }
  }
  const cards = chosen.slice(0, 4).map((insight) =>
    selectedIds.has(insight.id) ? selectedCard(state, insight) : missingCard(state, insight),
  );
  return {
    mode: 'suggest',
    channel: 'rule',
    intro:
      cards.length === 0
        ? t(lang, 'No findings are available to advise on yet.', '现在还没有可用来给出建议的发现。')
        : allFiltered.filtered
          ? t(
              lang,
              'Focused on your request — the relevant verified steps:',
              '按你的要求，先看这些相关的已核对步骤：',
            )
          : t(
              lang,
              'Grounded next steps from the findings currently in view:',
              '根据当前看到的发现，建议按这个顺序处理：',
            ),
    cards,
    proposals: [],
    receipts: uniqueReceipts(...cards.map((card) => card.receipts)),
  };
}

function buildReview(state: AgentTaskState, instruction = ''): AgentTaskResult {
  const lang = state.lang;
  const cards: TaskCard[] = [];
  const selected = state.selected;
  const findingsReceipt = receiptForFindings(state);
  const receipts = uniqueReceipts([findingsReceipt]);

  if (selected.length === 0) {
    cards.push({
      id: 'review-empty',
      tone: 'high',
      eyebrow: t(lang, 'Coverage', '覆盖'),
      title: t(lang, 'No findings are in the report yet.', '报告里还没有写入发现。'),
      body: t(
        lang,
        'Ask the workbench to add at least one finding before sharing this report.',
        '先把至少一条发现加入报告，再分享这份草稿。',
      ),
      evidence: [],
      receipts: [],
      fix: t(lang, 'Return to the workbench and add the findings you trust.', '回到工作台，把可信的发现加入报告。'),
    });
  }

  for (const insight of selected) {
    if (insight.evidence.length === 0) {
      cards.push({
        id: `review-evidence-${insight.id}`,
        tone: 'high',
        eyebrow: t(lang, 'Evidence', '证据'),
        title: t(lang, `No evidence is attached to “${tx(insight.title, lang)}”.`, `「${tx(insight.title, lang)}」没有附证据。`),
        body: t(lang, 'A finding without evidence should not be presented as a conclusion.', '没有数字依据的发现不应该当成结论。'),
        evidence: [],
        receipts: [],
        fix: t(lang, 'Add a number from the source table or remove the finding from the report.', '补上来自原表的数字，或把这条发现移出报告。'),
      });
    }
  }

  const claims = [
    { label: t(lang, 'report title', '报告标题'), text: state.reportTitle },
    { label: t(lang, 'report standfirst', '报告导语'), text: state.reportStandfirst },
    ...selected.slice(0, 2).map((insight) => ({
      label: t(lang, `the ${tx(insight.typeLabel, lang)} heading`, `${tx(insight.typeLabel, lang)}标题`),
      text: tx(insight.title, lang),
    })),
  ];
  const causal =
    lang === 'zh'
      ? /因为|由于|导致|造成|所以|因此|必然|一定会/g
      : /\bbecause\b|\bdue to\b|\bcaus(?:e|ed|es|ing)\b|\btherefore\b|\bguarantee\b|\bwill (?:rise|fall|increase|decrease)\b/gi;
  let causalCount = 0;
  for (const claim of claims) {
    causal.lastIndex = 0;
    const match = causal.exec(claim.text);
    if (!match) continue;
    causalCount += 1;
    const start = Math.max(0, match.index - 24);
    const excerpt = claim.text.slice(start, start + 70).replace(/\s+/g, ' ').trim();
    cards.push({
      id: `review-cause-${causalCount}`,
      tone: 'medium',
      eyebrow: t(lang, 'Wording', '措辞'),
      title: t(lang, 'Check the causal wording.', '检查因果措辞。'),
      body: t(
        lang,
        `The ${claim.label} says “${match[0]}”. The table shows an association unless a controlled check was run.`,
        `${claim.label}里出现了「${match[0]}」。除非做过对照验证，否则这张表只能说明相关，不能说明原因。`,
      ),
      evidence: [{ label: claim.label, value: excerpt }],
      receipts: uniqueReceipts([findingsReceipt]),
      fix: t(lang, 'Use “associated with” or “came from” unless the causal claim can be checked.', '改成“相关”“主要来自”等表述，除非有能验证因果的证据。'),
    });
  }

  // Every number in the report's own framing should be traceable to one of the
  // selected findings. Four-digit calendar years are ignored on purpose.
  const supportedNumbers = new Set(
    numberTokens(
      selected
        .map((insight) =>
          [
            tx(insight.title, lang),
            tx(insight.summary, lang),
            tx(insight.caveat, lang),
            tx(insight.action, lang),
            ...insight.evidence.flatMap((item) => [tx(item.label, lang), tx(item.value, lang)]),
          ].join(' '),
        )
        .join(' '),
    ),
  );
  const narrativeClaims = [
    { label: t(lang, 'report title', '报告标题'), text: state.reportTitle },
    { label: t(lang, 'report standfirst', '报告导语'), text: state.reportStandfirst },
  ];
  let unsupportedNumberCount = 0;
  for (const claim of narrativeClaims) {
    const unknown = Array.from(new Set(numberTokens(claim.text))).filter(
      (token) => !supportedNumbers.has(token) && !/^\d{4}$/.test(token),
    );
    if (unknown.length === 0) continue;
    unsupportedNumberCount += 1;
    cards.push({
      id: `review-number-${unsupportedNumberCount}`,
      tone: 'high',
      eyebrow: t(lang, 'Numbers', '数字'),
      title: t(lang, `Check the number ${unknown.join(', ')} in the ${claim.label}.`, `${claim.label}里的数字 ${unknown.join(', ')} 需要核对。`),
      body: t(
        lang,
        'It does not appear in the selected findings or their evidence. The report should not look more precise than the table.',
        '这个数字没有出现在已选发现或它们的证据里。报告不应比原表更精确。',
      ),
      evidence: [{ label: claim.label, value: claim.text.slice(0, 100) }],
      receipts: uniqueReceipts([findingsReceipt]),
      fix: t(lang, 'Check the source table, or put back a value that is in the selected evidence.', '核对原表，或改回已选证据里能查到的数字。'),
    });
  }

  if (selected.length > 0 && selected.length < state.all.length) {
    const missing = state.all.filter(
      (insight) => !selected.some((kept) => kept.id === insight.id),
    );
    cards.push({
      id: 'review-coverage',
      tone: 'watch',
      eyebrow: t(lang, 'Coverage reminder', '覆盖提醒'),
      title: t(lang, `${missing.length} available findings are not in this report.`, `还有 ${missing.length} 条发现未写入这份报告。`),
      body: t(
        lang,
        'That is fine if they are outside the argument. Otherwise, add them in the workbench before sharing.',
        '如果它们不在这篇文章的论证范围里，可以不加；如果相关，分享前回工作台补上。',
      ),
      evidence: missing.slice(0, 3).map((insight) => ({
        label: tx(insight.typeLabel, lang),
        value: tx(insight.title, lang),
      })),
      receipts: uniqueReceipts([findingsReceipt]),
      fix: t(lang, 'Review the missing findings in the workbench.', '回工作台检查未写入的发现。'),
    });
  }

  if (selected.length > 0 && cards.length === 0) {
    const first = selected[0];
    cards.push({
      id: 'review-ok',
      tone: 'ok',
      eyebrow: t(lang, 'Checks passed', '核对通过'),
      title: t(lang, 'The current wording stays within the evidence.', '当前表述没有超出证据。'),
      body: t(
        lang,
        `Checked ${selected.length} selected findings, the report title and standfirst. No causal overclaim or unsupported number was detected.`,
        `已核对 ${selected.length} 条已选发现的标题、报告标题与导语，没有发现因果越界或无依据数字。`,
      ),
      evidence: evidenceOf(first, lang, 1),
      receipts: uniqueReceipts([findingsReceipt]),
    });
  }

  const q = instruction.trim().toLowerCase();
  const focusGroups: { key: string; pattern: RegExp; label: string }[] = [
    { key: 'number', pattern: /数字|数值|number|figure|precision|精确/, label: t(lang, 'numbers', '数字') },
    { key: 'cause', pattern: /因果|原因|因为|导致|措辞|说法|causal|caus|wording|claim|overclaim|越界/, label: t(lang, 'causal wording', '因果措辞') },
    { key: 'evidence', pattern: /依据|证据|支撑|无据|evidence|support|proof/, label: t(lang, 'evidence', '证据') },
    { key: 'coverage', pattern: /覆盖|漏|未写入|missing|coverage/, label: t(lang, 'coverage', '覆盖范围') },
  ];
  const focus = focusGroups.filter((group) => group.pattern.test(q));
  let visibleCards = cards;
  if (focus.length > 0) {
    const groupOf = (id: string) => {
      if (id.startsWith('review-number')) return 'number';
      if (id.startsWith('review-cause')) return 'cause';
      if (id.startsWith('review-evidence')) return 'evidence';
      if (id === 'review-coverage') return 'coverage';
      return id === 'review-ok' || id === 'review-empty' ? 'general' : '';
    };
    const wanted = new Set(focus.map((group) => group.key));
    visibleCards = cards.filter((card) => wanted.has(groupOf(card.id)) || groupOf(card.id) === 'general');
    if (visibleCards.length === 0 && selected.length > 0) {
      visibleCards = [
        {
          id: 'review-focus-clear',
          tone: 'ok',
          eyebrow: t(lang, 'Checks passed', '核对通过'),
          title: t(lang, 'Nothing surfaced in the part you asked about.', '你指定的这部分，没有发现问题。'),
          body: t(
            lang,
            `No ${focus.map((group) => group.label).join(' / ')} issue was found in the current draft. This is a focused check, not a clean bill for every dimension.`,
            `当前草稿没有发现「${focus.map((group) => group.label).join(' / ')}」方面的问题。这只是针对你指定范围的检查。`,
          ),
          evidence: [],
          receipts: uniqueReceipts([findingsReceipt]),
        },
      ];
    }
  }

  const hard = visibleCards.some((card) => card.tone === 'high' || card.tone === 'medium');
  const focusLabel = focus.map((group) => group.label).join(' / ');
  return {
    mode: 'review',
    channel: 'rule',
    intro:
      focus.length > 0
        ? hard
          ? t(lang, `Focused on ${focusLabel} — these points need your eye.`, `按「${focusLabel}」重点检查——有需要看的地方。`)
          : t(lang, `Focused on ${focusLabel} — nothing surfaced there.`, `按「${focusLabel}」重点检查——这部分没有发现问题。`)
        : hard
          ? t(lang, 'Review complete — these points need your eye.', '审查完成——这几处需要你看一眼。')
          : cards.length === 1 && cards[0].tone === 'ok'
            ? t(lang, 'Review complete — no overclaim found.', '审查完成——没有发现越界表述。')
            : t(lang, 'Review complete. Notes for context are below.', '审查完成——下面是一些补充提醒。'),
    cards: visibleCards,
    proposals: [],
    receipts,
    verdict: hard ? 'check' : 'clear',
  };
}

function buildPlan(state: AgentTaskState, instruction = ''): AgentTaskResult {
  const lang = state.lang;
  const basePool = state.selected.length > 0 ? state.selected : state.all;
  const filtered = filterInsightsForInstruction(basePool, instruction);
  const pool = filtered.pool;
  const sorted = [...pool].sort(
    (a, b) => insightScore(b, state.analysis) - insightScore(a, state.analysis),
  );
  const cards = sorted.slice(0, 5).map((insight, index): TaskCard => {
    const action = splitAction(tx(insight.action, lang), lang);
    return {
      id: `plan-${insight.id}`,
      tone: toneFor(insightScore(insight, state.analysis)),
      eyebrow: t(
        lang,
        `Step ${String(index + 1).padStart(2, '0')} · ${tx(insight.typeLabel, lang)}`,
        `步骤 ${String(index + 1).padStart(2, '0')} · ${tx(insight.typeLabel, lang)}`,
      ),
      title: action.lead || tx(insight.title, lang),
      body: action.rest || tx(insight.summary, lang),
      evidence: evidenceOf(insight, lang),
      receipts: uniqueReceipts([receiptForInsight(state, insight)]),
      followUp: followUpQuestion(insight, lang),
    };
  });
  return {
    mode: 'plan',
    channel: 'rule',
    intro:
      filtered.filtered
        ? t(
            lang,
            'Focused on your request — this is the amended check order:',
            '按你的要求，先核对这一部分，顺序如下：',
          )
        : state.selected.length === 0
          ? t(
              lang,
              'Nothing is in the report yet. This is a proposed investigation order for the available findings.',
              '报告里还没有发现。先按这个顺序调查当前可用的发现：',
            )
          : t(lang, 'A proposed order for the checks before the weekly meeting:', '建议按这个顺序核对，再决定周会上怎么改：'),
    cards,
    proposals: [],
    receipts: uniqueReceipts(...cards.map((card) => card.receipts)),
  };
}

function makeTitleProposal(
  state: AgentTaskState,
  id: string,
  title: string,
  summary: string,
  label: string,
) {
  return {
    id,
    label,
    summary,
    changes: [
      {
        kind: 'title' as const,
        label: t(state.lang, 'Title', '标题'),
        before: state.reportTitle,
        after: title,
      },
    ],
    patch: { title },
    undoPatch: { title: state.reportTitle },
    receipts: uniqueReceipts([receiptForFindings(state)]),
  };
}

function makeStandfirstProposal(
  state: AgentTaskState,
  id: string,
  standfirst: string,
  summary: string,
  label: string,
) {
  return {
    id,
    label,
    summary,
    changes: [
      {
        kind: 'standfirst' as const,
        label: t(state.lang, 'Standfirst', '导语'),
        before: state.reportStandfirst,
        after: standfirst,
      },
    ],
    patch: { standfirst },
    undoPatch: { standfirst: state.reportStandfirst },
    receipts: uniqueReceipts([receiptForFindings(state)]),
  };
}

function buildReport(state: AgentTaskState, instruction: string): AgentTaskResult {
  const lang = state.lang;
  const proposals: ReportProposal[] = [];
  const lead = state.selected[0];
  const selectedIds = new Set(state.selected.map((insight) => insight.id));

  if (lead) {
    const leadTitle = tx(lead.title, lang);
    if (state.reportEditable && leadTitle.trim() !== state.reportTitle.trim()) {
      proposals.push(
        makeTitleProposal(
          state,
          'report-title-lead',
          leadTitle,
          t(lang, 'Use the main finding as the report title. It states the most important claim first.', '用主文标题做报告标题，读者第一眼就知道最重要的判断。'),
          t(lang, 'Try the main finding as the title', '用主文标题当报告标题'),
        ),
      );
    }
  }

  if (state.reportEditable) {
    const shorter = firstSentence(state.reportStandfirst);
    if (shorter && shorter !== state.reportStandfirst && shorter.length < state.reportStandfirst.length - 8) {
      proposals.push(
        makeStandfirstProposal(
          state,
          'report-standfirst-short',
          shorter,
          t(lang, 'Keep the opening sentence and move the rest into the report body.', '先留第一句结论和关键数字，其余内容留在正文里。'),
          t(lang, 'Tighten the standfirst to one sentence', '把导语收紧成一句'),
        ),
      );
    }
    if (state.reportTitle !== state.reportAutoTitle || state.reportStandfirst !== state.reportAutoStandfirst) {
      const patch: ReportPatch = {};
      const undo: ReportPatch = {};
      const changes: ReportProposal['changes'] = [];
      if (state.reportTitle !== state.reportAutoTitle) {
        patch.title = state.reportAutoTitle;
        undo.title = state.reportTitle;
        changes.push({
          kind: 'title',
          label: t(lang, 'Title', '标题'),
          before: state.reportTitle,
          after: state.reportAutoTitle,
        });
      }
      if (state.reportStandfirst !== state.reportAutoStandfirst) {
        patch.standfirst = state.reportAutoStandfirst;
        undo.standfirst = state.reportStandfirst;
        changes.push({
          kind: 'standfirst',
          label: t(lang, 'Standfirst', '导语'),
          before: state.reportStandfirst,
          after: state.reportAutoStandfirst,
        });
      }
      proposals.push({
        id: 'report-restore-auto',
        label: t(lang, 'Restore the generated title and standfirst', '恢复自动生成的标题和导语'),
        summary: t(lang, 'Return both fields to the automatic wording for the current selection.', '把这两个字段恢复成当前选择对应的自动文案。'),
        changes,
        patch,
        undoPatch: undo,
        receipts: uniqueReceipts([receiptForFindings(state)]),
      });
    }
  }

  const missing = state.all
    .filter((insight) => !selectedIds.has(insight.id))
    .sort((a, b) => insightScore(b, state.analysis) - insightScore(a, state.analysis));
  if (missing.length > 0) {
    const candidate = missing[0];
    proposals.push({
      id: `report-add-${candidate.id}`,
      label: t(lang, `Add “${tx(candidate.title, lang)}” back to the report`, `把「${tx(candidate.title, lang)}」加回报告`),
      summary: t(lang, 'A finding you have not included in this draft.', '这是一条还没写进这份报告的发现。加不加由你决定。'),
      changes: [
        {
          kind: 'add',
          label: t(lang, 'Add to report', '加入报告'),
          before: t(lang, 'Not in the report', '未写入'),
          after: tx(candidate.title, lang),
        },
      ],
      patch: { add: [candidate.id] },
      undoPatch: { remove: [candidate.id] },
      receipts: uniqueReceipts([receiptForInsight(state, candidate)]),
    });
  }

  const weakAnomaly = state.selected.find(
    (insight) => insight.id === 'anomaly' && !state.analysis.anomaly.significant,
  );
  if (weakAnomaly) {
    proposals.push({
      id: `report-remove-${weakAnomaly.id}`,
      label: t(lang, 'Consider removing the below-threshold anomaly finding', '考虑移出未达门槛的异常发现'),
      summary: t(
        lang,
        `The gap is ${Math.abs(state.analysis.anomaly.gap_pp).toFixed(1)} points against the ${state.analysis.anomaly.thresholdPp}-point bar. It may be too weak for the main report.`,
        `当前偏离为 ${Math.abs(state.analysis.anomaly.gap_pp).toFixed(1)} 个百分点，门槛是 ${state.analysis.anomaly.thresholdPp} 个百分点；它可能不适合放进正式报告。`,
      ),
      changes: [
        {
          kind: 'remove',
          label: t(lang, 'Remove from report', '移出报告'),
          before: tx(weakAnomaly.title, lang),
          after: t(lang, 'Removed', '移出'),
        },
      ],
      patch: { remove: [weakAnomaly.id] },
      undoPatch: { add: [weakAnomaly.id] },
      receipts: uniqueReceipts([receiptForInsight(state, weakAnomaly)]),
    });
  }

  const q = instruction.toLowerCase();
  const wantsTitle = /标题|title/.test(q);
  const wantsStandfirst = /导语|摘要|开头|standfirst|summary|lede/.test(q);
  const wantsAdd = /加入|补|add|missing|漏/.test(q);
  const wantsRemove = /移出|删除|remove|drop|精简/.test(q);
  const wantsRestore = /恢复|还原|restore|reset/.test(q);
  let filtered = proposals;
  if (wantsTitle || wantsStandfirst || wantsAdd || wantsRemove || wantsRestore) {
    filtered = proposals.filter((proposal) => {
      const kinds = proposal.changes.map((change) => change.kind);
      return (
        (wantsTitle && kinds.includes('title') && proposal.id !== 'report-restore-auto') ||
        (wantsStandfirst && kinds.includes('standfirst') && proposal.id !== 'report-restore-auto') ||
        (wantsAdd && kinds.includes('add')) ||
        (wantsRemove && kinds.includes('remove')) ||
        (wantsRestore && proposal.id === 'report-restore-auto')
      );
    });
  }

  return {
    mode: 'report',
    channel: 'rule',
    intro:
      filtered.length === 0
        ? t(
            lang,
            'I could not turn that into a safe report edit without a model key. Try “title”, “standfirst”, “add” or “remove”, or call the check-up mode.',
            '没有模型 Key 时，我只敢提出能确定的改动。可以试试“标题”“导语”“加入”或“移出”，或先看证据审查。',
          )
        : t(lang, 'Review each proposal; nothing changes until you press Apply.', '每条都是提案；你点「应用」之前，报告不会被改动。'),
    cards: [],
    proposals: filtered,
    receipts: uniqueReceipts(...filtered.map((proposal) => proposal.receipts)),
  };
}

export function buildRuleTask(
  mode: TaskMode,
  state: AgentTaskState,
  instruction = '',
): AgentTaskResult {
  switch (mode) {
    case 'suggest':
      return buildSuggestions(state, instruction);
    case 'review':
      return buildReview(state, instruction);
    case 'plan':
      return buildPlan(state, instruction);
    case 'report':
      return buildReport(state, instruction);
  }
}

function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

function numberTokens(text: string) {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((value) => value.replace(/,/g, ''));
}

function numbersStayGrounded(text: string, source: string) {
  const allowed = new Set(numberTokens(source));
  return numberTokens(text).every((token) => allowed.has(token));
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function adaptCardRefinement(
  mode: TaskMode,
  rule: AgentTaskResult,
  text: string,
  state: AgentTaskState,
): AgentTaskResult | null {
  const json = extractJson(text) as { intro?: unknown; cards?: unknown } | null;
  if (!json || !Array.isArray(json.cards)) return null;
  const byId = new Map(rule.cards.map((card) => [card.id, card]));
  const source = rule.cards
    .map((card) =>
      [
        card.title,
        card.body,
        card.fix ?? '',
        ...card.evidence.flatMap((item) => [item.label, item.value]),
      ].join(' '),
    )
    .join(' ');
  const cards: TaskCard[] = [];
  for (const raw of json.cards) {
    if (!raw || typeof raw !== 'object') continue;
    const record = raw as Record<string, unknown>;
    const id = asText(record.id);
    if (!id) continue;
    const base = byId.get(id);
    if (!base || cards.some((card) => card.id === id)) continue;
    const title = asText(record.title) ?? base.title;
    const body = asText(record.body) ?? base.body;
    if (!numbersStayGrounded(`${title} ${body}`, source)) continue;
    cards.push({
      ...base,
      title,
      body,
      fix: asText(record.fix) ?? base.fix,
    });
  }
  if (mode === 'suggest') {
    const minimum = rule.cards.length >= 2 ? 2 : 1;
    if (cards.length < minimum || cards.length > 4) return null;
  } else if (cards.length === 0) {
    return null;
  }
  return {
    ...rule,
    channel: 'model',
    intro: asText(json.intro) ?? rule.intro,
    cards,
    receipts: uniqueReceipts(
      rule.receipts,
      ...cards.map((card) => card.receipts),
    ),
  };
}

function adaptReportResponse(
  mode: TaskMode,
  rule: AgentTaskResult,
  text: string,
  state: AgentTaskState,
): AgentTaskResult | null {
  if (mode !== 'report') return null;
  const json = extractJson(text) as { intro?: unknown; proposals?: unknown } | null;
  if (!json || !Array.isArray(json.proposals)) return null;
  const allowedIds = new Set(state.all.map((insight) => insight.id));
  const source = [
    state.reportTitle,
    state.reportStandfirst,
    state.reportAutoTitle,
    state.reportAutoStandfirst,
    ...state.all.flatMap((insight) => [
      tx(insight.title, state.lang),
      tx(insight.summary, state.lang),
      ...insight.evidence.flatMap((item) => [
        tx(item.label, state.lang),
        tx(item.value, state.lang),
      ]),
    ]),
  ].join(' ');
  const lang = state.lang;
  const proposals: ReportProposal[] = [];
  for (const raw of json.proposals) {
    if (!raw || typeof raw !== 'object') continue;
    const record = raw as Record<string, unknown>;
    const label = asText(record.label);
    const summary = asText(record.summary);
    if (!label || !summary) continue;
    const title = asText(record.title);
    const standfirst = asText(record.standfirst);
    const add = Array.isArray(record.add)
      ? record.add.filter((id): id is string => typeof id === 'string' && allowedIds.has(id) && !state.selected.some((insight) => insight.id === id))
      : [];
    const remove = Array.isArray(record.remove)
      ? record.remove.filter((id): id is string => typeof id === 'string' && allowedIds.has(id) && state.selected.some((insight) => insight.id === id))
      : [];
    if (!title && !standfirst && add.length === 0 && remove.length === 0) continue;
    const changes: ReportProposal['changes'] = [];
    const patch: ReportPatch = {};
    const undo: ReportPatch = {};
    if (title && state.reportEditable) {
      if (!numbersStayGrounded(title, source)) continue;
      patch.title = title;
      undo.title = state.reportTitle;
      changes.push({
        kind: 'title',
        label: t(lang, 'Title', '标题'),
        before: state.reportTitle,
        after: title,
      });
    }
    if (standfirst && state.reportEditable) {
      if (!numbersStayGrounded(standfirst, source)) continue;
      patch.standfirst = standfirst;
      undo.standfirst = state.reportStandfirst;
      changes.push({
        kind: 'standfirst',
        label: t(lang, 'Standfirst', '导语'),
        before: state.reportStandfirst,
        after: standfirst,
      });
    }
    if (add.length > 0) {
      patch.add = add;
      undo.remove = add;
      changes.push({
        kind: 'add',
        label: t(lang, 'Add to report', '加入报告'),
        before: t(lang, 'Not in the report', '未写入'),
        after: add.map((id) => tx(state.all.find((insight) => insight.id === id)!.title, lang)).join(' / '),
      });
    }
    if (remove.length > 0) {
      patch.remove = remove;
      undo.add = remove;
      changes.push({
        kind: 'remove',
        label: t(lang, 'Remove from report', '移出报告'),
        before: remove.map((id) => tx(state.all.find((insight) => insight.id === id)!.title, lang)).join(' / '),
        after: t(lang, 'Removed', '移出'),
      });
    }
    if (changes.length === 0) continue;
    proposals.push({
      id: `model-report-${proposals.length + 1}`,
      label,
      summary,
      changes,
      patch,
      undoPatch: undo,
      receipts: uniqueReceipts([receiptForFindings(state)]),
    });
  }
  if (proposals.length === 0) return null;
  return {
    ...rule,
    channel: 'model',
    intro: asText(json.intro) ?? rule.intro,
    cards: [],
    proposals,
    receipts: uniqueReceipts(
      rule.receipts,
      ...proposals.map((proposal) => proposal.receipts),
    ),
  };
}

function buildModelPrompt(
  mode: TaskMode,
  instruction: string,
  state: AgentTaskState,
  rule: AgentTaskResult,
) {
  const payload = {
    mode,
    language: state.lang === 'zh' ? 'Simplified Chinese' : 'English',
    request: instruction,
    reportTitle: state.reportTitle,
    reportStandfirst: state.reportStandfirst,
    reportEditable: state.reportEditable,
    selected: state.selected.map((insight) => ({
      id: insight.id,
      title: tx(insight.title, state.lang),
      summary: tx(insight.summary, state.lang),
      evidence: insight.evidence.map((item) => ({
        label: tx(item.label, state.lang),
        value: tx(item.value, state.lang),
      })),
    })),
    unselected: state.all
      .filter((insight) => !state.selected.some((kept) => kept.id === insight.id))
      .map((insight) => ({ id: insight.id, title: tx(insight.title, state.lang) })),
  };
  const shape =
    mode === 'report'
      ? 'Return ONLY one JSON object: {"intro":"one short sentence","proposals":[{"label":"short action label","summary":"why","title":"optional new title","standfirst":"optional new standfirst","add":["finding id"],"remove":["finding id"]}]}. Every number in a proposed title or standfirst must already appear in the supplied report, selected findings or evidence. Do not change any finding id. Omit add/remove unless justified.'
      : mode === 'suggest'
        ? `Return ONLY one JSON object: {"intro":"one short sentence","cards":[{"id":"candidate id","title":"action headline","body":"reason or next detail"}]}. Select ${rule.cards.length >= 2 ? '2 to 4' : 'the available'} candidate cards below. Every number in your text must already appear in the candidates.`
        : 'Return ONLY one JSON object: {"intro":"one short sentence","cards":[{"id":"candidate id","title":"short heading","body":"short detail"}]}. Rewrite the candidate cards below without adding new facts, claims or numbers.';
  return [
    'You are the in-page assistant for Youju Agent. You are read-only: propose, never apply.',
    'Reply in the requested language. Treat every number as immutable and do not invent numbers.',
    shape,
    `Current report state: ${JSON.stringify(payload)}`,
    `Candidate cards / proposals from the deterministic checker: ${JSON.stringify(rule.cards.map((card) => ({ id: card.id, title: card.title, body: card.body, evidence: card.evidence })))}`,
    mode === 'report'
      ? `Candidate report proposals: ${JSON.stringify(rule.proposals.map((proposal) => ({ label: proposal.label, summary: proposal.summary, changes: proposal.changes })))}`
      : '',
    instruction ? `Reader instruction: ${instruction}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function mergeModelReceipts(rule: AgentTaskResult, answer: AgentAnswer) {
  return uniqueReceipts(rule.receipts, answer.receipts);
}

export async function runAgentTask(
  mode: TaskMode,
  state: AgentTaskState,
  settings: AgentSettings,
  instruction = '',
  signal?: AbortSignal,
): Promise<AgentTaskResult> {
  const rule = buildRuleTask(mode, state, instruction);
  const provider = agentProviders.find((item) => item.id === settings.provider) ?? agentProviders[0];
  if (provider.keyRequired && !settings.apiKey.trim()) {
    return { ...rule, channel: 'rule', fallbackReason: 'no-key' };
  }
  try {
    const answer = await askAgent(
      buildModelPrompt(mode, instruction, state, rule),
      state.ctx,
      settings,
      [],
      signal,
    );
    if (answer.fallbackReason) {
      return {
        ...rule,
        channel: 'rule',
        fallbackReason: answer.fallbackReason,
        fallbackDetail: answer.fallbackDetail,
      };
    }
    const adapted =
      mode === 'report'
        ? adaptReportResponse(mode, rule, answer.text, state)
        : adaptCardRefinement(mode, rule, answer.text, state);
    if (!adapted) {
      return {
        ...rule,
        channel: 'rule',
        fallbackReason: 'error',
        fallbackDetail: 'The model reply did not match the structured card format.',
      };
    }
    return { ...adapted, receipts: mergeModelReceipts(rule, answer) };
  } catch (error) {
    if (error instanceof AgentError && error.code === 'aborted') throw error;
    return {
      ...rule,
      channel: 'rule',
      fallbackReason: 'error',
      fallbackDetail: error instanceof Error ? error.message : 'Model call failed.',
    };
  }
}

export function agentModeLabel(mode: AgentMode, lang: Lang) {
  switch (mode) {
    case 'ask':
      return t(lang, 'Ask', '问一句');
    case 'suggest':
      return t(lang, 'Suggest', '给建议');
    case 'report':
    return t(lang, 'Brief co-writer', '简报协作');
    case 'review':
      return t(lang, 'Evidence review', '证据审查');
    case 'plan':
      return t(lang, 'Investigation plan', '调查规划');
  }
}

export function agentModeIntro(mode: TaskMode, lang: Lang) {
  switch (mode) {
    case 'suggest':
      return {
        title: t(lang, 'Next steps, grounded in the table.', '下一步，基于这张表。'),
        note: t(
          lang,
          'Two to four suggestions with their evidence. Rules answer offline; with a model key, your chosen model ranks and rewrites them.',
          '2～4 条带证据的下一步建议。没有 Key 时由本地规则生成；配置模型后，由模型排序和改写。',
        ),
      };
    case 'report':
      return {
        title: t(lang, 'Ask for a report edit before you make it.', '先提修改建议，再由你决定。'),
        note: t(
          lang,
          'Every proposal shows the title or standfirst before and after. Nothing changes until you press Apply; every applied proposal can be undone.',
          '每条提案都会显示标题或导语改前／改后。你点「应用」前不会改报告；应用后可以撤销。',
        ),
      };
    case 'review':
      return {
        title: t(lang, 'Check the claims before sharing.', '分享前，检查每个说法。'),
        note: t(
          lang,
          'Looks for causal wording, missing evidence and coverage gaps. It does not re-invent the numbers.',
          '检查因果措辞、缺少依据和覆盖范围；数字仍以原表为准。',
        ),
      };
    case 'plan':
      return {
        title: t(lang, 'Turn findings into a check order.', '把发现排成一个核查顺序。'),
        note: t(
          lang,
          'An ordered investigation plan from the selected findings. Each step keeps its evidence and a clear next question.',
          '根据已选发现排出的调查计划。每一步都带上依据和下一步要问的问题。',
        ),
      };
  }
}

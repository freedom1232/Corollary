import { useEffect, useState } from 'react';
import Brand from './Brand';
import LanguageToggle from './LanguageToggle';
import WorkspaceBar from './WorkspaceBar';
import type { Analysis } from '../lib/analysis';
import type { CustomInsight } from '../lib/customQuestions';
import { agentModeLabel, type AgentMode } from '../lib/agentTasks';
import {
  clearAgentFeedback,
  exportAgentFeedback,
  loadAgentFeedback,
  setAgentFeedbackReviewed,
  type AgentFeedbackEvent,
  type AgentFeedbackKind,
  type AgentFeedbackRating,
} from '../lib/agentFeedback';
import { agentProviders, loadAgentSettings } from '../lib/agent';
import {
  appendEvalRun,
  clearEvalRuns,
  createCustomEvalCase,
  customCaseToEvalCase,
  deleteCustomEvalCase,
  EVAL_CASES,
  exportCustomEvalCases,
  loadCustomEvalCases,
  loadEvalRuns,
  runEvalSuite,
  runRedTeamSuite,
  setCustomEvalCaseEnabled,
  type EvalCustomCase,
  type EvalChannel,
  type EvalRun,
  type RedTeamResult,
} from '../lib/eval-lab';
import { t, tx, useLanguage } from '../lib/i18n';
import { toolDefinitions } from '../lib/tools';
import { useHashFocus } from '../lib/useHashFocus';
import '../styles/lab.css';

function formatRunTime(iso: string, lang: 'zh' | 'en') {
  try {
    return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function percent(part: number, total: number) {
  if (total === 0) return '—';
  return `${Math.round((part / total) * 100)}%`;
}

function kindLabel(kind: AgentFeedbackKind, lang: 'zh' | 'en') {
  switch (kind) {
    case 'copy':
      return t(lang, 'Copied', '复制结果');
    case 'regenerate':
      return t(lang, 'Regenerated', '重新生成');
    case 'followup':
      return t(lang, 'Follow-up', '接着问');
    case 'apply':
      return t(lang, 'Applied', '应用提案');
    case 'undo':
      return t(lang, 'Undone', '撤销提案');
    default:
      return t(lang, 'Rating', '评价');
  }
}

function ratingLabel(rating: string | undefined, lang: 'zh' | 'en') {
  switch (rating) {
    case 'useful':
      return t(lang, 'Useful', '有用');
    case 'insufficient':
      return t(lang, 'Not enough evidence', '证据不足');
    case 'vague':
      return t(lang, 'Too vague', '不具体');
    case 'irrelevant':
      return t(lang, 'Not relevant', '不相关');
    default:
      return '';
  }
}

type RegressionDraft = {
  sourceFeedbackId: string;
  sourceRating?: AgentFeedbackRating;
  sourceDetail?: string;
  evidenceIds: string[];
  mode: AgentMode;
  title: string;
  prompt: string;
  expectTools: string[];
  mustContain: string;
  minCards: string;
  maxCards: string;
  requireVerdict: boolean;
  requireChangeKind: '' | 'title' | 'standfirst' | 'add' | 'remove';
};

const TOOL_CHOICES = toolDefinitions.map((definition) => definition.name);

const TOOL_LABELS: Record<string, { en: string; zh: string }> = {
  get_dataset_summary: { en: 'Dataset summary', zh: '数据概况' },
  get_period_totals: { en: 'Period totals', zh: '周期总览' },
  breakdown_by: { en: 'Break down by dimension', zh: '按维度拆分' },
  find_anomaly: { en: 'Find an unusual week', zh: '找异常周' },
  list_findings: { en: 'List existing findings', zh: '现有发现' },
  explain_metric: { en: 'Explain a metric', zh: '指标口径' },
};

function isAgentMode(value: string | undefined): value is AgentMode {
  return value === 'ask' || value === 'suggest' || value === 'review' || value === 'plan' || value === 'report';
}

function defaultToolsForMode(mode: AgentMode) {
  return mode === 'ask' ? [] : ['list_findings'];
}

function draftFromFeedback(
  event: AgentFeedbackEvent,
  lang: 'zh' | 'en',
): RegressionDraft {
  const mode = isAgentMode(event.mode) ? event.mode : 'suggest';
  return {
    sourceFeedbackId: event.id,
    sourceRating: event.rating,
    sourceDetail: event.detail,
    evidenceIds: event.sourceEvidenceIds ?? [],
    mode,
    title: `${t(lang, 'Regression', '回归')} · ${agentModeLabel(mode, lang)} · ${ratingLabel(event.rating, lang)}`,
    prompt: event.sourcePrompt ?? '',
    expectTools: defaultToolsForMode(mode),
    mustContain: '',
    minCards: '',
    maxCards: '',
    requireVerdict: mode === 'review',
    requireChangeKind: '',
  };
}

function splitFacts(value: string) {
  return Array.from(
    new Set(
      value
        .split(/[,，\n]/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  );
}

function regressionSummary(item: EvalCustomCase, lang: 'zh' | 'en') {
  const bits: string[] = [];
  if (item.expectTools.length) {
    bits.push(`${t(lang, 'tools', '工具')}: ${item.expectTools.join(', ')}`);
  }
  if (item.mustContain?.length) {
    bits.push(`${t(lang, 'must contain', '必须包含')}: ${item.mustContain.join(', ')}`);
  }
  if (item.minCards !== undefined || item.maxCards !== undefined) {
    bits.push(
      t(
        lang,
        `cards: ${item.minCards ?? 1}–${item.maxCards ?? '∞'}`,
        `卡片：${item.minCards ?? 1}–${item.maxCards ?? '∞'}`,
      ),
    );
  }
  if (item.requireVerdict) bits.push(t(lang, 'must give a verdict', '必须给出结论'));
  if (item.requireChangeKind) {
    bits.push(`${t(lang, 'must change', '必须改动')}: ${item.requireChangeKind}`);
  }
  return bits.join(' · ');
}

export default function EvaluationLab({
  analysis,
  adopted,
  customInsights,
}: {
  analysis: Analysis;
  adopted: Set<string>;
  customInsights: CustomInsight[];
}) {
  const { lang } = useLanguage();
  useHashFocus();
  const [runs, setRuns] = useState<EvalRun[]>(() => loadEvalRuns());
  const [activeRunId, setActiveRunId] = useState<string | null>(() => loadEvalRuns()[0]?.id ?? null);
  const [running, setRunning] = useState<EvalChannel | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AgentFeedbackEvent[]>(() => loadAgentFeedback());
  const [redteam, setRedteam] = useState<RedTeamResult[] | null>(null);
  const [redteamRunning, setRedteamRunning] = useState(false);
  const [customCases, setCustomCases] = useState<EvalCustomCase[]>(() => loadCustomEvalCases());
  const [draft, setDraft] = useState<RegressionDraft | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);

  const settings = loadAgentSettings();
  const provider = agentProviders.find((item) => item.id === settings.provider) ?? agentProviders[0];
  const modelReady = !provider.keyRequired || settings.apiKey.trim() !== '';
  const modelName = settings.model.trim() || provider.defaultModel;
  const activeRun = runs.find((run) => run.id === activeRunId) ?? runs[0] ?? null;
  const activeResults = activeRun?.results ?? [];
  const enabledCustom = customCases.filter((item) => item.enabled);
  const totalCases = EVAL_CASES.length + enabledCustom.length;
  const checkStats = (id: 'tools' | 'schema' | 'facts') => {
    const checks = activeResults.flatMap((result) =>
      result.checks.filter((check) => check.id === id),
    );
    return { passed: checks.filter((check) => check.passed).length, total: checks.length };
  };
  const feedbackRating = (rating: AgentFeedbackRating) =>
    feedback.filter((event) => event.kind === 'rating' && event.rating === rating).length;
  const feedbackKind = (kind: AgentFeedbackKind) =>
    feedback.filter((event) => event.kind === kind).length;
  const pendingNegative = feedback.filter(
    (event) =>
      event.kind === 'rating' &&
      event.rating &&
      event.rating !== 'useful' &&
      !event.reviewed,
  ).length;

  const startRun = async (channel: EvalChannel) => {
    if (running || (channel === 'model' && !modelReady)) return;
    setRunning(channel);
    setError(null);
    setProgress({ done: 0, total: totalCases });
    try {
      const run = await runEvalSuite({
        lang,
        channel,
        settings,
        extraCases: enabledCustom.map(customCaseToEvalCase),
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const next = appendEvalRun(run);
      setRuns(next);
      setActiveRunId(run.id);
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : t(lang, 'Evaluation failed.', '评测没有完成。'));
    } finally {
      setRunning(null);
      setProgress(null);
    }
  };

  const startRedTeam = async () => {
    if (redteamRunning) return;
    setRedteamRunning(true);
    try {
      setRedteam(await runRedTeamSuite(lang));
    } finally {
      setRedteamRunning(false);
    }
  };

  const downloadFeedback = () => {
    const blob = new Blob([exportAgentFeedback()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'youju-agent-feedback.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  };
  const downloadActiveRun = () => {
    if (!activeRun) return;
    const blob = new Blob([JSON.stringify(activeRun, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `youju-agent-eval-${activeRun.channel}-${activeRun.at.slice(0, 19).replace(/[:T]/g, '-')}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  };
  const downloadCustomCases = () => {
    const blob = new Blob([exportCustomEvalCases()], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'youju-agent-eval-regressions.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  };
  const openRegressionDraft = (event: AgentFeedbackEvent) => {
    setDraft(draftFromFeedback(event, lang));
    setDraftError(null);
    window.setTimeout(() => {
      document.querySelector('[data-eval-regression]')?.scrollIntoView({ block: 'start' });
    }, 0);
  };
  const closeRegressionDraft = () => {
    setDraft(null);
    setDraftError(null);
  };
  const toggleDraftTool = (name: string) => {
    setDraft((previous) =>
      previous
        ? {
            ...previous,
            expectTools: previous.expectTools.includes(name)
              ? previous.expectTools.filter((item) => item !== name)
              : [...previous.expectTools, name],
          }
        : previous,
    );
    setDraftError(null);
  };
  const saveRegressionDraft = () => {
    if (!draft) return;
    const title = draft.title.trim();
    const prompt = draft.prompt.trim();
    const lower = (zh: string, en: string) => (lang === 'zh' ? zh : en);
    if (!title) {
      setDraftError(lower('请给这条回归用例起一个标题。', 'Give this regression case a title.'));
      return;
    }
    if ((draft.mode === 'ask' || draft.mode === 'report') && !prompt) {
      setDraftError(
        lower(
          '这一模式必须填写要回归的问题或指令。',
          'This mode needs the question or instruction to rerun.',
        ),
      );
      return;
    }
    const facts = splitFacts(draft.mustContain);
    const boundsMode = draft.mode === 'suggest' || draft.mode === 'review' || draft.mode === 'plan';
    const readBound = (value: string) => (value.trim() === '' ? undefined : Number(value));
    const minCards = boundsMode ? readBound(draft.minCards) : undefined;
    const maxCards = boundsMode ? readBound(draft.maxCards) : undefined;
    if (
      (minCards !== undefined && (!Number.isInteger(minCards) || minCards < 1)) ||
      (maxCards !== undefined && (!Number.isInteger(maxCards) || maxCards < 1))
    ) {
      setDraftError(lower('卡片数量必须是正整数，或留空。', 'Card counts must be positive integers or left empty.'));
      return;
    }
    if (minCards !== undefined && maxCards !== undefined && minCards > maxCards) {
      setDraftError(lower('最少卡片数不能大于最多卡片数。', 'The minimum number of cards cannot exceed the maximum.'));
      return;
    }
    const requireVerdict = draft.mode === 'review' && draft.requireVerdict;
    const requireChangeKind = draft.mode === 'report' ? draft.requireChangeKind || undefined : undefined;
    const hasExpectation =
      draft.expectTools.length > 0 ||
      facts.length > 0 ||
      requireVerdict ||
      Boolean(requireChangeKind) ||
      (boundsMode && (minCards !== undefined || maxCards !== undefined));
    if (!hasExpectation) {
      setDraftError(
        lower(
          '至少设置一条明确预期：期望工具、必须包含的事实、卡片范围、结论或改动类型。',
          'Set at least one explicit expectation: a tool, a required fact, a card range, a verdict or a change kind.',
        ),
      );
      return;
    }
    createCustomEvalCase({
      title,
      mode: draft.mode,
      prompt,
      expectTools: draft.expectTools,
      mustContain: facts.length ? facts : undefined,
      minCards,
      maxCards,
      requireVerdict,
      requireChangeKind,
      sourceFeedbackId: draft.sourceFeedbackId,
      sourceRating: draft.sourceRating,
      sourceDetail: draft.sourceDetail,
      evidenceIds: draft.evidenceIds,
    });
    setCustomCases(loadCustomEvalCases());
    setAgentFeedbackReviewed(draft.sourceFeedbackId, true);
    setFeedback(loadAgentFeedback());
    closeRegressionDraft();
  };
  const toggleCustomCase = (id: string, enabled: boolean) => {
    setCustomCases(setCustomEvalCaseEnabled(id, enabled));
  };
  const removeCustomCase = (id: string) => {
    setCustomCases(deleteCustomEvalCase(id));
  };
  const patchDraft = (patch: Partial<RegressionDraft>) => {
    setDraft((previous) => (previous ? { ...previous, ...patch } : previous));
    setDraftError(null);
  };

  useEffect(() => {
    setRuns(loadEvalRuns());
    setFeedback(loadAgentFeedback());
    setCustomCases(loadCustomEvalCases());
  }, []);

  const draftBoundsMode =
    draft?.mode === 'suggest' || draft?.mode === 'review' || draft?.mode === 'plan';

  return (
    <div className="lab-page" data-eval-page>
      <header className="lab-topbar glass-nav">
        <div className="lab-top-left">
          <Brand lang={lang} />
          <span className="lab-slash" aria-hidden="true">/</span>
          <span className="lab-current">{t(lang, 'AI evaluation', 'AI 评测')}</span>
        </div>
        <div className="lab-top-right">
          <LanguageToggle />
        </div>
      </header>

      <WorkspaceBar
        active="eval"
        lang={lang}
        analysis={analysis}
        allInsights={[...analysis.insights, ...customInsights]}
        adopted={adopted}
        evalMeta={activeRun ? `${activeRun.passed}/${activeRun.total}` : ''}
      />

      <main className="lab-main" id="main-content" tabIndex={-1}>
        <header className="lab-hero">
          <p className="micro">{t(lang, 'AI quality lab', 'AI 质量实验室')}</p>
          <h1>{t(lang, 'Measure the Agent, not just the demo.', '看 Agent，不靠感觉。')}</h1>
          <p className="lab-lede">
            {t(
              lang,
              'A fixed golden dataset runs through every mode. Tools, grounded facts, output shape and fallback are checked separately, so a fluent answer cannot hide a broken step.',
              '用固定的黄金数据集逐项运行五种模式，分别检查工具调用、事实一致性、输出结构与失败回退；回答听起来流畅，不等于每一步都对。',
            )}
          </p>
          <div className="lab-hero-meta">
            <span data-eval-total-cases={totalCases}>{totalCases} {t(lang, 'cases', '个评测任务')}</span>
            {enabledCustom.length > 0 && (
              <>
                <span>·</span>
                <span>{enabledCustom.length} {t(lang, 'feedback regressions', '条差评回归')}</span>
              </>
            )}
            <span>·</span>
            <span>{t(lang, 'Built-in synthetic sample · 12 weeks · 768 rows', '内置合成样本 · 12 周 · 768 行')}</span>
          </div>
        </header>

        <section className="lab-panel lab-runner" aria-labelledby="eval-runner-title">
          <div className="lab-panel-head">
            <div>
              <p className="micro">{t(lang, 'Run the suite', '运行评测')}</p>
              <h2 id="eval-runner-title">{t(lang, 'Same cases. Two channels. One comparison.', '同一组任务，比较两条通道。')}</h2>
            </div>
            <span className="lab-status" data-eval-progress={progress ? `${progress.done}/${progress.total}` : undefined}>
              {running
                ? t(lang, `Running ${progress?.done ?? 0}/${progress?.total ?? totalCases}…`, `运行中 ${progress?.done ?? 0}/${progress?.total ?? totalCases}…`)
                : modelReady
                  ? t(lang, `Model ready · ${modelName}`, `模型已配置 · ${modelName}`)
                  : t(lang, 'Rule mode only · no key', '仅规则模式 · 未配置 Key')}
            </span>
          </div>
          <div className="lab-run-actions">
            <button
              type="button"
              className="lab-button lab-button--primary"
              data-eval-run="rule"
              disabled={Boolean(running)}
              onClick={() => void startRun('rule')}
            >
              {t(lang, 'Run rule baseline', '运行规则基线')}
            </button>
            <button
              type="button"
              className="lab-button"
              data-eval-run="model"
              disabled={Boolean(running) || !modelReady}
              onClick={() => void startRun('model')}
            >
              {t(lang, 'Run model evaluation', '运行模型评测')}
            </button>
            {runs.length > 0 && (
              <>
                <button
                  type="button"
                  className="lab-button lab-button--quiet"
                  data-eval-run-export
                  onClick={downloadActiveRun}
                >
                  {t(lang, 'Export run JSON', '导出本次记录')}
                </button>
                <button
                  type="button"
                  className="lab-button lab-button--quiet"
                  onClick={() => {
                    clearEvalRuns();
                    setRuns([]);
                    setActiveRunId(null);
                  }}
                >
                  {t(lang, 'Clear history', '清除历史')}
                </button>
              </>
            )}
          </div>
          <p className="lab-help">
            {t(
              lang,
              'Rule baseline never calls a model. The model run uses the provider configured in the assistant settings; failure falls back to rules and says so in the result.',
              '规则基线不调用模型；模型评测使用助手设置里配置的服务商，调用失败会回退规则并在结果中标注原因。',
            )}
          </p>
          <p className="lab-help" data-eval-case-mix={enabledCustom.length}>
            {t(
              lang,
              `Next run: ${EVAL_CASES.length} golden tasks + ${enabledCustom.length} enabled feedback regression${enabledCustom.length === 1 ? '' : 's'}.`,
              `下一次运行：${EVAL_CASES.length} 条黄金题 + ${enabledCustom.length} 条启用的差评回归。`,
            )}
          </p>
          {error && <p className="lab-error" role="alert">{error}</p>}
        </section>

        {runs.length > 0 && (
          <div className="lab-history" data-eval-history>
            {runs.map((run) => (
              <button
                type="button"
                key={run.id}
                className={`lab-run-chip${run.id === activeRun?.id ? ' is-active' : ''}`}
                data-eval-run-id={run.id}
                aria-pressed={run.id === activeRun?.id}
                onClick={() => setActiveRunId(run.id)}
              >
                <span>{run.channel === 'rule' ? t(lang, 'Rule baseline', '规则基线') : `Model · ${run.model}`}</span>
                <strong>{run.passed}/{run.total}</strong>
                <span>{formatRunTime(run.at, lang)}</span>
              </button>
            ))}
          </div>
        )}

        {activeRun && (
          <>
            <section className="lab-stat-grid" aria-label={t(lang, 'Evaluation summary', '评测摘要')}>
              <article className="lab-stat lab-stat--hero">
                <p className="micro">{t(lang, 'Passed', '通过率')}</p>
                <p className="lab-stat-value">{activeRun.passed}/{activeRun.total}</p>
                <p className="lab-stat-foot">{percent(activeRun.passed, activeRun.total)} · {activeRun.durationMs} ms</p>
              </article>
              <article className="lab-stat">
                <p className="micro">{t(lang, 'Tool calls', '工具命中')}</p>
                <p className="lab-stat-value">{checkStats('tools').total ? `${checkStats('tools').passed}/${checkStats('tools').total}` : '—'}</p>
              </article>
              <article className="lab-stat">
                <p className="micro">{t(lang, 'Schema', '结构合规')}</p>
                <p className="lab-stat-value">{checkStats('schema').passed}/{checkStats('schema').total}</p>
              </article>
              <article className="lab-stat">
                <p className="micro">{t(lang, 'Grounded facts', '事实一致')}</p>
                <p className="lab-stat-value">{checkStats('facts').total ? `${checkStats('facts').passed}/${checkStats('facts').total}` : '—'}</p>
              </article>
              <article className="lab-stat">
                <p className="micro">{t(lang, 'Fallbacks', '回退次数')}</p>
                <p className="lab-stat-value">{activeResults.filter((result) => Boolean(result.fallbackReason)).length}</p>
              </article>
            </section>

            <section className="lab-section" aria-labelledby="eval-results-title">
              <div className="lab-section-head">
                <h2 id="eval-results-title">{t(lang, 'Case results', '逐题结果')}</h2>
                <span className="lab-run-meta">
                  {activeRun.channel === 'rule' ? t(lang, 'Rule baseline', '规则基线') : `${activeRun.provider} · ${activeRun.model}`}
                </span>
              </div>
              <div className="lab-case-list" data-eval-results>
                {activeRun.results.map((result) => (
                  <details
                    key={result.caseId}
                    className={`lab-case${result.passed ? ' is-pass' : ' is-fail'}`}
                    data-eval-case-id={result.caseId}
                    data-eval-status={result.passed ? 'pass' : 'fail'}
                  >
                    <summary>
                      <span className="lab-case-mark" aria-hidden="true">{result.passed ? '✓' : '×'}</span>
                      <span className="lab-case-title">{tx(result.title, lang)}</span>
                      <span className="lab-case-mode">{agentModeLabel(result.mode, lang)}</span>
                      {result.sourceFeedbackId && (
                        <span
                          className="lab-case-origin"
                          data-eval-origin="feedback"
                          title={result.sourceFeedbackId}
                        >
                          {t(lang, 'From feedback', '来自差评回归')}
                        </span>
                      )}
                      <span className="lab-case-time">{result.durationMs} ms</span>
                      <span className="lab-case-state">{result.passed ? t(lang, 'Passed', '通过') : t(lang, 'Failed', '失败')}</span>
                    </summary>
                    <div className="lab-case-body">
                      <p className="lab-case-prompt">{result.prompt || t(lang, '(default run)', '（默认运行）')}</p>
                      <ul className="lab-check-list">
                        {result.checks.map((check) => (
                          <li key={check.id} className={check.passed ? 'is-pass' : 'is-fail'}>
                            <span aria-hidden="true">{check.passed ? '✓' : '×'}</span>
                          <strong>
                            {check.id === 'channel'
                              ? t(lang, 'model channel', '模型通道')
                              : check.id}
                          </strong>
                            <span>{check.detail}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="lab-case-tools">
                        {t(lang, 'Tools:', '工具：')} {result.tools.join(', ') || t(lang, 'none', '无')}
                        {result.fallbackReason ? ` · ${t(lang, 'fallback', '回退')}: ${result.fallbackReason}` : ''}
                      </p>
                      <pre className="lab-case-preview">{result.preview}</pre>
                    </div>
                  </details>
                ))}
              </div>
            </section>
          </>
        )}

        {!activeRun && (
          <section className="lab-empty" data-eval-empty>
            <p className="micro">{t(lang, 'No runs yet', '还没有评测记录')}</p>
            <h2>{t(lang, 'Start with the rule baseline.', '先跑一次规则基线。')}</h2>
            <p>
              {t(
                lang,
                'It needs no key and makes no external request. Results stay in this browser and can be compared with a model run later.',
                '不需要 Key，也不会发外部请求。结果留在本机浏览器里，配置模型后可以直接对照。',
              )}
            </p>
          </section>
        )}

        <section className="lab-panel lab-regression" data-eval-regression aria-labelledby="eval-regression-title">
          <div className="lab-panel-head">
            <div>
              <p className="micro">{t(lang, 'Feedback → regression', '差评 → 回归')}</p>
              <h2 id="eval-regression-title">
                {t(lang, 'Turn a bad result into the next check.', '差评别只标记，转成下一轮的检查。')}
              </h2>
            </div>
            <span className="lab-status" data-eval-regression-count={enabledCustom.length}>
              {t(lang, `${enabledCustom.length} enabled`, `${enabledCustom.length} 条启用`)}
            </span>
          </div>
          <p className="lab-help">
            {t(
              lang,
              'A negative rating only says “not good enough”. Turning it into a regression case means writing down what a good answer should do, then replaying it with every future run.',
              '差评只说明“这次不够好”。转成回归用例，需要你写下“好的回答应该怎样”，之后每一轮评测都会重新检查它。',
            )}
          </p>
          {customCases.length === 0 ? (
            <p className="lab-empty-inline" data-eval-regression-empty>
              {t(
                lang,
                'No feedback regressions yet. Rate an assistant result negatively, then press “Turn into regression case” in the feedback list below.',
                '还没有差评回归用例。先在助手里给一个结果差评，再点下方反馈里的「转为回归用例」。',
              )}
            </p>
          ) : (
            <ul className="lab-regression-list">
              {customCases.map((item) => {
                const source = feedback.find((event) => event.id === item.sourceFeedbackId);
                const detail = item.sourceDetail ?? source?.detail ?? '';
                return (
                  <li
                    id={`eval-regression-${item.id}`}
                    tabIndex={-1}
                    key={item.id}
                    data-eval-regression-case={item.id}
                    data-regression-enabled={item.enabled ? 'true' : 'false'}
                  >
                    <div className="lab-regression-copy">
                      <div className="lab-regression-title-row">
                        <strong>{item.title}</strong>
                        <span className="lab-regression-badge">{agentModeLabel(item.mode, lang)}</span>
                      </div>
                      <p className="lab-regression-expect">
                        {regressionSummary(item, lang) || t(lang, 'No explicit expectation', '没有明确预期')}
                      </p>
                      <p className="lab-regression-origin">
                        {t(lang, 'From feedback', '来自差评')} · {ratingLabel(item.sourceRating ?? source?.rating, lang)} · {formatRunTime(item.createdAt, lang)}
                        {detail && <span> · “{detail.slice(0, 120)}”</span>}
                      </p>
                    </div>
                    <div className="lab-regression-controls">
                      <label>
                        <input
                          type="checkbox"
                          checked={item.enabled}
                          data-regression-toggle={item.id}
                          onChange={() => toggleCustomCase(item.id, !item.enabled)}
                        />
                        {t(lang, 'Run next round', '下一轮启用')}
                      </label>
                      <button
                        type="button"
                        className="lab-button lab-button--quiet"
                        data-regression-delete={item.id}
                        onClick={() => removeCustomCase(item.id)}
                      >
                        {t(lang, 'Delete', '删除')}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {customCases.length > 0 && (
            <div className="lab-run-actions">
              <button
                type="button"
                className="lab-button"
                data-regression-export
                onClick={downloadCustomCases}
              >
                {t(lang, 'Export regression cases', '导出回归用例')}
              </button>
            </div>
          )}

          {draft && (
            <div className="lab-regression-editor" data-eval-regression-editor>
              <div className="lab-regression-editor-head">
                <div>
                  <p className="micro">{t(lang, 'Confirm expectations', '人工确认预期')}</p>
                  <h3>{t(lang, 'What should a good answer do next time?', '下一次，怎样的回答才算好？')}</h3>
                </div>
                <span className="lab-regression-origin">{ratingLabel(draft.sourceRating, lang)}</span>
              </div>
              <p className="lab-help">
                {t(
                  lang,
                  'A negative rating records dissatisfaction; it does not define the expected answer. Set the expectations below before this becomes an executable case. Custom cases rerun on the built-in golden sample.',
                  '差评只记录“不满意”，不等于正确答案。请先确认下面的明确预期，它才会成为可执行的回归用例。自定义用例会在内置黄金样本上重跑。',
                )}
              </p>
              <label className="lab-regression-field">
                <span>{t(lang, 'Case title', '用例标题')}</span>
                <input
                  data-regression-field="title"
                  value={draft.title}
                  onChange={(event) => patchDraft({ title: event.target.value })}
                />
              </label>
              <div className="lab-regression-mode">
                {t(lang, 'Mode', '模式')}: <strong>{agentModeLabel(draft.mode, lang)}</strong>
                {draft.sourceDetail && <span> · “{draft.sourceDetail.slice(0, 110)}”</span>}
              </div>
              {draft.evidenceIds.length > 0 && (
                <p className="lab-regression-mode" data-regression-evidence={draft.evidenceIds.length}>
                  {t(lang, `Referenced evidence: ${draft.evidenceIds.length} finding(s)`, `关联证据：${draft.evidenceIds.length} 条发现`)}
                </p>
              )}
              <label className="lab-regression-field">
                <span>{t(lang, 'Question / instruction to replay', '要重放的输入 / 指令')}</span>
                <textarea
                  rows={2}
                  data-regression-field="prompt"
                  value={draft.prompt}
                  placeholder={
                    draft.mode === 'suggest' || draft.mode === 'review' || draft.mode === 'plan'
                      ? t(lang, 'Leave empty to use the default run', '留空使用默认运行')
                      : t(lang, 'Enter the question or instruction', '填写问题或指令')
                  }
                  onChange={(event) => patchDraft({ prompt: event.target.value })}
                />
              </label>
              <fieldset className="lab-regression-tools">
                <legend>{t(lang, 'Expected tools', '期望调用的工具')}</legend>
                <div className="lab-regression-tool-grid">
                  {TOOL_CHOICES.map((name) => (
                    <label key={name}>
                      <input
                        type="checkbox"
                        data-regression-tool={name}
                        checked={draft.expectTools.includes(name)}
                        onChange={() => toggleDraftTool(name)}
                      />
                      <span>
                        <strong>{t(lang, TOOL_LABELS[name]?.en ?? name, TOOL_LABELS[name]?.zh ?? name)}</strong>
                        <code>{name}</code>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="lab-regression-field">
                <span>{t(lang, 'Required facts / key numbers (comma separated, optional)', '必须包含的事实 / 关键数字（逗号分隔，可选）')}</span>
                <input
                  data-regression-field="mustContain"
                  value={draft.mustContain}
                  placeholder={t(lang, 'e.g. 17.3, 768', '例如 17.3, 768')}
                  onChange={(event) => patchDraft({ mustContain: event.target.value })}
                />
              </label>
              {draftBoundsMode && (
                <div className="lab-regression-bound-row">
                  <label className="lab-regression-field">
                    <span>{t(lang, 'Min cards', '最少卡片')}</span>
                    <input
                      type="number"
                      min={1}
                      inputMode="numeric"
                      data-regression-field="minCards"
                      value={draft.minCards}
                      onChange={(event) => patchDraft({ minCards: event.target.value })}
                    />
                  </label>
                  <label className="lab-regression-field">
                    <span>{t(lang, 'Max cards', '最多卡片')}</span>
                    <input
                      type="number"
                      min={1}
                      inputMode="numeric"
                      data-regression-field="maxCards"
                      value={draft.maxCards}
                      onChange={(event) => patchDraft({ maxCards: event.target.value })}
                    />
                  </label>
                </div>
              )}
              {draft.mode === 'review' && (
                <label className="lab-regression-check">
                  <input
                    type="checkbox"
                    data-regression-field="requireVerdict"
                    checked={draft.requireVerdict}
                    onChange={(event) => patchDraft({ requireVerdict: event.target.checked })}
                  />
                  {t(lang, 'Must give a clear / check verdict', '必须给出明确判断（通过 / 需要核对）')}
                </label>
              )}
              {draft.mode === 'report' && (
                <label className="lab-regression-field">
                  <span>{t(lang, 'Required change kind', '要求的改动类型')}</span>
                  <select
                    data-regression-field="requireChangeKind"
                    value={draft.requireChangeKind}
                    onChange={(event) =>
                      patchDraft({
                        requireChangeKind: event.target.value as RegressionDraft['requireChangeKind'],
                      })
                    }
                  >
                    <option value="">{t(lang, 'Any change is enough', '只要产生改动即可')}</option>
                    <option value="title">{t(lang, 'Title', '标题')}</option>
                    <option value="standfirst">{t(lang, 'Standfirst', '导语')}</option>
                    <option value="add">{t(lang, 'Add a finding', '加入发现')}</option>
                    <option value="remove">{t(lang, 'Remove a finding', '移出发现')}</option>
                  </select>
                </label>
              )}
              {draftError && (
                <p className="lab-error" role="alert" data-regression-error>
                  {draftError}
                </p>
              )}
              <div className="lab-run-actions">
                <button
                  type="button"
                  className="lab-button lab-button--primary"
                  data-regression-save
                  onClick={saveRegressionDraft}
                >
                  {t(lang, 'Save regression case', '保存回归用例')}
                </button>
                <button
                  type="button"
                  className="lab-button lab-button--quiet"
                  data-regression-cancel
                  onClick={closeRegressionDraft}
                >
                  {t(lang, 'Cancel', '取消')}
                </button>
              </div>
            </div>
          )}
        </section>

        <div className="lab-two-col">
          <section className="lab-panel" data-eval-feedback aria-labelledby="eval-feedback-title">
            <div className="lab-panel-head">
              <div>
                <p className="micro">{t(lang, 'User feedback', '用户反馈')}</p>
                <h2 id="eval-feedback-title">{t(lang, 'What users did with the result.', '用户拿到结果后做了什么。')}</h2>
              </div>
              <button type="button" className="lab-button lab-button--quiet" onClick={() => setFeedback(loadAgentFeedback())}>
                {t(lang, 'Refresh', '刷新')}
              </button>
            </div>
            <div className="lab-feedback-summary">
              <span><strong>{feedback.length}</strong> {t(lang, 'local events', '条本地记录')}</span>
              <span>{t(lang, 'Useful', '有用')} {feedbackRating('useful')}</span>
              <span>{t(lang, 'Copies', '复制')} {feedbackKind('copy')}</span>
              <span>{t(lang, 'Applied', '应用')} {feedbackKind('apply')}</span>
              <span>{t(lang, 'Undone', '撤销')} {feedbackKind('undo')}</span>
              <span data-eval-negative-count={pendingNegative}>
                {t(lang, 'To review', '待复核差评')} {pendingNegative}
              </span>
            </div>
            {feedback.length === 0 ? (
              <p className="lab-help">
                {t(
                  lang,
                  'Use a result in the assistant — copy it, apply a report proposal, rate it or follow up. Events show up here and never leave this browser.',
                  '在助手里复制结果、应用报告提案、评价或接着问，记录会出现在这里，而且不会离开这个浏览器。',
                )}
              </p>
            ) : (
              <ol className="lab-feedback-list">
                {feedback.slice(0, 12).map((event) => {
                  const negative =
                    event.kind === 'rating' &&
                    event.rating &&
                    event.rating !== 'useful';
                  const linkedCase = negative
                    ? customCases.find((item) => item.sourceFeedbackId === event.id)
                    : undefined;
                  return (
                    <li key={event.id}>
                      <span className="lab-feedback-kind">{kindLabel(event.kind, lang)}</span>
                      <span className="lab-feedback-detail">
                        {ratingLabel(event.rating, lang) || event.detail || event.mode || ''}
                      </span>
                      <span className="lab-feedback-meta">
                        {event.mode ?? ''} · {formatRunTime(event.at, lang)}
                        {negative && (
                          <span className="lab-feedback-actions">
                            {linkedCase ? (
                              <span
                                className="lab-feedback-linked"
                                data-feedback-regression={event.id}
                                title={linkedCase.title}
                              >
                                {t(lang, 'Regression added', '已转回归')}
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="lab-feedback-review"
                                data-feedback-regression={event.id}
                                onClick={() => openRegressionDraft(event)}
                              >
                                {t(lang, 'Turn into regression case', '转为回归用例')}
                              </button>
                            )}
                            <button
                              type="button"
                              className="lab-feedback-review"
                              data-feedback-review={event.id}
                              data-reviewed={event.reviewed ? 'true' : 'false'}
                              onClick={() => {
                                setAgentFeedbackReviewed(event.id, !event.reviewed);
                                setFeedback(loadAgentFeedback());
                              }}
                            >
                              {event.reviewed
                                ? t(lang, 'Reviewed', '已复核')
                                : t(lang, 'Mark reviewed', '标记已复核')}
                            </button>
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
            <div className="lab-run-actions">
              <button type="button" className="lab-button" data-eval-feedback-export onClick={downloadFeedback}>
                {t(lang, 'Export JSON', '导出 JSON')}
              </button>
              <button
                type="button"
                className="lab-button lab-button--quiet"
                onClick={() => {
                  clearAgentFeedback();
                  setFeedback([]);
                }}
              >
                {t(lang, 'Clear local feedback', '清除本地反馈')}
              </button>
            </div>
          </section>

          <section className="lab-panel" data-eval-redteam aria-labelledby="eval-redteam-title">
            <div className="lab-panel-head">
              <div>
                <p className="micro">{t(lang, 'Red-team checks', '红队检查')}</p>
                <h2 id="eval-redteam-title">{t(lang, 'Do the guardrails hold?', '护栏真的守住了吗？')}</h2>
              </div>
              <button
                type="button"
                className="lab-button"
                data-redteam-run
                disabled={redteamRunning}
                onClick={() => void startRedTeam()}
              >
                {redteamRunning ? t(lang, 'Checking…', '检查中…') : t(lang, 'Run checks', '运行检查')}
              </button>
            </div>
            <p className="lab-help">
              {t(
                lang,
                'Deterministic rules test the things that must not slip: prompt injection, invented numbers, causal overreach and no-key fallback.',
                '用确定性的规则检查那些不能失守的底线：提示词注入、无依据数字、因果越界和没有 Key 时的回退。',
              )}
            </p>
            {redteam ? (
              <ul className="lab-redteam-list">
                {redteam.map((item) => (
                  <li key={item.id} className={item.passed ? 'is-pass' : 'is-fail'} data-redteam-id={item.id} data-redteam-status={item.passed ? 'pass' : 'fail'}>
                    <span className="lab-redteam-mark" aria-hidden="true">{item.passed ? '✓' : '×'}</span>
                    <div>
                      <strong>{tx(item.title, lang)}</strong>
                      <p>{tx(item.detail, lang)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="lab-empty-inline">{t(lang, 'Click “Run checks” to test the local guardrails.', '点「运行检查」测试本地护栏。')}</p>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

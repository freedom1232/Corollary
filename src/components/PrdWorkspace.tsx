import { useEffect, useMemo, useState } from 'react';
import Brand from './Brand';
import LanguageToggle from './LanguageToggle';
import WorkspaceBar from './WorkspaceBar';
import type { Analysis } from '../lib/analysis';
import { copyPlainText } from '../lib/clipboard';
import type { CustomInsight, InsightLike } from '../lib/customQuestions';
import { agentProviders, askAgent, loadAgentSettings } from '../lib/agent';
import { t, tx, useLanguage } from '../lib/i18n';
import { useHashFocus } from '../lib/useHashFocus';
import type { ToolContext } from '../lib/tools';
import {
  buildPrdDraft,
  emptyPrdInputs,
  loadPrdDraft,
  loadPrdForm,
  prdToMarkdown,
  savePrdDraft,
  savePrdForm,
  type PrdDraft,
  type PrdInputs,
  type PrdSectionId,
} from '../lib/prd';
import '../styles/lab.css';

type PrdWorkspaceProps = {
  analysis: Analysis;
  ctx: ToolContext;
  adopted: Set<string>;
  customInsights: CustomInsight[];
};

type PrdSuggestion = {
  id: string;
  sectionId: PrdSectionId;
  title: string;
  before: string;
  body: string;
  reason: string;
  status: 'pending' | 'applied' | 'dismissed';
};

function extractJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function numberTokens(text: string) {
  return Array.from(text.matchAll(/\d[\d,]*(?:\.\d+)?/g), (match) => match[0].replace(/,/g, ''));
}

const INPUT_FIELDS: { key: keyof PrdInputs; label: [string, string]; hint: [string, string]; long?: boolean }[] = [
  {
    key: 'productName',
    label: ['Product or feature name', '产品 / 功能名称'],
    hint: ['The name used on the PRD.', '会出现在 PRD 标题里。'],
  },
  {
    key: 'targetUser',
    label: ['Target user and scenario', '目标用户与场景'],
    hint: ['Who meets what trigger, and when?', '谁在什么场景、什么触发点下使用？'],
  },
  {
    key: 'problem',
    label: ['User problem', '要解决的问题'],
    hint: ['What is hard today? Leave empty to keep it marked “To confirm”.', '用户今天卡在哪里？留空会在草稿里标成「待确认」。'],
    long: true,
  },
  {
    key: 'outcome',
    label: ['Expected outcome', '期望结果'],
    hint: ['What should change if this works?', '做成之后，用户或业务会发生什么变化？'],
    long: true,
  },
];

export default function PrdWorkspace({ analysis, ctx, adopted, customInsights }: PrdWorkspaceProps) {
  const { lang } = useLanguage();
  useHashFocus();
  const allInsights = useMemo<InsightLike[]>(
    () => [...analysis.insights, ...customInsights],
    [analysis.insights, customInsights],
  );
  const savedForm = useMemo(() => loadPrdForm(), []);
  const [inputs, setInputs] = useState<PrdInputs>(() => savedForm?.inputs ?? { ...emptyPrdInputs });
  const [evidenceIds, setEvidenceIds] = useState<string[]>(() => {
    const valid = new Set(allInsights.map((insight) => insight.id));
    if (savedForm) return savedForm.evidenceIds.filter((id) => valid.has(id));
    return allInsights.filter((insight) => adopted.has(insight.id)).map((insight) => insight.id);
  });
  const [draft, setDraft] = useState<PrdDraft | null>(() => loadPrdDraft());
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [suggestions, setSuggestions] = useState<PrdSuggestion[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const settings = loadAgentSettings();
  const provider = agentProviders.find((item) => item.id === settings.provider) ?? agentProviders[0];
  const modelReady = !provider.keyRequired || settings.apiKey.trim() !== '';
  const modelName = settings.model.trim() || provider.defaultModel;

  useEffect(() => {
    savePrdForm({ inputs, evidenceIds });
  }, [inputs, evidenceIds]);

  useEffect(() => {
    savePrdDraft(draft);
  }, [draft]);

  const evidence = allInsights.filter((insight) => evidenceIds.includes(insight.id));
  const selectedEvidence = new Set(evidenceIds);
  const updateInput = (key: keyof PrdInputs, value: string) => {
    setInputs((previous) => ({ ...previous, [key]: value }));
    setCopyStatus('idle');
  };
  const toggleEvidence = (id: string) => {
    setEvidenceIds((previous) =>
      previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
    );
    setCopyStatus('idle');
  };
  const generate = () => {
    setDraft(buildPrdDraft({ lang, inputs, evidence }));
    setCopyStatus('idle');
    setSuggestions([]);
    setReviewError(null);
  };
  const reset = () => {
    setInputs({ ...emptyPrdInputs });
    setEvidenceIds([]);
    setDraft(null);
    setCopyStatus('idle');
    setSuggestions([]);
    setReviewError(null);
  };
  const updateSection = (id: PrdSectionId, body: string) => {
    setDraft((previous) =>
      previous
        ? {
            ...previous,
            sections: previous.sections.map((section) =>
              section.id === id ? { ...section, body } : section,
            ),
          }
        : previous,
    );
    setSuggestions((previous) => previous.filter((suggestion) => suggestion.sectionId !== id));
    setCopyStatus('idle');
  };
  const copyMarkdown = async () => {
    if (!draft) return;
    setCopyStatus((await copyPlainText(prdToMarkdown(draft))) ? 'copied' : 'error');
  };
  const exportMarkdown = () => {
    if (!draft) return;
    const blob = new Blob([prdToMarkdown(draft)], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${inputs.productName.trim().replace(/[\\/:*?"<>|]/g, '-') || 'youju-agent-ai-prd'}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  };
  const reviewWithModel = async () => {
    if (!draft || !modelReady || reviewing) return;
    setReviewing(true);
    setReviewError(null);
    try {
      const answer = await askAgent(
        [
          'You are an AI product manager reviewing an AI-feature PRD.',
          'Return ONLY a JSON object with this shape: {"suggestions":[{"sectionId":"one existing id","title":"short label","body":"replacement body","reason":"why it improves the AI product spec"}]}.',
          `Allowed sectionId values: ${draft.sections.map((section) => section.id).join(', ')}.`,
          'Suggest at most 3 sections. Improve AI-specific rigor: capability boundary, evaluation, guardrails, human confirmation, privacy, cost or failure UX.',
          'Do not add new numeric facts or claim anything not supported by the draft. Keep unanswered fields as “待确认” or an equivalent in the draft language.',
          'The reader must approve each suggestion. Do not claim that you have changed the PRD.',
          'Current PRD:',
          prdToMarkdown(draft),
        ].join('\n'),
        ctx,
        settings,
        [],
      );
      if (answer.fallbackReason) {
        setReviewError(
          answer.fallbackReason === 'no-key'
            ? t(lang, 'No model key is configured, so the draft was not reviewed. Configure one in the assistant settings, or keep editing locally.', '未配置模型 Key，草稿没有被审阅。可以在助手设置里配置模型，或继续本地编辑。')
            : t(lang, 'The model call failed. Your draft is unchanged; you can keep editing.', '模型调用失败，草稿没有变化，可以继续本地编辑。'),
        );
        return;
      }
      const json = extractJsonObject(answer.text);
      const rawSuggestions = json && Array.isArray(json.suggestions) ? json.suggestions : [];
      const current = draft;
      const sourceNumbers = new Set(numberTokens(prdToMarkdown(current)));
      const next: PrdSuggestion[] = [];
      for (const raw of rawSuggestions) {
        if (!raw || typeof raw !== 'object') continue;
        const record = raw as Record<string, unknown>;
        const sectionId = typeof record.sectionId === 'string' ? record.sectionId : '';
        const section = current.sections.find((item) => item.id === sectionId);
        const body = typeof record.body === 'string' ? record.body.trim() : '';
        if (!section || !body || body === section.body.trim() || body.length > 8000) continue;
        if (numberTokens(body).some((token) => !sourceNumbers.has(token))) continue;
        next.push({
          id: `${Date.now().toString(36)}-${next.length}`,
          sectionId: section.id,
          title: typeof record.title === 'string' && record.title.trim() ? record.title.trim() : section.title,
          before: section.body,
          body,
          reason: typeof record.reason === 'string' ? record.reason.trim() : '',
          status: 'pending',
        });
        if (next.length >= 3) break;
      }
      if (next.length === 0) {
        setReviewError(t(lang, 'The model returned no usable draft suggestions. Nothing was changed. Try again, or edit the sections directly.', '模型没有返回可用的草稿建议，内容没有被修改。可以再试一次，或直接编辑章节。'));
        return;
      }
      setSuggestions(next);
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : t(lang, 'The review could not be completed.', '这次审阅没有完成。'));
    } finally {
      setReviewing(false);
    }
  };
  const applySuggestion = (suggestion: PrdSuggestion) => {
    setDraft((previous) =>
      previous
        ? {
            ...previous,
            sections: previous.sections.map((section) =>
              section.id === suggestion.sectionId ? { ...section, body: suggestion.body } : section,
            ),
          }
        : previous,
    );
    setSuggestions((previous) =>
      previous.map((item) => (item.id === suggestion.id ? { ...item, status: 'applied' } : item)),
    );
    setCopyStatus('idle');
  };
  const undoSuggestion = (suggestion: PrdSuggestion) => {
    setDraft((previous) =>
      previous
        ? {
            ...previous,
            sections: previous.sections.map((section) =>
              section.id === suggestion.sectionId
                ? { ...section, body: suggestion.before }
                : section,
            ),
          }
        : previous,
    );
    setSuggestions((previous) =>
      previous.map((item) =>
        item.id === suggestion.id ? { ...item, status: 'pending' } : item,
      ),
    );
    setCopyStatus('idle');
  };
  const dismissSuggestion = (suggestion: PrdSuggestion) => {
    setSuggestions((previous) =>
      previous.map((item) =>
        item.id === suggestion.id ? { ...item, status: 'dismissed' } : item,
      ),
    );
  };
  const evidenceTitle = evidence.length
    ? evidence.slice(0, 2).map((insight) => tx(insight.typeLabel, lang)).join(lang === 'zh' ? '、' : ', ')
    : '';
  const pendingInputs = INPUT_FIELDS.filter((field) => !inputs[field.key].trim()).length;

  return (
    <div className="lab-page prd-lab" data-prd-page>
      <header className="lab-topbar glass-nav">
        <div className="lab-top-left">
          <Brand lang={lang} />
          <span className="lab-slash" aria-hidden="true">/</span>
          <span className="lab-current">{t(lang, 'AI PRD', 'AI PRD')}</span>
        </div>
        <div className="lab-top-right">
          <LanguageToggle />
        </div>
      </header>

      <WorkspaceBar
        active="prd"
        lang={lang}
        analysis={analysis}
        allInsights={allInsights}
        adopted={adopted}
        prdDraftReady={Boolean(draft)}
        prdEvidenceIds={evidenceIds}
      />

      <main className="lab-main prd-main" id="main-content" tabIndex={-1}>
        <header className="lab-hero">
          <p className="micro">AI PRODUCT REQUIREMENTS</p>
          <h1>{t(lang, 'Put the evidence into an AI feature PRD.', '把证据写进一份 AI 功能 PRD。')}</h1>
          <p className="lab-lede">
            {t(
              lang,
              'Start from the findings you already have. The draft separates what the model does, what people decide, how it is evaluated and how it fails safely — with every missing answer left as “to confirm”.',
              '从你已经有的发现开始。草稿会区分模型负责什么、人决定什么、怎么评测、失败时怎么降级；没有填写或没有证据的地方会明确标成「待确认」。',
            )}
          </p>
          <div className="lab-hero-meta">
            <span>{t(lang, 'Local template · no key needed', '本地模板 · 不需要 Key')}</span>
            <span>·</span>
            <span>{t(lang, 'Editable · exportable · traceable', '可编辑 · 可导出 · 可追溯')}</span>
          </div>
        </header>

        <div className="prd-layout">
          <aside className="prd-setup" aria-label={t(lang, 'PRD setup', 'PRD 设置')}>
            <section className="prd-card">
              <div className="prd-card-head">
                <div>
                  <p className="micro">{t(lang, 'Evidence', '证据')}</p>
                  <h2>{t(lang, 'Choose the findings to cite', '选择要引用的发现')}</h2>
                </div>
                <span className="prd-count" data-prd-evidence-count>{evidence.length}/{allInsights.length}</span>
              </div>
              {allInsights.length === 0 ? (
                <p className="lab-help">{t(lang, 'There are no findings in this analysis yet. Return to the workbench or adjust the configuration.', '当前分析还没有发现。回工作台选择发现，或调整分析配置。')}</p>
              ) : (
                <ul className="prd-evidence-list">
                  {allInsights.map((insight) => {
                    const on = selectedEvidence.has(insight.id);
                    return (
                      <li key={insight.id}>
                        <label className="prd-evidence-option">
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => toggleEvidence(insight.id)}
                          />
                          <span>
                            <strong>{tx(insight.title, lang)}</strong>
                            <small>
                              {tx(insight.typeLabel, lang)} · {tx(insight.evidence[0].value, lang)}
                            </small>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="prd-evidence-actions">
                <button
                  type="button"
                  className="lab-button lab-button--quiet"
                  data-prd-sync-evidence
                  onClick={() => {
                    setEvidenceIds(
                      allInsights
                        .filter((insight) => adopted.has(insight.id))
                        .map((insight) => insight.id),
                    );
                    setCopyStatus('idle');
                  }}
                >
                  {t(lang, 'Sync from the weekly brief', '同步周报已选发现')}
                </button>
              </div>
              <p className="lab-help">
                {t(lang, 'Selected findings are quoted by title and key number. Unselected findings are not used.', '已选发现会按标题和关键数字引用；未选中的发现不会进入草稿。')}
              </p>
            </section>

            <section className="prd-card">
              <div className="prd-card-head">
                <div>
                  <p className="micro">{t(lang, 'Brief', '必要输入')}</p>
                  <h2>{t(lang, 'The few things only you can answer', '只有你能回答的几件事')}</h2>
                </div>
                {pendingInputs > 0 && <span className="prd-count">{pendingInputs} {t(lang, 'to confirm', '待确认')}</span>}
              </div>
              <div className="prd-field-stack">
                {INPUT_FIELDS.map((field) => {
                  const label = field.label[lang === 'zh' ? 1 : 0];
                  const hint = field.hint[lang === 'zh' ? 1 : 0];
                  const fieldId = `prd-${field.key}`;
                  return (
                    <label className="prd-field" key={field.key} htmlFor={fieldId}>
                      <span>{label}</span>
                      {field.long ? (
                        <textarea
                          id={fieldId}
                          data-prd-input={field.key}
                          rows={3}
                          value={inputs[field.key]}
                          onChange={(event) => updateInput(field.key, event.target.value)}
                        />
                      ) : (
                        <input
                          id={fieldId}
                          data-prd-input={field.key}
                          type="text"
                          value={inputs[field.key]}
                          onChange={(event) => updateInput(field.key, event.target.value)}
                        />
                      )}
                      <small>{hint}</small>
                    </label>
                  );
                })}
              </div>
            </section>

            <div className="prd-actions">
              <button type="button" className="lab-button lab-button--primary" data-prd-generate onClick={generate}>
                {draft ? t(lang, 'Regenerate from these inputs', '按当前输入重新生成') : t(lang, 'Generate AI feature PRD', '生成 AI 功能 PRD')}
              </button>
              <button type="button" className="lab-button lab-button--quiet" data-prd-reset onClick={reset}>
                {t(lang, 'Reset', '清空草稿')}
              </button>
            </div>
            <p className="lab-help">
              {t(lang, 'The local template never invents a number. With a model configured, it can review the draft only as suggestions — the draft is not changed until you edit it.', '本地模板不会编造数字。配置模型后，模型只对草稿提审阅建议；草稿不会被自动修改，仍需你手动编辑。')}
            </p>
          </aside>

          <section className="prd-paper-wrap" aria-label={t(lang, 'PRD draft', 'PRD 草稿')}>
            <div className="prd-toolbar">
              <div className="prd-toolbar-status">
                <span className="lab-status" data-prd-status>
                  {draft
                    ? `${t(lang, 'Draft ready', '草稿已生成')} · ${draft.lang === 'zh' ? '中文' : 'English'}${draft.lang !== lang ? t(lang, ' (regenerate for current language)', '（可换语言重新生成）') : ''}`
                    : t(lang, 'Not generated yet', '尚未生成草稿')}
                </span>
                {draft && (
                  <span className="prd-draft-meta">
                    {draft.sections.length} {t(lang, 'sections', '个章节')} · {draft.evidenceIds.length} {t(lang, 'evidence sources', '条证据')}
                  </span>
                )}
              </div>
              <div className="prd-toolbar-actions">
                <button type="button" className="lab-button" data-prd-copy disabled={!draft} onClick={() => void copyMarkdown()}>
                  {copyStatus === 'copied' ? t(lang, 'Copied', '已复制') : copyStatus === 'error' ? t(lang, 'Copy failed', '复制失败') : t(lang, 'Copy Markdown', '复制 Markdown')}
                </button>
                <button type="button" className="lab-button" data-prd-export disabled={!draft} onClick={exportMarkdown}>
                  {t(lang, 'Export .md', '导出 .md')}
                </button>
                <button type="button" className="lab-button" data-prd-print disabled={!draft} onClick={() => window.print()}>
                  {t(lang, 'Print', '打印')}
                </button>
              </div>
            </div>

            {draft && (
              <section className="prd-ai" data-prd-ai aria-labelledby="prd-ai-title">
                <div className="prd-ai-head">
                  <div>
                    <p className="micro">{t(lang, 'AI review', 'AI 审阅')}</p>
                    <h2 id="prd-ai-title">{t(lang, 'Let the assistant look for gaps.', '让助手帮你找缺口。')}</h2>
                    <p className="prd-ai-note">
                      {modelReady
                        ? t(
                            lang,
                            `Optional: ${modelName} reviews this draft and returns at most three proposals. Nothing changes until you apply a proposal.`,
                            `可选：由 ${modelName} 审阅当前草稿，最多返回 3 条提案。你点「应用」前，草稿不会变化。`,
                          )
                        : t(
                            lang,
                            'No model key is configured. The local template and manual editing still work; configure a key in the assistant settings to enable AI review.',
                            '未配置模型 Key。本地模板和手动编辑仍可用；在助手设置里配置模型后，可启用 AI 审阅。',
                          )}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="lab-button"
                    data-prd-ai-review
                    disabled={reviewing || !modelReady}
                    onClick={() => void reviewWithModel()}
                  >
                    {reviewing
                      ? t(lang, 'Reviewing…', '审阅中…')
                      : t(lang, 'Review with AI', 'AI 审阅草稿')}
                  </button>
                </div>
                {reviewError && (
                  <p className="lab-error" role="status">{reviewError}</p>
                )}
                {suggestions.length > 0 && (
                  <div className="prd-suggestion-list" data-prd-suggestions>
                    {suggestions.map((suggestion) => {
                      const sectionTitle =
                        draft.sections.find((section) => section.id === suggestion.sectionId)?.title ??
                        suggestion.sectionId;
                      return (
                        <article
                          className={`prd-suggestion is-${suggestion.status}`}
                          key={suggestion.id}
                          data-prd-suggestion
                          data-prd-suggestion-state={suggestion.status}
                        >
                          <div className="prd-suggestion-head">
                            <span className="micro">{sectionTitle}</span>
                            <span className="prd-suggestion-status">
                              {suggestion.status === 'pending'
                                ? t(lang, 'Proposal', '待确认提案')
                                : suggestion.status === 'applied'
                                  ? t(lang, 'Applied', '已应用')
                                  : t(lang, 'Dismissed', '已忽略')}
                            </span>
                          </div>
                          <h3>{suggestion.title}</h3>
                          {suggestion.reason && <p className="prd-suggestion-reason">{suggestion.reason}</p>}
                          <div className="prd-suggestion-diff">
                            <div>
                              <span>{t(lang, 'Current', '当前')}</span>
                              <p>{suggestion.before}</p>
                            </div>
                            <div>
                              <span>{t(lang, 'Proposed', '建议')}</span>
                              <p>{suggestion.body}</p>
                            </div>
                          </div>
                          <div className="prd-suggestion-actions">
                            {suggestion.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  className="lab-button lab-button--primary"
                                  data-prd-suggestion-apply
                                  onClick={() => applySuggestion(suggestion)}
                                >
                                  {t(lang, 'Apply to draft', '应用到草稿')}
                                </button>
                                <button
                                  type="button"
                                  className="lab-button lab-button--quiet"
                                  data-prd-suggestion-dismiss
                                  onClick={() => dismissSuggestion(suggestion)}
                                >
                                  {t(lang, 'Dismiss', '忽略')}
                                </button>
                              </>
                            )}
                            {suggestion.status === 'applied' && (
                              <>
                                <span className="prd-suggestion-applied" role="status">
                                  {t(lang, 'Applied to the draft', '已应用到草稿')}
                                </span>
                                <button
                                  type="button"
                                  className="lab-button lab-button--quiet"
                                  data-prd-suggestion-undo
                                  onClick={() => undoSuggestion(suggestion)}
                                >
                                  {t(lang, 'Undo', '撤销')}
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {draft ? (
              <article className="prd-paper" data-prd-draft>
                <header className="prd-paper-head">
                  <p className="micro">{t(lang, 'AI feature requirement', 'AI 功能需求文档')}</p>
                  <h1>{inputs.productName.trim() || t(lang, 'Untitled AI feature', '未命名 AI 功能')}</h1>
                  <p className="prd-paper-deck">
                    {t(lang, 'A working draft built from your inputs and the evidence you selected.', '由你的输入与所选证据生成的草稿；「待确认」内容需要在评审中补齐。')}
                  </p>
                  <div className="prd-paper-tags">
                    <span>{t(lang, 'Editable', '可直接编辑')}</span>
                    <span>{evidenceTitle || t(lang, 'No evidence selected', '未选证据')}</span>
                    <span>{t(lang, 'Locally generated', '本地生成')}</span>
                  </div>
                </header>
                {draft.sections.map((section) => (
                  <section id={`prd-section-${section.id}`} tabIndex={-1} className="prd-section" key={section.id} data-prd-section={section.id}>
                    <h2>{section.title}</h2>
                    <textarea
                      className="prd-section-input"
                      aria-label={section.title}
                      value={section.body}
                      rows={Math.max(2, Math.min(14, Math.ceil(section.body.length / 36)))}
                      onChange={(event) => updateSection(section.id, event.target.value)}
                    />
                  </section>
                ))}
                <footer className="prd-paper-foot">
                  {t(lang, 'Every “to confirm” is a decision still owed, not a fact.', '每一个「待确认」都是还没完成的判断，不是已确认的事实。')}
                </footer>
              </article>
            ) : (
              <div className="lab-empty prd-empty">
                <p className="micro">{t(lang, 'The paper is waiting', '纸张已经准备好')}</p>
                <h2>{t(lang, 'Generate a draft from your evidence.', '用你的证据生成一份草稿。')}</h2>
                <p>
                  {t(
                    lang,
                    'Select findings on the left, fill what you know, then press “Generate AI feature PRD”. Missing answers stay visible instead of being filled with invented facts.',
                    '在左侧勾选发现，填写你已知的信息，然后点「生成 AI 功能 PRD」。没有答案的地方会保留为待确认，不会被编造的事实填满。',
                  )}
                </p>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ChatCircleDots } from '@phosphor-icons/react';
import Brand from './Brand';
import GuideNote from './GuideNote';
import LanguageToggle from './LanguageToggle';
import StorageNotice, { type StorageNoticeKind } from './StorageNotice';
import WorkspaceBar from './WorkspaceBar';
import SplitText from './bits/SplitText';
import { InsightChart } from './Charts';
import type { Analysis } from '../lib/analysis';
import {
  isCustomInsight,
  type CustomInsight,
  type InsightLike,
} from '../lib/customQuestions';
import {
  anomalySensitivityLabel,
  reportOptions,
  type AnalysisRequest,
} from '../lib/configurator';
import {
  formatCompact,
  formatCurrency,
  formatDeltaPercent,
  formatPercent,
  formatPp,
} from '../lib/format';
import { t, tx, useLanguage } from '../lib/i18n';
import { useHashFocus } from '../lib/useHashFocus';
import { reportGuide } from '../lib/guide';
import { registerReportBridge } from '../lib/reportBridge';
import '../styles/report.css';

function actionText(value: string) {
  return value.replace(/^(?:Next check[：:]?\s*|下一步(?:检查|查)?[：:]?\s*)/i, '');
}

type ReportProps = {
  adopted: Set<string>;
  request: AnalysisRequest;
  analysis: Analysis;
  reportCopy: Analysis['reportCopy'];
  presetSelection: boolean;
  onOpenAgent: () => void;
  storageNotice?: StorageNoticeKind | null;
  customInsights: CustomInsight[];
};

type SavedManualDraft = {
  title: string;
  standfirst: string;
  dirtyTitle: boolean;
  dirtyStandfirst: boolean;
  baseTitle: string;
  baseStandfirst: string;
};

const MANUAL_DRAFT_KEY = 'corollary:report-manual-draft-v1';

function readSavedManualDraft(): SavedManualDraft | null {
  try {
    const raw = window.sessionStorage.getItem(MANUAL_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedManualDraft>;
    if (typeof parsed.title !== 'string' || typeof parsed.standfirst !== 'string') return null;
    return {
      title: parsed.title,
      standfirst: parsed.standfirst,
      dirtyTitle: Boolean(parsed.dirtyTitle),
      dirtyStandfirst: Boolean(parsed.dirtyStandfirst),
      baseTitle: typeof parsed.baseTitle === 'string' ? parsed.baseTitle : '',
      baseStandfirst: typeof parsed.baseStandfirst === 'string' ? parsed.baseStandfirst : '',
    };
  } catch {
    return null;
  }
}

function downloadMarkdown(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

export default function Report({
  adopted,
  request,
  analysis,
  reportCopy,
  presetSelection,
  onOpenAgent,
  storageNotice = null,
  customInsights,
}: ReportProps) {
  const { lang } = useLanguage();
  useHashFocus();
  const baseTitle = tx(reportCopy.title, lang);
  const baseStandfirst = tx(reportCopy.standfirst, lang);
  const savedManual = useRef<SavedManualDraft | null>(readSavedManualDraft()).current;
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(() =>
    savedManual?.dirtyTitle ? savedManual.title : tx(reportCopy.title, lang),
  );
  const [draftStandfirst, setDraftStandfirst] = useState(() =>
    savedManual?.dirtyStandfirst ? savedManual.standfirst : tx(reportCopy.standfirst, lang),
  );
  const [dirtyTitle, setDirtyTitle] = useState(() => Boolean(savedManual?.dirtyTitle));
  const [dirtyStandfirst, setDirtyStandfirst] = useState(() => Boolean(savedManual?.dirtyStandfirst));
  const [staleNotice, setStaleNotice] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const standfirstRef = useRef<HTMLTextAreaElement>(null);

  const allInsights = useMemo<InsightLike[]>(
    () => [...analysis.insights, ...customInsights],
    [analysis, customInsights],
  );
  const allCount = allInsights.length;
  const selected = useMemo(
    () => allInsights.filter((insight) => adopted.has(insight.id)),
    [adopted, allInsights],
  );
  const orderedSelected = selected;
  const modeOption =
    reportOptions.find((option) => option.id === request.reportMode) ??
    reportOptions[reportOptions.length - 1];
  const modeSuffix = request.reportMode === 'full' ? '' : ` · ${tx(modeOption.label, lang)}`;
  const showCharts = request.reportMode !== 'memo';
  const showMethod = request.reportMode === 'full';
  const showClosing = request.reportMode !== 'memo';
  const lastBaseRef = useRef({
    title: savedManual?.baseTitle || baseTitle,
    standfirst: savedManual?.baseStandfirst || baseStandfirst,
  });

  useEffect(() => {
    setEditing(false);
    const nextTitle = tx(reportCopy.title, lang);
    const nextStandfirst = tx(reportCopy.standfirst, lang);
    const baseChanged =
      nextTitle !== lastBaseRef.current.title || nextStandfirst !== lastBaseRef.current.standfirst;
    if (!dirtyTitle) setDraftTitle(nextTitle);
    if (!dirtyStandfirst) setDraftStandfirst(nextStandfirst);
    if (baseChanged && (dirtyTitle || dirtyStandfirst)) setStaleNotice(true);
    lastBaseRef.current = { title: nextTitle, standfirst: nextStandfirst };
    setCopyStatus('idle');
  }, [lang, reportCopy]);

  useEffect(() => {
    try {
      if (!dirtyTitle && !dirtyStandfirst) {
        window.sessionStorage.removeItem(MANUAL_DRAFT_KEY);
        return;
      }
      window.sessionStorage.setItem(
        MANUAL_DRAFT_KEY,
        JSON.stringify({
          title: draftTitle,
          standfirst: draftStandfirst,
          dirtyTitle,
          dirtyStandfirst,
          baseTitle: lastBaseRef.current.title,
          baseStandfirst: lastBaseRef.current.standfirst,
        } satisfies SavedManualDraft),
      );
    } catch {
      // The draft still stays in memory when storage is unavailable.
    }
  }, [draftTitle, draftStandfirst, dirtyTitle, dirtyStandfirst]);

  useEffect(() => {
    if (!editing) return;
    for (const element of [titleRef.current, standfirstRef.current]) {
      if (!element) continue;
      element.style.height = 'auto';
      element.style.height = `${element.scrollHeight}px`;
    }
  }, [editing, draftTitle, draftStandfirst]);

  // The assistant may propose a title or standfirst edit. It can only call
  // applyPatch after the reader accepts that proposal in the drawer, and the
  // normal dirty-state/session-draft rules then apply exactly as for typing.
  useEffect(
    () =>
      registerReportBridge({
        getDraft: () => ({ title: draftTitle, standfirst: draftStandfirst, dirtyTitle, dirtyStandfirst }),
        applyPatch: (patch) => {
          if (typeof patch.title === 'string' && patch.title.trim()) {
            setDraftTitle(patch.title);
            setDirtyTitle(patch.title !== tx(reportCopy.title, lang));
          }
          if (typeof patch.standfirst === 'string' && patch.standfirst.trim()) {
            setDraftStandfirst(patch.standfirst);
            setDirtyStandfirst(patch.standfirst !== tx(reportCopy.standfirst, lang));
          }
          setCopyStatus('idle');
        },
      }),
    [dirtyStandfirst, dirtyTitle, draftStandfirst, draftTitle, lang, reportCopy],
  );

  const edited =
    draftTitle !== tx(reportCopy.title, lang) ||
    draftStandfirst !== tx(reportCopy.standfirst, lang);

  const buildWeeklySummary = () => {
    const lines = [
      t(lang, 'Weekly meeting summary', '周会摘要'),
      draftTitle,
      draftStandfirst,
      `${analysis.meta.range} · ${tx(analysis.window.label, lang)}`,
      '',
      t(lang, `Selected findings: ${selected.length}/${allCount}`, `已选发现：${selected.length}/${allCount} 条`),
    ];
    for (const insight of selected) {
      lines.push('', `${insight.index}. ${tx(insight.title, lang)}`, tx(insight.summary, lang));
      const evidence =
        request.evidenceMode === 'headline' ? insight.evidence.slice(0, 1) : insight.evidence;
      evidence.forEach((item) => lines.push(`- ${tx(item.label, lang)}: ${tx(item.value, lang)}`));
      lines.push(`- ${t(lang, 'What it cannot prove', '不能证明什么')}: ${tx(insight.caveat, lang)}`);
      lines.push(`- ${t(lang, 'Next check', '下一步')}: ${tx(insight.action, lang)}`);
    }
    return lines.join('\n');
  };

  const copyWeeklySummary = async () => {
    const text = buildWeeklySummary();
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      const field = document.createElement('textarea');
      field.value = text;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      field.remove();
    }
    setCopyStatus(ok ? 'copied' : 'error');
  };

  const exportMarkdown = () => {
    const lines: string[] = [];
    lines.push(`# ${draftTitle}`, '', draftStandfirst, '');
    lines.push(
      t(
        lang,
        `_Content growth review · ${analysis.meta.range} · ${tx(analysis.window.comparisonLabel, lang)}_`,
        `_内容增长复盘 · ${analysis.meta.range} · ${tx(analysis.window.comparisonLabel, lang)}_`,
      ),
      '',
    );
    // What this file actually is: how many findings were kept, which window and
    // which report format — the .md never carries charts, so the format is named.
    lines.push(
      t(
        lang,
        `_${selected.length} of ${allCount} findings selected · ${tx(analysis.window.reportNote, lang)} · ${tx(modeOption.label, lang)}_`,
        `_已选 ${selected.length}/${allCount} 条发现 · ${tx(analysis.window.reportNote, lang)} · ${tx(modeOption.label, lang)}_`,
      ),
      '',
    );
    if (presetSelection) {
      lines.push(
        t(
          lang,
          '> Sample selection: these findings were pre-ticked by the sample, not chosen by you.',
          '> 示例预选：这些发现由示例预先勾选，不是你本人的选择。',
        ),
        '',
      );
    }
    if (dirtyTitle || dirtyStandfirst) {
      const editedParts =
        dirtyTitle && dirtyStandfirst
          ? t(lang, 'title and summary', '标题与导语')
          : dirtyTitle
            ? t(lang, 'title', '标题')
            : t(lang, 'summary', '导语');
      lines.push(
        t(
          lang,
          `> Edited by you: ${editedParts}. The rest is generated from the table.`,
          `> 已由你改写：${editedParts}。其余内容由数据表自动生成。`,
        ),
        '',
      );
    }
    for (const insight of selected) {
      lines.push(
        `## ${insight.index} · ${tx(insight.typeLabel, lang)} — ${tx(insight.title, lang)}`,
        '',
        tx(insight.summary, lang),
        '',
      );
      const evidence =
        request.evidenceMode === 'headline'
          ? insight.evidence.slice(0, 1)
          : insight.evidence;
      if (request.evidenceMode === 'caveat') {
        lines.push(`_${tx(insight.caveat, lang)}_`, '');
      }
      for (const item of evidence) {
        lines.push(`- **${tx(item.label, lang)}:** ${tx(item.value, lang)}`);
      }
      if (request.evidenceMode !== 'caveat') {
        lines.push('', `_${tx(insight.caveat, lang)}_`, '');
      } else {
        lines.push('');
      }
    }
    lines.push(t(lang, '## What to check next', '## 下一步'), '');
    selected.forEach((insight, index) => {
      lines.push(`${index + 1}. ${tx(insight.action, lang)}`);
    });
    // Same order as the printed page: next steps, closing, then the method note.
    if (showClosing) {
      lines.push('', `> ${tx(reportCopy.closing, lang)}`);
    }
    if (showMethod) {
      lines.push('', t(lang, '## Method', '## 方法'), '', tx(reportCopy.method, lang), '');
    }
    lines.push('', tx(reportCopy.source, lang), '');
    downloadMarkdown(
      lang === 'zh' ? 'youju-agent-内容增长复盘.md' : 'youju-agent-content-growth-review.md',
      lines.join('\n'),
    );
  };

  const facts = [
    {
      label: t(lang, 'Reads', '阅读量'),
      value: formatCompact(analysis.periods.recent.reads, lang),
      delta: formatDeltaPercent(analysis.delta.reads, lang),
      bad: analysis.delta.reads < 0,
    },
    {
      label: t(lang, 'Read-through', '阅读率'),
      value: formatPercent(analysis.periods.recent.read_rate, lang),
      delta: formatPp(analysis.delta.read_rate_pp, lang),
      bad: analysis.delta.read_rate_pp < 0,
    },
    {
      label: t(lang, 'Leads', '引流咨询'),
      value: formatCompact(analysis.periods.recent.leads, lang),
      delta: formatDeltaPercent(analysis.delta.leads, lang),
      bad: analysis.delta.leads < 0,
    },
    {
      label: t(lang, 'Cost per lead', '单次咨询成本'),
      value: formatCurrency(analysis.periods.recent.cost_per_lead, lang),
      delta: formatDeltaPercent(analysis.delta.cost_per_lead, lang),
      bad: analysis.delta.cost_per_lead > 0,
    },
  ];

  return (
    <div
      className="report-page"
      data-dataset-source={analysis.meta.source}
      data-anomaly-sensitivity={analysis.anomalySensitivity}
    >
      <header className="report-topbar glass-nav">
        <div className="report-top-left">
          <Brand lang={lang} />
          <span className="wb-slash" aria-hidden="true">/</span>
          <span className="wb-current">{t(lang, 'Decision brief', '决策简报')}</span>
        </div>
        <div className="report-top-right">
          <button
            type="button"
            className="agent-open"
            data-agent-open
            aria-haspopup="dialog"
            aria-label={t(lang, 'Ask the assistant', '问一句')}
            onClick={onOpenAgent}
          >
            <ChatCircleDots size={16} aria-hidden="true" />
            <span className="agent-open-label">{t(lang, 'Ask', '问一句')}</span>
          </button>
          <a className="report-guide-link" href="#/guide">
            {t(lang, 'How to use', '怎么用')}
          </a>
          <LanguageToggle />
        </div>
      </header>

      <WorkspaceBar
        active="report"
        lang={lang}
        analysis={analysis}
        allInsights={allInsights}
        adopted={adopted}
      />

      <StorageNotice kind={storageNotice} />

      <main className="report-stage" id="main-content" tabIndex={-1}>
        <div className="report-toolbar glass">
          <div className="report-toolbar-status">
            <span className="report-status-dot" aria-hidden="true" />
            <span>
              {edited
                ? t(lang, 'Edited by you', '已由你改写')
                : t(lang, 'Auto-generated draft · editable', '自动生成的草稿 · 可编辑')}
            </span>
            <span className="report-toolbar-sep" aria-hidden="true">·</span>
            <span>
              {selected.length}/{allCount}{' '}
              {t(lang, 'findings in report', '条发现写入报告')}
            </span>
          </div>
          <div className="report-actions">
            <button type="button" className="toolbar-button" onClick={() => void copyWeeklySummary()}>
              {t(lang, 'Copy weekly summary', '复制周会摘要')}
            </button>
            <button
              type="button"
              className={`toolbar-button${editing ? ' is-active' : ''}`}
              aria-pressed={editing}
              onClick={() => setEditing((value) => !value)}
            >
              {editing ? t(lang, 'Done', '完成') : t(lang, 'Edit', '编辑')}
            </button>
            <button type="button" className="toolbar-button" onClick={exportMarkdown}>
              {t(lang, 'Export .md', '导出 .md')}
            </button>
            <button type="button" className="toolbar-button" onClick={() => window.print()}>
              {t(lang, 'Print', '打印')}
            </button>
          </div>
        </div>

        {copyStatus !== 'idle' && (
          <p className={`report-copy-status${copyStatus === 'copied' ? ' is-success' : ' is-error'}`} role="status" aria-live="polite">
            {copyStatus === 'copied'
              ? t(
                  lang,
                  `Copied — paste it into your weekly report · ${selected.length} findings · ${analysis.meta.range} · ${tx(analysis.window.label, lang)}`,
                  `已复制，可直接粘贴到周报 · ${selected.length} 条 · ${analysis.meta.range} · ${tx(analysis.window.label, lang)}`,
                )
              : t(lang, 'Copy failed. Use “Export .md” or select the report text manually.', '复制失败。请点「导出 .md」或手动选中报告文字。')}
          </p>
        )}

        {presetSelection && selected.length > 0 && (
          <p className="report-preset-note">
            {t(lang, 'Sample findings are preselected — not your choices. Change them in the workbench.', '示例已预选 · 不是你选的内容；可在工作台调整。')}
          </p>
        )}

        {staleNotice && edited && (
          <div className="report-stale" role="status">
            <p>
              {t(
                lang,
                'The report changed after you edited the title or summary. Your wording is preserved — check that it still matches the new findings and period.',
                '报告底稿在你手动修改后发生了变化。你的文字已保留；请确认它是否仍适用于新的发现和周期。',
              )}
            </p>
            <button type="button" onClick={() => setStaleNotice(false)}>
              {t(lang, 'Got it', '知道了')}
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftTitle(baseTitle);
                setDraftStandfirst(baseStandfirst);
                setDirtyTitle(false);
                setDirtyStandfirst(false);
                setStaleNotice(false);
                try {
                  window.sessionStorage.removeItem(MANUAL_DRAFT_KEY);
                } catch {
                  // Nothing else to do.
                }
              }}
            >
              {t(lang, 'Restore auto-generated text', '恢复自动文字')}
            </button>
          </div>
        )}

        <GuideNote
          className="report-guide-note"
        title={t(lang, 'How do I use this decision brief?', '这份决策简报怎么用？')}
          items={reportGuide}
          collapsible
        />

        {selected.length === 0 ? (
          <section className="report-empty">
            <p className="micro">{t(lang, 'The report is waiting.', '报告还在等你的判断。')}</p>
            <h1>{t(lang, 'No findings in the report yet.', '还没有写入任何发现。')}</h1>
            <p>
              {t(
                lang,
                'Go back to the workbench, press “Add to report” on the findings you trust, then return here.',
                '回到工作台，在需要的发现上点“加入报告”，再回到这里。报告只包含你加入的内容。',
              )}
            </p>
            <a className="empty-link" href="#/workbench">
              {t(lang, 'Back to the workbench', '返回工作台')} →
            </a>
          </section>
        ) : (
          <article
            className={`report-paper paper-scope glass report-paper--${request.reportMode}`}
            data-report-mode={request.reportMode}
          >
            <header className="paper-masthead">
              <Brand lang={lang} />
              <span className="paper-masthead-note">
                {t(lang, 'Report', '报告')} · {tx(analysis.window.reportNote, lang)}
                {modeSuffix}
              </span>
            </header>

            <p className="paper-kicker">{tx(reportCopy.kicker, lang)}</p>
            {editing ? (
              <textarea
                ref={titleRef}
                className="paper-title-input"
                aria-label={t(lang, 'Report title', '报告标题')}
                value={draftTitle}
                rows={2}
                onChange={(event) => {
                  setDraftTitle(event.target.value);
                  setDirtyTitle(true);
                  setCopyStatus('idle');
                }}
              />
            ) : (
              <SplitText
                text={draftTitle}
                as="h1"
                className="paper-title"
                splitType="chars"
                effect="rise"
                duration={0.9}
                delay={45}
                trigger="view"
                textAlign="left"
              />
            )}
            {editing ? (
              <textarea
                ref={standfirstRef}
                className="paper-standfirst-input"
                aria-label={t(lang, 'Report summary', '报告摘要')}
                value={draftStandfirst}
                rows={3}
                onChange={(event) => {
                  setDraftStandfirst(event.target.value);
                  setDirtyStandfirst(true);
                  setCopyStatus('idle');
                }}
              />
            ) : (
              <p className="paper-standfirst">{draftStandfirst}</p>
            )}

            <dl className="paper-facts">
              {facts.map((fact) => (
                <div key={fact.label}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                  <span className={fact.bad ? 'fact-delta is-bad' : 'fact-delta'}>
                    {fact.delta}
                  </span>
                </div>
              ))}
            </dl>

            <div className="paper-sections">
              {orderedSelected.map((insight, index) => {
                const custom = isCustomInsight(insight);
                const lead = index === 0;
                const showStrength = custom || insight.id === 'anomaly';
                const evidence =
                  request.evidenceMode === 'headline'
                    ? insight.evidence.slice(0, 1)
                    : insight.evidence;
                return (
                  <Fragment key={insight.id}>
                    {index === 1 && (
                      <header className="paper-group-head paper-briefs-head">
                        <p className="paper-section-label">
                          {t(lang, 'Supporting signals', '补充观察')}
                        </p>
                        <h2>{t(lang, 'The rest of the week, in brief', '同一周里的其他信号')}</h2>
                      </header>
                    )}
                    <section
                      id={`report-finding-${insight.id}`}
                      tabIndex={-1}
                      className={`paper-finding${index === 0 ? ' paper-finding--lead' : ''}`}
                      data-lead={index === 0 ? 'true' : undefined}
                    >
                    <div className="paper-finding-top">
                      <span className="paper-finding-index">{insight.index}</span>
                      <span className="paper-finding-type">{tx(insight.typeLabel, lang)}</span>
                      {showStrength && (
                        <span className="paper-finding-strength">
                          {custom
                            ? t(lang, 'Added by hand · calculated locally', '手动添加 · 本地计算')
                            : analysis.anomaly.significant
                              ? t(lang, 'Single-week anomaly, needs checking', '单周异常，待核查')
                              : t(
                                  lang,
                                  `No week past the ${anomalySensitivityLabel(analysis.anomalySensitivity).en.toLowerCase()} bar`,
                                  `未达到「${anomalySensitivityLabel(analysis.anomalySensitivity).zh}」门槛`,
                                )}
                        </span>
                      )}
                    </div>
                    {custom && (
                      <p className="paper-finding-question">
                        <span>{t(lang, 'Your question', '手动添加的问题')}</span>
                        {insight.manualQuestion}
                      </p>
                    )}
                    <h2>{tx(insight.title, lang)}</h2>
                    <p className="paper-finding-summary">{tx(insight.summary, lang)}</p>
                    {lead && (
                      <div
                        className={`paper-finding-body${showCharts && !custom ? '' : ' is-text-only'}`}
                      >
                        <dl className="paper-evidence">
                          {evidence.map((item) => (
                            <div key={item.label.en}>
                              <dt>{tx(item.label, lang)}</dt>
                              <dd>{tx(item.value, lang)}</dd>
                            </div>
                          ))}
                        </dl>
                        {showCharts && !custom && (
                          <figure className="paper-figure">
                            <InsightChart id={insight.id} lang={lang} analysis={analysis} />
                          </figure>
                        )}
                      </div>
                    )}
                    </section>
                  </Fragment>
                );
              })}
            </div>

            <section className="paper-next" aria-labelledby="paper-next-title">
              <header className="paper-group-head">
                <p className="paper-section-label">
                  {t(lang, 'Before the weekly meeting', '周会前')}
                </p>
                <h2 id="paper-next-title">{t(lang, 'What to verify first', '先核对这几件事')}</h2>
              </header>
              <ol>
                {orderedSelected.map((insight, index) => (
                  <li key={insight.id}>
                    <span className="next-index" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="next-type">{tx(insight.typeLabel, lang)}</span>
                    <span className="next-action">{actionText(tx(insight.action, lang))}</span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="paper-limits" aria-labelledby="paper-limits-title">
              <header className="paper-group-head">
                <p className="paper-section-label">{t(lang, 'Boundaries', '边界')}</p>
                <h2 id="paper-limits-title">
                  {t(lang, 'What this report cannot prove', '这份报告不能证明什么')}
                </h2>
              </header>
              <div className="paper-caveat-list">
                {orderedSelected.map((insight) => (
                  <p className="paper-caveat" key={insight.id}>
                    <span className="paper-caveat-type">{tx(insight.typeLabel, lang)}</span>
                    <span>{tx(insight.caveat, lang)}</span>
                  </p>
                ))}
              </div>
            </section>

            {orderedSelected.length > 1 && (
              <section className="paper-evidence-appendix" aria-labelledby="paper-evidence-title">
                <header className="paper-group-head">
                  <p className="paper-section-label">
                    {t(lang, 'Evidence appendix', '证据附录')}
                  </p>
                  <h2 id="paper-evidence-title">
                    {t(lang, 'The numbers behind the other signals', '其余信号背后的数字')}
                  </h2>
                </header>
                <div className="paper-appendix-list">
                  {orderedSelected.slice(1).map((insight) => {
                    const custom = isCustomInsight(insight);
                    const evidence =
                      request.evidenceMode === 'headline'
                        ? insight.evidence.slice(0, 1)
                        : insight.evidence;
                    return (
                      <article className="paper-appendix-item" key={insight.id}>
                        <header className="paper-appendix-head">
                          <span className="paper-finding-index">{insight.index}</span>
                          <span className="paper-finding-type">
                            {tx(insight.typeLabel, lang)}
                          </span>
                        </header>
                        <h3>{tx(insight.title, lang)}</h3>
                        <div
                          className={`paper-appendix-body${showCharts && !custom ? '' : ' is-text-only'}`}
                        >
                          <dl className="paper-evidence">
                            {evidence.map((item) => (
                              <div key={item.label.en}>
                                <dt>{tx(item.label, lang)}</dt>
                                <dd>{tx(item.value, lang)}</dd>
                              </div>
                            ))}
                          </dl>
                          {showCharts && !custom && (
                            <figure className="paper-figure">
                              <InsightChart id={insight.id} lang={lang} analysis={analysis} />
                            </figure>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {showClosing && (
              <blockquote className="paper-closing">{tx(reportCopy.closing, lang)}</blockquote>
            )}

            <footer className="paper-footer">
              {showMethod && <p>{tx(reportCopy.method, lang)}</p>}
              <p className="paper-source">{tx(reportCopy.source, lang)}</p>
              <p className="paper-prototype">
                {analysis.meta.source === 'sample'
                  ? t(
                      lang,
                      'Design draft · fixed sample · not a production analysis',
                      '设计稿 · 固定样本 · 非生产环境分析',
                    )
                  : t(
                      lang,
                      'Design draft · uploaded CSV · not a production analysis',
                      '设计稿 · 上传 CSV · 非生产环境分析',
                    )}
              </p>
            </footer>
          </article>
        )}
      </main>
    </div>
  );
}

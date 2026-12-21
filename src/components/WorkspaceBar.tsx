import type { Analysis } from '../lib/analysis';
import type { InsightLike } from '../lib/customQuestions';
import { loadCustomEvalCases, loadEvalRuns } from '../lib/eval-lab';
import { t, tx, type Lang } from '../lib/i18n';
import { loadPrdDraft, loadPrdForm } from '../lib/prd';
import WorkspaceBackup from './WorkspaceBackup';
import '../styles/workspace-bar.css';

export type WorkspaceStage = 'workbench' | 'report' | 'prd' | 'eval';

type WorkspaceBarProps = {
  active: WorkspaceStage;
  lang: Lang;
  analysis: Analysis;
  allInsights: InsightLike[];
  adopted: ReadonlySet<string>;
  prdDraftReady?: boolean;
  prdEvidenceIds?: string[];
  evalMeta?: string;
};

const STAGES: { id: WorkspaceStage; href: string }[] = [
  { id: 'workbench', href: '#/workbench' },
  { id: 'report', href: '#/report' },
  { id: 'prd', href: '#/prd' },
  { id: 'eval', href: '#/eval' },
];

export default function WorkspaceBar({
  active,
  lang,
  analysis,
  allInsights,
  adopted,
  prdDraftReady,
  prdEvidenceIds,
  evalMeta,
}: WorkspaceBarProps) {
  const selected = allInsights.filter((insight) => adopted.has(insight.id));
  const latestRun = loadEvalRuns()[0];
  const prdDraft = loadPrdDraft();
  const customCases = loadCustomEvalCases();
  const draftReady = prdDraftReady ?? Boolean(prdDraft);
  const prdIds = new Set(prdEvidenceIds ?? loadPrdForm()?.evidenceIds ?? []);
  const labels: Record<WorkspaceStage, string> = {
    workbench: t(lang, 'Findings', '发现'),
    report: t(lang, 'Decision brief', '决策简报'),
    prd: t(lang, 'PRD', 'PRD'),
    eval: t(lang, 'AI quality', 'AI 质量'),
  };
  const meta: Partial<Record<WorkspaceStage, string>> = {
    prd: draftReady ? t(lang, 'draft', '草稿') : '',
    eval: evalMeta !== undefined ? evalMeta : latestRun ? `${latestRun.passed}/${latestRun.total}` : '',
  };
  const next: Record<WorkspaceStage, { href: string; label: string }> = {
    workbench: {
      href: '#/report',
      label: selected.length
        ? t(lang, 'Next: open the decision brief', '下一步：打开决策简报')
        : t(lang, 'Next: choose findings for the brief', '下一步：给决策简报选发现'),
    },
    report: {
      href: '#/prd',
      label: t(lang, 'Next: write the AI feature PRD', '下一步：写 AI 功能 PRD'),
    },
    prd: {
      href: '#/eval',
      label: t(lang, 'Next: check AI quality', '下一步：看 AI 质量'),
    },
    eval: {
      href: '#/workbench',
      label: t(lang, 'Back to findings for the next round', '回到发现，开始下一轮'),
    },
  };
  return (
    <nav
      className="workspace-bar"
      aria-label={t(lang, 'Project workspace', '项目工作区')}
      data-workspace-bar
      data-workspace-active={active}
    >
      <div className="workspace-context">
        <span className="workspace-context-name">{tx(analysis.meta.title, lang)}</span>
        <span className="workspace-context-meta">
          {t(
            lang,
            `${analysis.meta.weeks} weeks · ${analysis.meta.rows} rows · ${tx(analysis.window.label, lang)}`,
            `${analysis.meta.weeks} 周 · ${analysis.meta.rows} 行 · ${tx(analysis.window.label, lang)}`,
          )}
        </span>
      </div>

      <div className="workspace-stages" role="list">
        {STAGES.map((stage, index) => (
          <a
            key={stage.id}
            href={stage.href}
            role="listitem"
            className="workspace-stage"
            aria-current={active === stage.id ? 'page' : undefined}
            data-workspace-tab={stage.id}
          >
            <span className="workspace-stage-index" aria-hidden="true">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span>{labels[stage.id]}</span>
            {stage.id === 'report' && (
              <span
                className="wb-report-count"
                aria-label={t(lang, `${selected.length} findings in the decision brief`, `${selected.length} 条发现已写入决策简报`)}
              >
                {selected.length}
              </span>
            )}
            {meta[stage.id] && <small>{meta[stage.id]}</small>}
          </a>
        ))}
      </div>

      <a className="workspace-next-step" href={next[active].href} data-workspace-next>
        {next[active].label}
        <span aria-hidden="true">→</span>
      </a>

      <details className="workspace-bag" data-evidence-bag>
        <summary>
          <span>{t(lang, 'Evidence bag', '证据袋')}</span>
          <strong>{selected.length}</strong>
          <span aria-hidden="true" className="workspace-bag-caret">⌄</span>
        </summary>
        <div className="workspace-bag-panel">
          <p className="micro">{t(lang, 'Selected evidence', '已选证据')}</p>
          {selected.length === 0 ? (
            <p className="workspace-bag-empty">
              {t(
                lang,
                'No findings are selected yet. Use “Add to report” on the Findings stage.',
                '还没有选中的发现。在「发现」阶段点「加入报告」。',
              )}
            </p>
          ) : (
            <ul className="workspace-bag-list">
              {selected.map((insight, index) => {
                const titles = [insight.title.en, insight.title.zh].filter(Boolean);
                const prdSections =
                  prdDraft?.sections.filter((section) =>
                    titles.some((title) => section.body.includes(title)),
                  ) ?? [];
                const prdSelected = prdIds.has(insight.id) || prdSections.length > 0;
                const customRefs = customCases.filter((item) => {
                  if (item.evidenceIds?.includes(insight.id)) return true;
                  const haystack = [
                    item.title,
                    item.prompt,
                    item.sourceDetail ?? '',
                    ...(item.mustContain ?? []),
                  ].join(' ');
                  return titles.some((title) => title.length >= 4 && haystack.includes(title));
                });
                const refs: { href: string; label: string; kind: string }[] = [
                  {
                    href: `#/report?focus=${encodeURIComponent(`report-finding-${insight.id}`)}`,
                    label: t(
                      lang,
                      `Decision brief · section ${String(index + 1).padStart(2, '0')} · ${tx(insight.typeLabel, lang)}`,
                      `决策简报 · 第 ${String(index + 1).padStart(2, '0')} 节 · ${tx(insight.typeLabel, lang)}`,
                    ),
                    kind: 'brief',
                  },
                ];
                if (prdSections.length > 0) {
                  for (const section of prdSections) {
                    refs.push({
                      href: `#/prd?focus=${encodeURIComponent(`prd-section-${section.id}`)}`,
                      label: `PRD · ${section.title}`,
                      kind: 'prd',
                    });
                  }
                } else if (prdSelected) {
                  refs.push({
                    href: '#/prd',
                    label: t(lang, 'PRD · evidence selected, not yet written into a section', 'PRD · 已选证据，尚未写入正文'),
                    kind: 'prd',
                  });
                }
                if (analysis.meta.source === 'sample') {
                  refs.push({
                    href: '#/eval',
                    label: t(lang, 'AI quality · 8 golden tasks use this sample', 'AI 质量 · 8 个黄金任务使用这份样本'),
                    kind: 'eval',
                  });
                }
                for (const item of customRefs) {
                  refs.push({
                    href: `#/eval?focus=${encodeURIComponent(`eval-regression-${item.id}`)}`,
                    label: `${t(lang, 'Regression', '差评回归')} · ${item.title}`,
                    kind: 'feedback',
                  });
                }
                return (
                  <li key={insight.id} className="workspace-bag-item">
                    <details className="workspace-bag-details" data-lineage-id={insight.id}>
                      <summary>
                        <span className="workspace-bag-type">{tx(insight.typeLabel, lang)}</span>
                        <span className="workspace-bag-title">{tx(insight.title, lang)}</span>
                        {prdSelected && (
                          <em title={t(lang, 'Referenced by the PRD', '已被 PRD 引用')}>PRD</em>
                        )}
                        <span className="workspace-bag-refcount" data-lineage-count={refs.length}>
                          {t(lang, `${refs.length} refs`, `${refs.length} 处引用`)}
                        </span>
                      </summary>
                      <div className="workspace-bag-lineage">
                        {refs.map((ref) => (
                          <a
                            key={`${ref.kind}:${ref.href}:${ref.label}`}
                            className={`workspace-bag-ref is-${ref.kind}`}
                            href={ref.href}
                            data-lineage-kind={ref.kind}
                          >
                            {ref.label}
                            <span aria-hidden="true">→</span>
                          </a>
                        ))}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          <a href="#/workbench" className="workspace-bag-link">
            {t(lang, 'Manage evidence →', '管理证据 →')}
          </a>
        </div>
      </details>

      <WorkspaceBackup lang={lang} />
    </nav>
  );
}

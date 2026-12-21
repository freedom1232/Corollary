import { useState } from 'react';
import { copyPlainText } from '../lib/clipboard';
import {
  recordAgentFeedback,
  type AgentFeedbackRating,
} from '../lib/agentFeedback';
import { t, tx, type Lang } from '../lib/i18n';
import type { InsightLike } from '../lib/customQuestions';
import {
  agentModeLabel,
  taskToneLabel,
  type AgentTaskResult,
  type ReportProposal,
  type TaskCard,
} from '../lib/agentTasks';
import AgentReceipts from './AgentReceipts';

export type ProposalState = 'applied' | 'undone';

function taskAsText(result: AgentTaskResult, lang: Lang): string {
  const lines: string[] = [agentModeLabel(result.mode, lang)];
  if (result.verdict) {
    lines.push(
      result.verdict === 'clear'
        ? t(lang, 'Verdict: clear', '结论：通过')
        : t(lang, 'Verdict: needs a look', '结论：需要核对'),
    );
  }
  if (result.intro) lines.push(result.intro);
  for (const card of result.cards) {
    lines.push('');
    lines.push(`${card.eyebrow} · ${taskToneLabel(card.tone, lang)}`);
    lines.push(card.title);
    if (card.body) lines.push(card.body);
    if (card.fix) lines.push(`${t(lang, 'How to fix', '怎么改')}: ${card.fix}`);
    if (card.evidence.length > 0) {
      lines.push(t(lang, 'Evidence:', '依据：'));
      for (const item of card.evidence) lines.push(`- ${item.label}: ${item.value}`);
    }
  }
  for (const proposal of result.proposals) {
    lines.push('');
    lines.push(proposal.label);
    lines.push(proposal.summary);
    for (const change of proposal.changes) {
      const values = [change.before, change.after].filter((value) => value !== undefined);
      lines.push(`${change.label}: ${values.join(' → ')}`);
    }
  }
  return lines.join('\n').trim();
}

function TaskCardView({
  card,
  lang,
  idPrefix,
  onFollowUp,
}: {
  card: TaskCard;
  lang: Lang;
  idPrefix: string;
  onFollowUp: (question: string) => void;
}) {
  return (
    <article
      className={`agent-card agent-card--${card.tone}`}
      data-agent-card
      data-agent-card-id={card.id}
      data-agent-tone={card.tone}
    >
      <div className="agent-card-top">
        <span className="agent-card-eyebrow">{card.eyebrow}</span>
        <span className="agent-card-tone">{taskToneLabel(card.tone, lang)}</span>
      </div>
      <h3 className="agent-card-title">{card.title}</h3>
      {card.body && <p className="agent-card-body">{card.body}</p>}
      {card.fix && (
        <p className="agent-card-fix">
          <span>{t(lang, 'How to fix', '怎么改')}</span>
          {card.fix}
        </p>
      )}
      {card.evidence.length > 0 && (
        <dl className="agent-card-proof" data-agent-proof>
          {card.evidence.map((item, index) => (
            <div key={`${item.label}-${index}`}>
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {card.followUp && (
        <div className="agent-card-actions">
          <button
            type="button"
            className="agent-button agent-card-action"
            data-agent-followup
            aria-label={t(lang, `Follow up: ${card.followUp}`, `接着问：${card.followUp}`)}
            title={card.followUp}
            onClick={() => onFollowUp(card.followUp!)}
          >
            {t(lang, 'Ask this as a follow-up', '接着问这个')}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
      <AgentReceipts
        receipts={card.receipts}
        lang={lang}
        idPrefix={`${idPrefix}-${card.id}`}
      />
    </article>
  );
}

function ProposalView({
  proposal,
  lang,
  state,
  onApply,
  onUndo,
}: {
  proposal: ReportProposal;
  lang: Lang;
  state?: ProposalState;
  onApply: (proposal: ReportProposal) => void;
  onUndo: (proposal: ReportProposal) => void;
}) {
  return (
    <article
      className="agent-proposal"
      data-agent-proposal
      data-agent-proposal-state={state ?? 'idle'}
    >
      <p className="agent-proposal-label">{proposal.label}</p>
      <p className="agent-proposal-summary">{proposal.summary}</p>
      <div className="agent-changes">
        {proposal.changes.map((change, index) => (
          <div className={`agent-change agent-change--${change.kind}`} key={`${change.kind}-${index}`}>
            <span className="agent-change-label">{change.label}</span>
            <div className="agent-change-text">
              {change.before !== undefined && (
                <del className="agent-change-before">{change.before}</del>
              )}
              {change.after !== undefined && (
                <ins className="agent-change-after">{change.after}</ins>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="agent-proposal-actions">
        {state === 'applied' ? (
          <>
            <span className="agent-proposal-state" role="status">
              {t(lang, 'Applied', '已应用')}
            </span>
            <button
              type="button"
              className="agent-button"
              data-agent-undo
              onClick={() => onUndo(proposal)}
            >
              {t(lang, 'Undo', '撤销')}
            </button>
          </>
        ) : state === 'undone' ? (
          <span className="agent-proposal-state" role="status">
            {t(lang, 'Undone', '已撤销')}
          </span>
        ) : (
          <button
            type="button"
            className="agent-button agent-button--primary"
            data-agent-apply
            onClick={() => onApply(proposal)}
          >
            {t(lang, 'Apply to report', '应用到报告')}
          </button>
        )}
      </div>
      <AgentReceipts
        receipts={proposal.receipts}
        lang={lang}
        idPrefix={`${proposal.id}`}
      />
    </article>
  );
}

export default function AgentTaskView({
  result,
  lang,
  fallbackText,
  proposalStates,
  onApply,
  onUndo,
  onFollowUp,
  onRefresh,
  onOpenQuality,
  onFeedbackRecorded,
  sourcePrompt,
  insights,
}: {
  result: AgentTaskResult;
  lang: Lang;
  fallbackText: string;
  proposalStates: Record<string, ProposalState>;
  onApply: (proposal: ReportProposal) => void;
  onUndo: (proposal: ReportProposal) => void;
  onFollowUp: (question: string) => void;
  onRefresh: () => void;
  onOpenQuality: () => void;
  onFeedbackRecorded: () => void;
  sourcePrompt?: string;
  insights?: InsightLike[];
}) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [rating, setRating] = useState<AgentFeedbackRating | null>(null);
  const copyResult = async () => {
    const ok = await copyPlainText(taskAsText(result, lang));
    setCopyState(ok ? 'copied' : 'error');
    if (ok) {
      recordAgentFeedback({
        kind: 'copy',
        mode: result.mode,
        channel: result.channel,
      });
    }
  };
  const refreshResult = () => {
    recordAgentFeedback({
      kind: 'regenerate',
      mode: result.mode,
      channel: result.channel,
    });
    onRefresh();
  };
  const rateResult = (value: AgentFeedbackRating) => {
    setRating(value);
    const resultText = taskAsText(result, lang);
    const citedInsightIds = (insights ?? [])
      .filter((insight) => {
        const terms = [
          insight.title.en,
          insight.title.zh,
          ...insight.evidence.flatMap((item) => [item.value.en, item.value.zh]),
        ].filter(Boolean);
        return terms.some((term) => term.length >= 2 && resultText.includes(term));
      })
      .map((insight) => insight.id);
    recordAgentFeedback({
      kind: 'rating',
      mode: result.mode,
      channel: result.channel,
      rating: value,
      detail: taskAsText(result, lang).replace(/\s+/g, ' ').slice(0, 180),
      sourcePrompt: sourcePrompt?.trim() || undefined,
      sourceEvidenceIds: citedInsightIds.length ? citedInsightIds : undefined,
    });
    onFeedbackRecorded();
  };
  const ratingOptions: { value: AgentFeedbackRating; label: string }[] = [
    { value: 'useful', label: t(lang, 'Useful', '有用') },
    { value: 'insufficient', label: t(lang, 'Not enough evidence', '证据不足') },
    { value: 'vague', label: t(lang, 'Too vague', '不具体') },
    { value: 'irrelevant', label: t(lang, 'Not relevant', '不相关') },
  ];
  return (
    <div
      className={`agent-task agent-task--${result.mode}`}
      data-agent-task={result.mode}
      data-agent-channel={result.channel}
    >
      <div className="agent-task-tools">
        <button
          type="button"
          className="agent-task-tool"
          data-agent-refresh
          onClick={refreshResult}
        >
          {t(lang, 'Regenerate', '重新生成')}
        </button>
        <button
          type="button"
          className="agent-task-tool"
          data-agent-copy
          data-copy-state={copyState}
          onClick={() => void copyResult()}
        >
          {copyState === 'copied'
            ? t(lang, 'Copied', '已复制')
            : copyState === 'error'
              ? t(lang, 'Copy failed', '复制失败')
              : t(lang, 'Copy result', '复制结果')}
        </button>
      </div>
      {result.intro && <p className="agent-task-intro">{result.intro}</p>}
      {fallbackText && (
        <p
          className="agent-fallback"
          data-agent-fallback={result.fallbackReason ?? 'error'}
        >
          {fallbackText}
        </p>
      )}
      {result.verdict && (
        <p className={`agent-verdict agent-verdict--${result.verdict}`} data-agent-verdict={result.verdict}>
          {result.verdict === 'clear'
            ? t(lang, 'No overclaim found', '未发现越界表述')
            : t(lang, 'Needs a look', '有需要核对的地方')}
        </p>
      )}
      {result.cards.length > 0 && (
        <div className="agent-cards">
          {result.cards.map((card) => (
            <TaskCardView
              key={card.id}
              card={card}
              lang={lang}
              idPrefix={result.mode}
              onFollowUp={onFollowUp}
            />
          ))}
        </div>
      )}
      {result.proposals.length > 0 && (
        <div className="agent-proposals">
          {result.proposals.map((proposal) => (
            <ProposalView
              key={proposal.id}
              proposal={proposal}
              lang={lang}
              state={proposalStates[proposal.id]}
              onApply={onApply}
              onUndo={onUndo}
            />
          ))}
        </div>
      )}
      {result.cards.length === 0 && result.proposals.length === 0 && result.verdict === undefined && (
        <AgentReceipts receipts={result.receipts} lang={lang} idPrefix={result.mode} />
      )}
      <div className="agent-feedback" data-agent-feedback>
        <span className="agent-feedback-label">
          {t(lang, 'Was this result useful?', '这条结果有用吗？')}
        </span>
        <div
          className="agent-feedback-options"
          role="group"
          aria-label={t(lang, 'Rate this result', '评价这条结果')}
        >
          {ratingOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`agent-feedback-option${rating === option.value ? ' is-selected' : ''}`}
              data-agent-rate={option.value}
              aria-pressed={rating === option.value}
              onClick={() => rateResult(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        {rating && (
          <span className="agent-feedback-note" role="status">
            {t(lang, 'Saved locally. It never leaves this browser.', '已保存在本机，不会上传。')}
            {rating !== 'useful' && (
              <>
                {' '}
                <a href="#/eval" className="agent-feedback-link" onClick={onOpenQuality}>
                  {t(lang, 'Review it in AI quality →', '去 AI 质量复核 →')}
                </a>
              </>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

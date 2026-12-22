import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
} from 'react';
import { CaretDown, GearSix, PaperPlaneRight, X } from '@phosphor-icons/react';
import {
  agentProviders,
  AgentError,
  askAgent,
  clearAgentSettings,
  loadAgentSettings,
  saveAgentSettings,
  type AgentSettings,
} from '../lib/agent';
import { t, tx, type Lang } from '../lib/i18n';
import { suggestedQuestions, type AgentAnswer } from '../lib/rule-agent';
import RotatingText from './bits/RotatingText';
import type { ToolContext } from '../lib/tools';
import type { Route } from '../lib/useHashRoute';
import type { CustomInsight } from '../lib/customQuestions';
import { getReportBridge } from '../lib/reportBridge';
import { loadAgentFeedback, recordAgentFeedback } from '../lib/agentFeedback';
import { loadEvalRuns } from '../lib/eval-lab';
import {
  agentModeIntro,
  agentModeLabel,
  runAgentTask,
  type AgentMode,
  type AgentTaskResult,
  type AgentTaskState,
  type ReportPatch,
  type ReportProposal,
  type TaskMode,
} from '../lib/agentTasks';
import AgentReceipts from './AgentReceipts';
import AgentTaskView, { type ProposalState } from './AgentTaskView';
import '../styles/agent.css';

type ChatEntry =
  | { id: number; role: 'user'; text: string }
  | { id: number; role: 'assistant'; answer: AgentAnswer }
  | { id: number; role: 'task'; result: AgentTaskResult; sourcePrompt?: string };

type AgentDrawerProps = {
  open: boolean;
  onClose: () => void;
  ctx: ToolContext;
  lang: Lang;
  route: Route;
  adopted: Set<string>;
  setAdopted: Dispatch<SetStateAction<Set<string>>>;
  customInsights: CustomInsight[];
  reportCopy: ToolContext['analysis']['reportCopy'];
};

const AGENT_MODES: AgentMode[] = ['ask', 'suggest', 'report', 'review', 'plan'];

type AgentThread = {
  messages: ChatEntry[];
  proposalStates: Record<string, ProposalState>;
  applyNote: string;
  /** The user's refinement for the current structured result; '' is the default run. */
  instruction: string;
  /** Data/report snapshot the result was computed from. Empty for ask chat. */
  sourceKey: string;
};

function emptyThread(): AgentThread {
  return { messages: [], proposalStates: {}, applyNote: '', instruction: '', sourceKey: '' };
}

function emptyThreads(): Record<AgentMode, AgentThread> {
  return {
    ask: emptyThread(),
    suggest: emptyThread(),
    report: emptyThread(),
    review: emptyThread(),
    plan: emptyThread(),
  };
}

const FOCUSABLE =
  'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function fallbackNote(
  answer: Pick<AgentAnswer, 'fallbackReason' | 'fallbackDetail'>,
  lang: Lang,
): string {
  if (answer.fallbackReason === 'error') {
    const reason = answer.fallbackDetail?.trim();
    return reason
      ? t(
          lang,
          `The model call failed (${reason}) — answered with the local rule mode.`,
          `模型调用失败（${reason}），已用本地规则模式回答。`,
        )
      : t(
          lang,
          'The model call failed — answered with the local rule mode.',
          '模型调用失败，已用本地规则模式回答。',
        );
  }
  if (answer.fallbackReason === 'no-key') {
    return t(
      lang,
      'No key configured — answered with the local rule mode.',
      '未配置 Key，已用本地规则模式回答。',
    );
  }
  return '';
}

export default function AgentDrawer({
  open,
  onClose,
  ctx,
  lang,
  route,
  adopted,
  setAdopted,
  customInsights,
  reportCopy,
}: AgentDrawerProps) {
  const [agentMode, setAgentMode] = useState<AgentMode>('ask');
  const [threads, setThreads] = useState<Record<AgentMode, AgentThread>>(emptyThreads);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<AgentSettings>(() => loadAgentSettings());
  const [draft, setDraft] = useState<AgentSettings>(settings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedNote, setSavedNote] = useState('');
  const [qualityVersion, setQualityVersion] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const idRef = useRef(0);

  const { messages, proposalStates, applyNote } = threads[agentMode];

  const patchThread = (
    mode: AgentMode,
    patch: Partial<AgentThread> | ((thread: AgentThread) => Partial<AgentThread>),
  ) => {
    setThreads((previous) => {
      const current = previous[mode];
      return {
        ...previous,
        [mode]: { ...current, ...(typeof patch === 'function' ? patch(current) : patch) },
      };
    });
  };

  const updateThreadMessages = (
    mode: AgentMode,
    updater: ChatEntry[] | ((previous: ChatEntry[]) => ChatEntry[]),
  ) => {
    setThreads((previous) => {
      const current = previous[mode];
      const nextMessages =
        typeof updater === 'function' ? updater(current.messages) : updater;
      return { ...previous, [mode]: { ...current, messages: nextMessages } };
    });
  };

  const provider = agentProviders.find((item) => item.id === settings.provider) ?? agentProviders[0];
  const modelReady = !provider.keyRequired || settings.apiKey.trim() !== '';
  const modelName = settings.model.trim() || provider.defaultModel;
  const channel = modelReady ? 'model' : 'rule';
  const badge = modelReady
    ? t(lang, `Model · ${modelName}`, `模型 · ${modelName}`)
    : t(lang, 'Rule mode · no key', '规则模式 · 未配置 Key');
  const evalRuns = loadEvalRuns();
  const latestRuleRun = evalRuns.find((run) => run.channel === 'rule');
  const latestModelRun = evalRuns.find((run) => run.channel === 'model');
  const pendingNegatives = loadAgentFeedback().filter(
    (event) => event.kind === 'rating' && event.rating && event.rating !== 'useful' && !event.reviewed,
  ).length;

  // Opening moves focus into the drawer; closing cancels any in-flight call
  // and hands focus back to the button that opened it.
  useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement ? active : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() =>
      panelRef.current?.focus({ preventScroll: true }),
    );
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      controllerRef.current?.abort();
      openerRef.current?.focus({ preventScroll: true });
    };
  }, [open]);

  // A clicked Apply / Undo button can be replaced by a status span, so keep
  // Escape working even if focus momentarily falls back to the document.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeRef.current();
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (!list) return;
    // Chat follows the latest answer. Task results are a short report-like
    // sheet, so keep the prompt and first card in view instead of jumping to
    // the bottom card.
    list.scrollTop = agentMode === 'ask' ? list.scrollHeight : 0;
  }, [agentMode, open, messages, busy]);

  const send = async (
    preset?: string,
    historyOverride?: { role: 'user' | 'assistant'; text: string }[],
  ) => {
    const question = (preset ?? input).trim();
    if (!question || busy) return;
    let history: { role: 'user' | 'assistant'; text: string }[];
    if (historyOverride) {
      history = historyOverride;
    } else {
      history = [];
      for (const entry of messages) {
        if (entry.role === 'user') history.push({ role: 'user', text: entry.text });
        else if (entry.role === 'assistant') {
          history.push({ role: 'assistant', text: entry.answer.text });
        }
      }
    }
    idRef.current += 1;
    updateThreadMessages('ask', (previous) => [
      ...previous,
      { id: idRef.current, role: 'user' as const, text: question },
    ]);
    setInput('');
    setBusy(true);
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const answer = await askAgent(question, ctx, settings, history, controller.signal);
      if (controller.signal.aborted) return;
      idRef.current += 1;
      updateThreadMessages('ask', (previous) => [
        ...previous,
        { id: idRef.current, role: 'assistant' as const, answer },
      ]);
    } catch (error) {
      // askAgent only throws when the caller aborts; the question stays in the list.
      if (!(error instanceof AgentError && error.code === 'aborted')) {
        // Nothing else is expected here: every other failure already fell back to rules.
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setBusy(false);
        inputRef.current?.focus();
      }
    }
  };

  const buildTaskState = (): AgentTaskState => {
    const bridge = getReportBridge();
    const draft = bridge?.getDraft();
    const all = [...ctx.analysis.insights, ...customInsights];
    return {
      ctx,
      lang,
      analysis: ctx.analysis,
      all,
      selected: all.filter((insight) => adopted.has(insight.id)),
      reportTitle: draft?.title || tx(reportCopy.title, lang),
      reportStandfirst: draft?.standfirst || tx(reportCopy.standfirst, lang),
      reportAutoTitle: tx(reportCopy.title, lang),
      reportAutoStandfirst: tx(reportCopy.standfirst, lang),
      reportEditable: Boolean(draft),
    };
  };

  const taskSignature = (state: AgentTaskState) =>
    JSON.stringify({
      lang,
      selected: state.selected.map((insight) => insight.id),
      all: state.all.map((insight) => [
        insight.id,
        tx(insight.title, lang),
        tx(insight.summary, lang),
        tx(insight.caveat, lang),
        tx(insight.action, lang),
        ...insight.evidence.flatMap((item) => [tx(item.label, lang), tx(item.value, lang)]),
      ]),
      report: [
        state.reportTitle,
        state.reportStandfirst,
        state.reportAutoTitle,
        state.reportAutoStandfirst,
        state.reportEditable,
      ],
    });

  const currentTaskSignature = () => taskSignature(buildTaskState());

  const runTask = async (taskMode: TaskMode, instruction = '') => {
    const controller = new AbortController();
    controllerRef.current?.abort();
    controllerRef.current = controller;
    setBusy(true);
    const trimmed = instruction.trim();
    const taskState = buildTaskState();
    const sourceKey = taskSignature(taskState);
    let userMessage: ChatEntry | null = null;
    if (trimmed) {
      idRef.current += 1;
      userMessage = { id: idRef.current, role: 'user', text: trimmed };
    }
    patchThread(taskMode, {
      messages: userMessage ? [userMessage] : [],
      proposalStates: {},
      applyNote: '',
      instruction: trimmed,
      sourceKey,
    });
    try {
      const result = await runAgentTask(
        taskMode,
        taskState,
        settings,
        trimmed,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      idRef.current += 1;
      const taskId = idRef.current;
      updateThreadMessages(taskMode, (previous) => [
        ...previous,
        { id: taskId, role: 'task' as const, result, sourcePrompt: trimmed },
      ]);
    } catch (error) {
      if (error instanceof AgentError && error.code === 'aborted') return;
      idRef.current += 1;
      updateThreadMessages(taskMode, (previous) => [
        ...previous,
        {
          id: idRef.current,
          role: 'task',
          result: {
            mode: taskMode,
            channel: 'rule',
            fallbackReason: 'error',
            fallbackDetail: error instanceof Error ? error.message : undefined,
            intro: t(lang, 'The request could not be completed. Try again.', '这次没有完成，请再试一次。'),
            cards: [],
            proposals: [],
            receipts: [],
          },
          sourcePrompt: trimmed,
        },
      ]);
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setBusy(false);
        inputRef.current?.focus();
      }
    }
  };

  // Reopening the drawer is also a new look at the live report: keep a cached
  // sheet only while the data and report wording it was computed from match.
  // If there is no sheet (for example after arriving on the report page from
  // the workbench guidance), start the task now.
  useEffect(() => {
    if (!open || busy || agentMode === 'ask') return;
    if (agentMode === 'report' && route !== 'report') return;
    const thread = threads[agentMode];
    if (thread.messages.length === 0) {
      void runTask(agentMode, '');
      return;
    }
    if (thread.sourceKey !== currentTaskSignature()) {
      patchThread(agentMode, emptyThread());
      void runTask(agentMode, '');
    }
    // Only re-validate when the drawer opens; mode switches and applies handle
    // their own invalidation paths above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const switchMode = (nextMode: AgentMode) => {
    if (nextMode === agentMode) return;
    const wasBusy = busy;
    controllerRef.current?.abort();
    setBusy(false);
    if (wasBusy) {
      if (agentMode === 'ask') {
        // Drop an unanswered question when the user leaves mid-request.
        updateThreadMessages('ask', (previous) => {
          const last = previous[previous.length - 1];
          return last?.role === 'user' ? previous.slice(0, -1) : previous;
        });
      } else {
        patchThread(agentMode, emptyThread());
      }
    }
    setAgentMode(nextMode);
    setInput('');
    setSettingsOpen(false);
    if (nextMode === 'ask') return;
    if (nextMode === 'report' && route !== 'report') return;
    const cached = threads[nextMode];
    const fresh = cached.messages.length > 0 && cached.sourceKey === currentTaskSignature();
    if (!fresh) {
      patchThread(nextMode, emptyThread());
      void runTask(nextMode, '');
    }
  };

  const applyReportPatch = (patch: ReportPatch) => {
    if (patch.add?.length || patch.remove?.length) {
      setAdopted((previous) => {
        const next = new Set(previous);
        for (const id of patch.remove ?? []) next.delete(id);
        for (const id of patch.add ?? []) next.add(id);
        return next;
      });
    }
    if (patch.title !== undefined || patch.standfirst !== undefined) {
      getReportBridge()?.applyPatch({
        title: patch.title,
        standfirst: patch.standfirst,
      });
    }
  };

  const applyProposal = (proposal: ReportProposal) => {
    if (
      (proposal.patch.title !== undefined || proposal.patch.standfirst !== undefined) &&
      !getReportBridge()
    ) {
      patchThread(agentMode, {
        applyNote: t(
          lang,
          'Open the report page to apply title or standfirst edits.',
          '请到报告页应用标题或导语修改。',
        ),
      });
      return;
    }
    applyReportPatch(proposal.patch);
    recordAgentFeedback({
      kind: 'apply',
      mode: 'report',
      channel,
      detail: proposal.id,
    });
    patchThread(agentMode, (thread) => ({
      proposalStates: { ...thread.proposalStates, [proposal.id]: 'applied' },
      applyNote: t(lang, 'Applied. You can undo it here.', '已应用，可在这里撤销。'),
    }));
    window.requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
  };

  const undoProposal = (proposal: ReportProposal) => {
    applyReportPatch(proposal.undoPatch);
    recordAgentFeedback({
      kind: 'undo',
      mode: 'report',
      channel,
      detail: proposal.id,
    });
    patchThread(agentMode, (thread) => ({
      proposalStates: { ...thread.proposalStates, [proposal.id]: 'undone' },
      applyNote: t(lang, 'Undone.', '已撤销。'),
    }));
    window.requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
  };

  const followUpFromCard = (question: string) => {
    if (busy) return;
    recordAgentFeedback({
      kind: 'followup',
      mode: agentMode,
      channel,
      detail: question,
    });
    controllerRef.current?.abort();
    setAgentMode('ask');
    patchThread('ask', emptyThread());
    setSettingsOpen(false);
    setInput('');
    void send(question, []);
  };

  const openQuality = () => {
    onClose();
    window.location.hash = '#/eval';
  };

  const onModeTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    );
    if (tabs.length === 0) return;
    const current = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
    let next = current;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
    else next = (current - 1 + tabs.length) % tabs.length;
    const nextMode = tabs[next].dataset.agentTab as AgentMode;
    tabs[next].focus();
    switchMode(nextMode);
  };

  const submitComposer = () => {
    if (busy) return;
    if (agentMode === 'ask') {
      void send();
      return;
    }
    const instruction = input.trim();
    if (!instruction) return;
    setInput('');
    void runTask(agentMode, instruction);
  };

  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (element) => element.offsetParent !== null,
    );
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (!event.shiftKey && (active === last || active === panel)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    }
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submitComposer();
  };

  const patchDraft = (patch: Partial<AgentSettings>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
    setSavedNote('');
  };

  const onProviderChange = (id: string) => {
    const next = agentProviders.find((item) => item.id === id) ?? agentProviders[0];
    setDraft((previous) => ({
      ...previous,
      provider: next.id,
      baseUrl: next.baseUrl,
      model: next.defaultModel,
    }));
    setSavedNote('');
  };

  const applySettings = () => {
    const next: AgentSettings = {
      provider: draft.provider,
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      apiKey: draft.apiKey.trim(),
    };
    saveAgentSettings(next);
    setSettings(next);
    setDraft(next);
    setSavedNote(t(lang, 'Saved in this browser.', '已保存在本机浏览器。'));
  };

  const clearKey = () => {
    const next: AgentSettings = { ...draft, apiKey: '' };
    clearAgentSettings();
    saveAgentSettings(next);
    setDraft(next);
    setSettings(next);
    setSavedNote(t(lang, 'Key cleared — back to rule mode.', '已清除 Key，回到规则模式。'));
  };

  const allTaskInsights = [...ctx.analysis.insights, ...customInsights];
  const missingTaskInsights = allTaskInsights.filter((insight) => !adopted.has(insight.id));
  const reportChips = [
    t(lang, 'Try the main finding as the title', '用主文标题做报告标题'),
    t(lang, 'Tighten the standfirst to one sentence', '把导语收紧成一句'),
    ...(missingTaskInsights.length > 0
      ? [t(lang, 'Add a missing finding back', '把漏掉的发现补进报告')]
      : []),
  ];

  if (!open) return null;

  return (
    <div className="agent-root" data-agent-root data-agent-route={route}>
      <div className="agent-scrim" data-agent-scrim onClick={onClose} aria-hidden="true" />
      <div
        className="agent-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-title"
        ref={panelRef}
        tabIndex={-1}
        onKeyDown={onPanelKeyDown}
      >
        <header className="agent-head">
          <div className="agent-head-titles">
            <h2 id="agent-title" className="agent-title">
              {t(lang, 'Youju Agent assistant', '有据 Agent 助手')}
            </h2>
            <span className="agent-mode" data-agent-mode={channel}>
              {badge}
            </span>
          </div>
          <div className="agent-head-actions">
            <button
              type="button"
              className="agent-icon-button"
              data-agent-settings-toggle
              aria-expanded={settingsOpen}
              aria-controls="agent-settings"
              aria-label={t(lang, 'Assistant settings', '助手设置')}
              onClick={() => setSettingsOpen((value) => !value)}
            >
              <CaretDown
                size={14}
                className={`agent-caret${settingsOpen ? ' is-open' : ''}`}
                aria-hidden="true"
              />
              <GearSix size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="agent-icon-button"
              data-agent-close
              aria-label={t(lang, 'Close assistant', '关闭助手')}
              onClick={onClose}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div
          className="agent-mode-tabs"
          role="tablist"
          aria-label={t(lang, 'Assistant mode', '助手模式')}
          onKeyDown={onModeTabKeyDown}
        >
          {AGENT_MODES.map((item) => (
            <button
              key={item}
              id={`agent-tab-${item}`}
              type="button"
              role="tab"
              className={`agent-mode-tab${agentMode === item ? ' is-active' : ''}`}
              data-agent-tab={item}
              aria-selected={agentMode === item}
              aria-controls="agent-task-panel"
              tabIndex={agentMode === item ? 0 : -1}
              onClick={() => switchMode(item)}
            >
              {agentModeLabel(item, lang)}
            </button>
          ))}
        </div>

        <a
          className="agent-quality"
          href="#/eval"
          data-agent-quality
          data-agent-quality-version={qualityVersion}
          aria-label={t(lang, 'Open AI quality: rule baseline, model evaluation and negative feedback', '打开 AI 质量：规则基线、模型评测与差评复核')}
          onClick={openQuality}
        >
          <span className="agent-quality-title">{t(lang, 'AI quality', 'AI 质量')}</span>
          <span>
            {t(lang, 'Rule', '规则')}{' '}
            <strong>{latestRuleRun ? `${latestRuleRun.passed}/${latestRuleRun.total}` : '—'}</strong>
          </span>
          <span>
            {t(lang, 'Model', '模型')}{' '}
            <strong>{latestModelRun ? `${latestModelRun.passed}/${latestModelRun.total}` : '—'}</strong>
          </span>
          <span data-agent-negative-count={pendingNegatives}>
            {t(lang, 'To review', '待复核')} <strong>{pendingNegatives}</strong>
          </span>
          <span className="agent-quality-open">{t(lang, 'Open →', '打开 →')}</span>
        </a>

        {settingsOpen && (
          <section
            className="agent-settings"
            id="agent-settings"
            data-agent-settings
            aria-label={t(lang, 'Model settings', '模型设置')}
          >
            <p className="agent-settings-note">
              {t(
                lang,
                'The key stays in this browser and is never uploaded anywhere else; requests go straight from your browser to the endpoint you choose. Leave it empty, or if the call fails, answers switch to the local rule mode.',
                'Key 只保存在本机浏览器，不会上传到任何服务器；请求直接从浏览器发往你选择的端点。留空或调用失败时自动使用规则模式。',
              )}
            </p>
            <label className="agent-field">
              <span>{t(lang, 'Provider', '服务商')}</span>
              <select
                data-agent-provider
                value={draft.provider}
                onChange={(event) => onProviderChange(event.target.value)}
              >
                {agentProviders.map((item) => (
                  <option key={item.id} value={item.id}>
                    {lang === 'zh' ? item.labelZh : item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="agent-field">
              <span>Base URL</span>
              <input
                data-agent-base-url
                type="url"
                spellCheck={false}
                autoComplete="off"
                value={draft.baseUrl}
                onChange={(event) => patchDraft({ baseUrl: event.target.value })}
              />
            </label>
            <label className="agent-field">
              <span>{t(lang, 'Model', '模型')}</span>
              <input
                data-agent-model
                type="text"
                spellCheck={false}
                autoComplete="off"
                value={draft.model}
                onChange={(event) => patchDraft({ model: event.target.value })}
              />
            </label>
            <label className="agent-field">
              <span>API Key</span>
              <input
                data-agent-api-key
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={draft.apiKey}
                placeholder={
                  provider.keyRequired
                    ? t(lang, 'Paste your key', '粘贴你的 Key')
                    : t(lang, 'Not needed for local Ollama', '本地 Ollama 可不填')
                }
                onChange={(event) => patchDraft({ apiKey: event.target.value })}
              />
            </label>
            <div className="agent-settings-actions">
              <button
                type="button"
                className="agent-button agent-button--primary"
                data-agent-save
                onClick={applySettings}
              >
                {t(lang, 'Save', '保存')}
              </button>
              <button type="button" className="agent-button" data-agent-clear onClick={clearKey}>
                {t(lang, 'Clear key', '清除 Key')}
              </button>
              {savedNote && (
                <span className="agent-saved" role="status">
                  {savedNote}
                </span>
              )}
            </div>
          </section>
        )}

        <div
          className="agent-messages"
          ref={listRef}
          id="agent-task-panel"
          role="tabpanel"
          aria-labelledby={`agent-tab-${agentMode}`}
          aria-live="polite"
          data-agent-messages
        >
          {messages.length === 0 && agentMode === 'ask' && (
            <div className="agent-empty">
              <p className="agent-empty-title">
                {t(lang, 'Ask the table a question.', '就这张表问一句。')}
              </p>
              <p className="agent-empty-note">
                {t(
                  lang,
                  'Answers come only from the read-only checks already on this page: totals, breakdowns, unusual weeks and the current findings. Nothing leaves the browser unless you configure a model key.',
                  '回答只来自页面上的只读分析：总览、拆分、异常周和已有结论。除非你配置了模型 Key，否则任何内容都不会离开浏览器。',
                )}
              </p>
              <p className="agent-empty-hint">
                <span className="agent-empty-hint-label">{t(lang, 'Try asking', '可以问我')}</span>
                <RotatingText
                  texts={suggestedQuestions(lang)}
                  rotationInterval={2800}
                  highlight
                  effect="slide"
                  className="agent-empty-rotate"
                />
              </p>
              <div className="agent-chips">
                {suggestedQuestions(lang).map((question) => (
                  <button
                    key={question}
                    type="button"
                    className="agent-chip"
                    onClick={() => void send(question)}
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.length === 0 && agentMode !== 'ask' && (
            <div className="agent-empty agent-empty--task">
              <p className="agent-empty-title">{agentModeIntro(agentMode, lang).title}</p>
              {agentMode === 'report' && route !== 'report' ? (
                <>
                  <p className="agent-empty-note">
                    {t(
                      lang,
      'Brief co-writer reads the live title and standfirst on the decision-brief page. Open the decision brief, then reopen the assistant there.',
      '简报协作要读取决策简报页的当前标题和导语。请先去决策简报页，再从右上角打开助手。',
                    )}
                  </p>
                  <a className="agent-chip" href="#/report" onClick={onClose}>
                    {t(lang, 'Open the report', '去报告页')}
                  </a>
                </>
              ) : (
                <>
                  <p className="agent-empty-note">{agentModeIntro(agentMode, lang).note}</p>
                  {agentMode === 'report' && (
                    <div className="agent-chips">
                      {reportChips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          className="agent-chip"
                          onClick={() => void runTask('report', chip)}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {messages.map((entry) => {
            if (entry.role === 'user') {
              return (
                <div
                  key={entry.id}
                  className="agent-msg agent-msg--user"
                  data-agent-message
                  data-agent-role="user"
                >
                  <p>{entry.text}</p>
                </div>
              );
            }
            if (entry.role === 'task') {
              return (
                <div
                  key={entry.id}
                  className="agent-msg agent-msg--assistant agent-msg--task"
                  data-agent-message
                  data-agent-role="assistant"
                >
                  <AgentTaskView
                    result={entry.result}
                    sourcePrompt={entry.sourcePrompt ?? ''}
                    insights={[...ctx.analysis.insights, ...customInsights]}
                    lang={lang}
                    fallbackText={fallbackNote(entry.result, lang)}
                    proposalStates={proposalStates}
                    onApply={applyProposal}
                    onUndo={undoProposal}
                    onFollowUp={followUpFromCard}
                    onOpenQuality={openQuality}
                    onFeedbackRecorded={() => setQualityVersion((value) => value + 1)}
                    onRefresh={() =>
                      void runTask(
                        entry.result.mode,
                        threads[entry.result.mode].instruction,
                      )
                    }
                  />
                </div>
              );
            }
            return (
              <div
                key={entry.id}
                className="agent-msg agent-msg--assistant"
                data-agent-message
                data-agent-role="assistant"
              >
                <p className="agent-answer-text">{entry.answer.text}</p>
                {entry.answer.fallbackReason && (
                  <p
                    className="agent-fallback"
                    data-agent-fallback={entry.answer.fallbackReason}
                  >
                    {fallbackNote(entry.answer, lang)}
                  </p>
                )}
                <AgentReceipts receipts={entry.answer.receipts} lang={lang} idPrefix={`${entry.id}`} />
              </div>
            );
          })}
          {applyNote && (
            <p className="agent-apply-note" role="status">
              {applyNote}
            </p>
          )}
          {busy && (
            <p className="agent-pending" role="status">
              {t(lang, 'Checking the table…', '正在查表…')}
            </p>
          )}
        </div>

        <form
          className="agent-compose"
          onSubmit={(event) => {
            event.preventDefault();
            submitComposer();
          }}
        >
          <textarea
            id="agent-input"
            className="agent-input"
            data-agent-input
            ref={inputRef}
            rows={2}
            value={input}
            aria-label={
              agentMode === 'ask'
                ? t(lang, 'Ask a question about this table', '就这张表问一个问题')
                : t(
                    lang,
                    `Add an instruction for ${agentModeLabel(agentMode, lang).toLowerCase()}`,
                    `给「${agentModeLabel(agentMode, lang)}」补充要求`,
                  )
            }
            placeholder={
              agentMode === 'ask'
                ? t(lang, 'Ask about a week, a channel or a metric…', '问问哪一周、哪个渠道或某个指标…')
                : t(
                    lang,
                    'Add an instruction or refinement…',
                    '补充一个要求，或让它重点看某处…',
                  )
            }
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={onInputKeyDown}
          />
          <button
            type="submit"
            className="agent-send"
            data-agent-send
            disabled={busy || input.trim() === ''}
            aria-busy={busy ? true : undefined}
          >
            <PaperPlaneRight size={16} aria-hidden="true" />
            <span>{busy ? t(lang, 'Querying…', '查询中…') : t(lang, 'Send', '发送')}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

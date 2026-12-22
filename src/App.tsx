import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AgentDrawer from './components/AgentDrawer';
import Configurator from './components/Configurator';
import CaseStudy from './components/CaseStudy';
import EvaluationLab from './components/EvaluationLab';
import Guide from './components/Guide';
import Home from './components/Home';
import Report from './components/Report';
import PrdWorkspace from './components/PrdWorkspace';
import Workbench from './components/Workbench';
import WorkbenchBoundary from './components/WorkbenchBoundary';
import { prefersReducedMotion } from './components/bits/env';
import {
  ENTRY_TRANSITION,
  type EntryTransitionKind,
  type EntryTransitionPhase,
} from './lib/entryTransition';
import { LanguageProvider, t, useLanguage } from './lib/i18n';
import { buildAnalysis, buildReportCopyWithAdopted } from './lib/analysis';
import {
  defaultRequest,
  resolveWindowId,
  type AnalysisRequest,
  type AnomalySensitivity,
  type WindowId,
} from './lib/configurator';
import type { ToolContext } from './lib/tools';
import { sampleDataset, type Dataset } from './lib/dataset';
import {
  buildCustomInsight,
  type CustomInsight,
  type ManualQuestion,
} from './lib/customQuestions';
import {
  clearSavedSession,
  saveSavedSession,
  type SavedSession,
} from './lib/persistence';
import { useHashRoute, type Route } from './lib/useHashRoute';
import { initMotion } from './lib/motion';

function AppRouter({ initialSession }: { initialSession: SavedSession | null }) {
  const route = useHashRoute();
  const configuringSample = route === 'configure' && window.location.hash === '#/configure?sample=1';
  const { lang } = useLanguage();
  const [request, setRequest] = useState<AnalysisRequest>(() =>
    initialSession
      ? {
          ...initialSession.request,
          windowId: resolveWindowId(
            initialSession.dataset.weeks.length,
            initialSession.request.windowId,
          ),
        }
      : defaultRequest,
  );
  const [dataset, setDataset] = useState<Dataset>(
    () => initialSession?.dataset ?? sampleDataset,
  );
  const [customQuestions, setCustomQuestions] = useState<ManualQuestion[]>(
    () => initialSession?.customQuestions ?? [],
  );
  const [adopted, setAdopted] = useState<Set<string>>(() => {
    if (!initialSession) return new Set(defaultRequest.skills);
    const activeSkills = new Set<string>(initialSession.request.skills);
    const allowed = new Set<string>([
      ...activeSkills,
      ...initialSession.customQuestions.map((question) => question.id),
    ]);
    return new Set(initialSession.adopted.filter((id) => allowed.has(id)));
  });
  const [demoPreset, setDemoPreset] = useState(() => !initialSession);
  const [uploadLost, setUploadLost] = useState(() => {
    try {
      return !initialSession && window.localStorage.getItem('corollary:local-upload-exists') === '1';
    } catch {
      return false;
    }
  });
  const [storageFailed, setStorageFailed] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [entryTransition, setEntryTransition] = useState<{
    kind: EntryTransitionKind;
    phase: EntryTransitionPhase;
  } | null>(null);
  const entryTransitionRef = useRef(false);
  const entryTransitionTimers = useRef<number[]>([]);
  // The first render keeps the browser's own focus (deep link / reload); every
  // later route change hands focus to the new page's <main>.
  const routeSettled = useRef(false);
  const analysis = useMemo(
    () =>
      buildAnalysis({
        windowId: request.windowId,
        skills: request.skills,
        dataset,
        anomalySensitivity: request.anomalySensitivity,
      }),
    [dataset, request.windowId, request.skills, request.anomalySensitivity],
  );
  const customInsights = useMemo<CustomInsight[]>(
    () =>
      customQuestions
        .map((question, order) =>
          buildCustomInsight({ question, analysis, dataset, order }),
        )
        .filter((insight): insight is CustomInsight => insight !== null),
    [analysis, customQuestions, dataset],
  );
  const reportCopy = useMemo(
    () => buildReportCopyWithAdopted(analysis, adopted, customInsights),
    [adopted, analysis, customInsights],
  );
  // The assistant reads the same analysis the page shows; `build` lets a tool
  // ask for another compare window or anomaly bar without touching page state.
  const buildAgentAnalysis = useCallback(
    (overrides: { windowId?: WindowId; sensitivity?: AnomalySensitivity }) =>
      buildAnalysis({
        windowId: resolveWindowId(dataset.weeks.length, overrides.windowId ?? request.windowId),
        skills: request.skills,
        dataset,
        anomalySensitivity: overrides.sensitivity ?? request.anomalySensitivity,
      }),
    [dataset, request.windowId, request.skills, request.anomalySensitivity],
  );
  const agentCtx = useMemo<ToolContext>(
    () => ({ dataset, request, analysis, lang, build: buildAgentAnalysis }),
    [dataset, request, analysis, lang, buildAgentAnalysis],
  );
  const openAgent = useCallback(() => setAgentOpen(true), []);
  const closeAgent = useCallback(() => setAgentOpen(false), []);

  const startSample = async (preset: boolean) => {
    const sampleAnalysis = buildAnalysis({
      windowId: defaultRequest.windowId,
      skills: defaultRequest.skills,
      dataset: sampleDataset,
      anomalySensitivity: defaultRequest.anomalySensitivity,
    });
    setRequest(defaultRequest);
    setDataset(sampleDataset);
    setDemoPreset(preset);
    setCustomQuestions([]);
    setAdopted(
      preset ? new Set(sampleAnalysis.insights.map((insight) => insight.id)) : new Set(),
    );
    await clearSavedSession().catch(() => undefined);
    try {
      window.localStorage.removeItem('corollary:local-upload-exists');
    } catch {
      // Storage can be unavailable in private contexts.
    }
    setUploadLost(false);
    window.location.hash = preset ? '#/report' : '#/workbench';
  };

  const startUpload = () => {
    setDemoPreset(false);
    setCustomQuestions([]);
    setAdopted(new Set());
    window.location.hash = '#/configure?upload=1';
  };
  const waitForEntry = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => {
        entryTransitionTimers.current = entryTransitionTimers.current.filter((item) => item !== timer);
        resolve();
      }, ms);
      entryTransitionTimers.current.push(timer);
    });
  const beginEntryTransition = (kind: EntryTransitionKind, action: () => void | Promise<void>) => {
    if (entryTransitionRef.current) return;
    if (prefersReducedMotion()) {
      void action();
      return;
    }
    entryTransitionRef.current = true;
    setEntryTransition({ kind, phase: 'covering' });
    void (async () => {
      await waitForEntry(ENTRY_TRANSITION.coverMs);
      // The destination mounts under the full-screen gate at the cover point.
      setEntryTransition({ kind, phase: 'holding' });
      try {
        await action();
      } catch {
        // Destination state owners report their own errors; still complete the reveal.
      }
      await waitForEntry(ENTRY_TRANSITION.holdMs);
      setEntryTransition({ kind, phase: 'revealing' });
      await waitForEntry(ENTRY_TRANSITION.revealMs);
      setEntryTransition(null);
      entryTransitionRef.current = false;
      entryTransitionTimers.current = [];
    })();
  };

  const finishConfigurator = async (next: AnalysisRequest, nextDataset: Dataset) => {
    const nextRequest: AnalysisRequest = {
      ...next,
      windowId: resolveWindowId(nextDataset.weeks.length, next.windowId),
    };
    const nextAdopted = new Set<string>();
    for (const skill of next.skills) {
      if (!configuringSample && (adopted.has(skill) || !request.skills.includes(skill))) {
        nextAdopted.add(skill);
      }
    }
    // Validate the new analysis before touching storage or replacing the current result.
    buildAnalysis({
      windowId: nextRequest.windowId,
      skills: nextRequest.skills,
      dataset: nextDataset,
      anomalySensitivity: nextRequest.anomalySensitivity,
    });
    if (nextDataset.source === 'upload') {
      try {
        await saveSavedSession({
          version: 1,
          dataset: nextDataset,
          request: nextRequest,
          adopted: [...nextAdopted],
          customQuestions: [],
        });
        setStorageFailed(false);
      } catch {
        // The upload still works for this tab, but the reload will not restore it.
        setStorageFailed(true);
      }
      try {
        window.localStorage.setItem('corollary:local-upload-exists', '1');
      } catch {
        // The active upload still remains in memory for this tab.
      }
      setUploadLost(false);
    } else {
      await clearSavedSession().catch(() => undefined);
      try {
        window.localStorage.removeItem('corollary:local-upload-exists');
      } catch {
        // Storage can be unavailable in private contexts.
      }
      setStorageFailed(false);
      setUploadLost(false);
    }
    setAdopted(nextAdopted);
    setCustomQuestions([]);
    setDemoPreset(false);
    setRequest(nextRequest);
    setDataset(nextDataset);
    window.location.hash = '#/workbench';
  };

  useEffect(() => {
    document.documentElement.dataset.route = route;
    setAgentOpen(false);
  }, [route]);

  useEffect(() => {
    const cleanup = initMotion();
    return cleanup;
  }, [route]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (!routeSettled.current) {
      routeSettled.current = true;
    } else {
      window.requestAnimationFrame(() => {
        document.getElementById('main-content')?.focus({ preventScroll: true });
      });
    }
    if (route !== 'home') return;
    const target = window.sessionStorage.getItem('corollary:scroll-after-route');
    if (!target) return;
    window.sessionStorage.removeItem('corollary:scroll-after-route');
    window.requestAnimationFrame(() => {
      document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' });
    });
  }, [route]);

  useEffect(() => {
    if (dataset.source !== 'upload') return;
    void saveSavedSession({
      version: 1,
      dataset,
      request,
      adopted: [...adopted],
      customQuestions,
    })
      .then(() => setStorageFailed(false))
      .catch(() => setStorageFailed(true));
  }, [adopted, customQuestions, dataset, request]);

  const storageNotice: 'lost' | 'unsaved' | null = storageFailed
    ? 'unsaved'
    : uploadLost && dataset.source !== 'upload'
      ? 'lost'
      : null;

  useEffect(() => {
    const titles: Record<Route, { en: string; zh: string }> = {
      home: {
        en: 'Youju Agent — Every conclusion has a receipt.',
        zh: '有据 Agent — 每个结论，都有据可查。',
      },
      configure: {
        en: 'Youju Agent — Set up the analysis',
        zh: '有据 Agent — 配置分析',
      },
      workbench: { en: 'Youju Agent — Workbench', zh: '有据 Agent — 工作台' },
      report: { en: 'Youju Agent — Decision brief', zh: '有据 Agent — 决策简报' },
      guide: { en: 'Youju Agent — How to use', zh: '有据 Agent — 使用指南' },
      'case-study': { en: 'Youju Agent — Product case', zh: '有据 Agent — 产品案例' },
      eval: { en: 'Youju Agent — AI evaluation', zh: '有据 Agent — AI 评测' },
      prd: { en: 'Youju Agent — AI feature PRD', zh: '有据 Agent — AI 功能 PRD' },
    };
    document.title = titles[route][lang];
  }, [route, lang]);

  useEffect(
    () => () => {
      entryTransitionTimers.current.forEach((timer) => window.clearTimeout(timer));
      entryTransitionTimers.current = [];
    },
    [],
  );

  const entryTransitionCopy =
    entryTransition?.kind === 'sample'
      ? {
          title: t(lang, 'Preparing the sample workbench…', '正在打开样例工作台…'),
          detail: t(lang, 'Sample data ready · 12 weeks · 768 rows · 5 candidate findings', '样例数据已准备好 · 12 周 · 768 行 · 5 条候选发现'),
        }
      : entryTransition?.kind === 'prefilled'
        ? {
            title: t(lang, 'Opening the prefilled decision brief…', '正在打开决策简报…'),
            detail: t(lang, 'Sample evidence ready · 5 findings already written', '样例已载入 · 5 条发现已写入'),
          }
        : entryTransition?.kind === 'upload'
          ? {
              title: t(lang, 'Opening the data setup…', '正在打开数据配置…'),
              detail: t(lang, 'Next: upload a CSV or check the required columns', '下一步：上传 CSV 或核对所需字段'),
            }
          : null;

  return (
    <>
      <div
        className="app-shell"
        inert={agentOpen ? true : undefined}
        aria-hidden={agentOpen ? true : undefined}
      >
        <div className="ambient" aria-hidden="true">
          <span className="ambient-orb ambient-orb--lime" />
          <span className="ambient-orb ambient-orb--sand" />
          <span className="ambient-orb ambient-orb--sage" />
        </div>
        <a className="skip-link" href="#main-content">
          {t(lang, 'Skip to content', '跳到主要内容')}
        </a>
        {route === 'home' && (
          <Home
            onStartSample={() => beginEntryTransition('sample', () => startSample(false))}
            onStartPrefilled={() => beginEntryTransition('prefilled', () => startSample(true))}
            onStartUpload={() => beginEntryTransition('upload', startUpload)}
            entryTransitionKind={entryTransition?.kind ?? null}
          />
        )}
        {route === 'configure' && (
          <Configurator
            initialRequest={configuringSample ? defaultRequest : request}
            initialDataset={configuringSample ? sampleDataset : dataset}
            onFinish={finishConfigurator}
            uploadLost={!configuringSample && uploadLost}
          />
        )}
        {route === 'workbench' && (
          <WorkbenchBoundary>
            <Workbench
            adopted={adopted}
            setAdopted={setAdopted}
            request={request}
            analysis={analysis}
            reportCopy={reportCopy}
            presetSelection={demoPreset}
            onSelectionTouched={() => setDemoPreset(false)}
            onOpenAgent={openAgent}
            dataset={dataset}
            storageNotice={storageNotice}
            customQuestions={customQuestions}
            setCustomQuestions={setCustomQuestions}
            customInsights={customInsights}
            />
          </WorkbenchBoundary>
        )}
        {route === 'report' && (
          <Report
            adopted={adopted}
            request={request}
            analysis={analysis}
            reportCopy={reportCopy}
            presetSelection={demoPreset}
            onOpenAgent={openAgent}
            storageNotice={storageNotice}
            customInsights={customInsights}
          />
        )}
        {route === 'guide' && <Guide />}
        {route === 'case-study' && <CaseStudy />}
        {route === 'eval' && (
          <EvaluationLab
            analysis={analysis}
            adopted={adopted}
            customInsights={customInsights}
          />
        )}
        {route === 'prd' && (
          <PrdWorkspace
            analysis={analysis}
            ctx={agentCtx}
            adopted={adopted}
            customInsights={customInsights}
          />
        )}
      </div>
      {entryTransition && entryTransitionCopy && (
        <div
          className="home-transition"
          data-entry-transition={entryTransition.kind}
          data-entry-transition-phase={entryTransition.phase}
          role="status"
          aria-live="polite"
        >
          <div className="home-transition-card">
            <p className="home-transition-title">{entryTransitionCopy.title}</p>
            <p className="home-transition-detail">{entryTransitionCopy.detail}</p>
          </div>
        </div>
      )}
      <AgentDrawer
        open={agentOpen}
        onClose={closeAgent}
        ctx={agentCtx}
        lang={lang}
        route={route}
        adopted={adopted}
        setAdopted={setAdopted}
        customInsights={customInsights}
        reportCopy={reportCopy}
      />
    </>
  );
}

export default function App({ initialSession = null }: { initialSession?: SavedSession | null }) {
  return (
    <LanguageProvider>
      <AppRouter initialSession={initialSession} />
    </LanguageProvider>
  );
}

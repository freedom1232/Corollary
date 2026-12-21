export type AgentFeedbackKind =
  | 'copy'
  | 'regenerate'
  | 'followup'
  | 'apply'
  | 'undo'
  | 'rating';

export type AgentFeedbackRating = 'useful' | 'insufficient' | 'vague' | 'irrelevant';

export type AgentFeedbackEvent = {
  id: string;
  at: string;
  kind: AgentFeedbackKind;
  mode?: string;
  channel?: string;
  rating?: AgentFeedbackRating;
  detail?: string;
  /** The user question or task instruction that produced the rated result. */
  sourcePrompt?: string;
  /** Insight ids whose title or evidence value appeared in the rated result. */
  sourceEvidenceIds?: string[];
  /** Negative ratings can be triaged from the AI quality lab. */
  reviewed?: boolean;
};

const FEEDBACK_KEY = 'corollary:agent-feedback';
const MAX_EVENTS = 200;

export function loadAgentFeedback(): AgentFeedbackEvent[] {
  try {
    const raw = window.localStorage.getItem(FEEDBACK_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AgentFeedbackEvent =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as { id?: unknown }).id === 'string' &&
        typeof (item as { at?: unknown }).at === 'string' &&
        typeof (item as { kind?: unknown }).kind === 'string',
    );
  } catch {
    return [];
  }
}

function saveFeedback(events: AgentFeedbackEvent[]) {
  try {
    window.localStorage.setItem(FEEDBACK_KEY, JSON.stringify(events.slice(0, MAX_EVENTS)));
  } catch {
    // Feedback is a prototype convenience; the current screen still works.
  }
}

export function recordAgentFeedback(event: Omit<AgentFeedbackEvent, 'id' | 'at'>) {
  const entry: AgentFeedbackEvent = {
    ...event,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
  };
  const next = [entry, ...loadAgentFeedback()].slice(0, MAX_EVENTS);
  saveFeedback(next);
  return entry;
}

export function clearAgentFeedback() {
  try {
    window.localStorage.removeItem(FEEDBACK_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function exportAgentFeedback() {
  return JSON.stringify(loadAgentFeedback(), null, 2);
}

export function setAgentFeedbackReviewed(id: string, reviewed: boolean) {
  const next = loadAgentFeedback().map((event) =>
    event.id === id ? { ...event, reviewed } : event,
  );
  saveFeedback(next);
  return next;
}

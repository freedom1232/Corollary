import { answerWithRules, type AgentAnswer } from './rule-agent';
import { runTool, toolDefinitions, type ToolContext, type ToolReceipt } from './tools';

export type AgentProviderId =
  | 'zhipu'
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'ollama'
  | 'custom';

export type AgentProvider = {
  id: AgentProviderId;
  label: string;
  labelZh: string;
  baseUrl: string;
  defaultModel: string;
  keyRequired: boolean;
};

export type AgentSettings = {
  provider: AgentProviderId;
  baseUrl: string;
  model: string;
  apiKey: string;
};

export type AgentErrorCode =
  | 'no-key'
  | 'http'
  | 'network'
  | 'timeout'
  | 'bad-response'
  | 'aborted';

export class AgentError extends Error {
  code: AgentErrorCode;

  constructor(code: AgentErrorCode, message: string) {
    super(message);
    this.name = 'AgentError';
    this.code = code;
  }
}

/**
 * Presets only carry defaults: base URL and model stay editable in the
 * drawer, and the request always goes straight from the browser to the
 * chosen OpenAI-compatible endpoint.
 */
export const agentProviders: AgentProvider[] = [
  {
    id: 'zhipu',
    label: 'Zhipu GLM',
    labelZh: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    keyRequired: true,
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    labelZh: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    keyRequired: true,
  },
  {
    id: 'groq',
    label: 'Groq',
    labelZh: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    keyRequired: true,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    labelZh: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    keyRequired: true,
  },
  {
    id: 'ollama',
    label: 'Ollama (local)',
    labelZh: 'Ollama（本地）',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:7b',
    keyRequired: false,
  },
  {
    id: 'custom',
    label: 'Custom (OpenAI-compatible)',
    labelZh: '自定义（OpenAI 兼容）',
    baseUrl: '',
    defaultModel: '',
    keyRequired: true,
  },
];

const STORAGE_KEY = 'corollary:agent-settings';
const TIMEOUT_MS = 25_000;
const MAX_TOOL_ROUNDS = 4;
const MAX_HISTORY = 6;

export const defaultAgentSettings: AgentSettings = {
  provider: 'zhipu',
  baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  model: 'glm-4-flash',
  apiKey: '',
};

function providerOf(id: AgentProviderId): AgentProvider {
  return agentProviders.find((item) => item.id === id) ?? agentProviders[0];
}

export function loadAgentSettings(): AgentSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...defaultAgentSettings };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...defaultAgentSettings };
    }
    const record = parsed as Record<string, unknown>;
    const provider = agentProviders.find((item) => item.id === record.provider);
    if (!provider) return { ...defaultAgentSettings };
    const baseUrl =
      typeof record.baseUrl === 'string' && record.baseUrl.trim()
        ? record.baseUrl.trim()
        : provider.baseUrl;
    const model =
      typeof record.model === 'string' && record.model.trim()
        ? record.model.trim()
        : provider.defaultModel;
    const apiKey = typeof record.apiKey === 'string' ? record.apiKey : '';
    return { provider: provider.id, baseUrl, model, apiKey };
  } catch {
    return { ...defaultAgentSettings };
  }
}

export function saveAgentSettings(settings: AgentSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable (private mode, quota); the session still works in memory.
  }
}

export function clearAgentSettings() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

type ToolCall = {
  id: string;
  type?: string;
  function: { name: string; arguments?: string };
};

type WireMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

function systemPrompt(lang: ToolContext['lang']): string {
  return [
    'You are the in-page assistant of Youju Agent, a read-only analytics workbench.',
    'Answer only from data returned by the tools; never invent, estimate or round up a number.',
    'When a tool returns a threshold or a bar, state it. Keep the answer to one or two short sentences, with units.',
    'You cannot change data, settings or the report — only read the analysis.',
    `Reply in ${lang === 'zh' ? 'Simplified Chinese' : 'English'}.`,
  ].join(' ');
}

function extractMessage(json: unknown): { content: string | null; tool_calls: ToolCall[] } {
  if (!json || typeof json !== 'object') {
    throw new AgentError('bad-response', 'The endpoint returned an empty response.');
  }
  const choices = (json as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new AgentError('bad-response', 'The response has no choices.');
  }
  const message = (choices[0] as { message?: unknown } | null)?.message;
  if (!message || typeof message !== 'object') {
    throw new AgentError('bad-response', 'The response has no message.');
  }
  const record = message as { content?: unknown; tool_calls?: unknown };
  const toolCalls: ToolCall[] = Array.isArray(record.tool_calls)
    ? (record.tool_calls as ToolCall[]).filter(
        (call) =>
          call !== null &&
          typeof call === 'object' &&
          typeof call.id === 'string' &&
          call.function !== null &&
          typeof call.function === 'object' &&
          typeof call.function.name === 'string',
      )
    : [];
  return { content: typeof record.content === 'string' ? record.content : null, tool_calls: toolCalls };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch (error) {
    // Let the outer catch classify an aborted / timed-out body read.
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new AgentError('bad-response', 'The response is not JSON.');
  }
}

function requestBaseUrl(settings: AgentSettings) {
  const baseUrl = settings.baseUrl.trim().replace(/\/+$/, '');
  // Zhipu does not send browser CORS headers. In the local app, send this
  // provider through the same-origin /zhipu-api bridge (Vite dev / local
  // preview server) instead of exposing the key to a third-party proxy.
  if (
    settings.provider === 'zhipu' &&
    baseUrl === 'https://open.bigmodel.cn/api/paas/v4'
  ) {
    return '/zhipu-api';
  }
  return baseUrl;
}

async function callModel(
  question: string,
  ctx: ToolContext,
  settings: AgentSettings,
  history: { role: 'user' | 'assistant'; text: string }[],
  signal?: AbortSignal,
): Promise<AgentAnswer> {
  const baseUrl = requestBaseUrl(settings);
  const model = settings.model.trim();
  if (!baseUrl || !model) {
    throw new AgentError('network', 'The endpoint or model is empty.');
  }
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      throw new AgentError('aborted', 'Request aborted.');
    }
    signal.addEventListener('abort', onAbort, { once: true });
  }

  const receipts: ToolReceipt[] = [];
  const historyMessages: WireMessage[] = history
    .slice(-MAX_HISTORY)
    .map((item) =>
      item.role === 'user'
        ? { role: 'user', content: item.text }
        : { role: 'assistant', content: item.text },
    );
  const messages: WireMessage[] = [
    { role: 'system', content: systemPrompt(ctx.lang) },
    ...historyMessages,
    { role: 'user', content: question },
  ];
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const apiKey = settings.apiKey.trim();
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const tools = toolDefinitions.map((definition) => ({
    type: 'function' as const,
    function: {
      name: definition.name,
      description: definition.description,
      parameters: definition.inputSchema,
    },
  }));

  try {
    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages,
          tools,
          tool_choice: 'auto',
          temperature: 0.2,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new AgentError('http', `The endpoint answered with HTTP ${response.status}.`);
      }
      const json = await readJson(response);
      const message = extractMessage(json);
      if (message.tool_calls.length === 0) {
        const content = (message.content ?? '').trim();
        if (!content) throw new AgentError('bad-response', 'The model returned an empty answer.');
        return { text: content, receipts, mode: 'model' };
      }
      messages.push({ role: 'assistant', content: message.content, tool_calls: message.tool_calls });
      for (const call of message.tool_calls) {
        const rawArguments = call.function.arguments;
        let parsedArguments: unknown = {};
        if (typeof rawArguments === 'string' && rawArguments.trim() !== '') {
          try {
            parsedArguments = JSON.parse(rawArguments) as unknown;
          } catch {
            // Hand the raw string to runTool so it fails as invalid arguments instead of throwing here.
            parsedArguments = rawArguments;
          }
        }
        const result = runTool(call.function.name, parsedArguments, ctx);
        receipts.push(result.receipt);
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: result.ok
            ? JSON.stringify({ text: result.text, data: result.data })
            : JSON.stringify({ error: result.error }),
        });
      }
    }
    throw new AgentError('bad-response', 'The model did not produce an answer within the tool budget.');
  } catch (error) {
    if (error instanceof AgentError) throw error;
    if (timedOut) throw new AgentError('timeout', 'The request timed out.');
    const name = error instanceof Error ? error.name : '';
    if (name === 'AbortError' || signal?.aborted) {
      throw new AgentError('aborted', 'Request aborted.');
    }
    throw new AgentError('network', error instanceof Error ? error.message : 'Network error.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Ask the model, which can call the read-only tools. Any failure (http,
 * network, timeout, bad response, missing endpoint) falls back to the local
 * rule engine and says so via `fallbackReason`; a caller-initiated abort is
 * rethrown as `AgentError('aborted')`.
 */
export async function askAgent(
  question: string,
  ctx: ToolContext,
  settings: AgentSettings,
  history: { role: 'user' | 'assistant'; text: string }[],
  signal?: AbortSignal,
): Promise<AgentAnswer> {
  const provider = providerOf(settings.provider);
  if (provider.keyRequired && !settings.apiKey.trim()) {
    return { ...answerWithRules(question, ctx), mode: 'rule', fallbackReason: 'no-key' };
  }
  try {
    return await callModel(question, ctx, settings, history, signal);
  } catch (error) {
    if (error instanceof AgentError && error.code === 'aborted') throw error;
    if (signal?.aborted) throw new AgentError('aborted', 'Request aborted.');
    const detail = error instanceof Error && error.message ? error.message : undefined;
    return {
      ...answerWithRules(question, ctx),
      mode: 'rule',
      fallbackReason: 'error',
      fallbackDetail: detail,
    };
  }
}

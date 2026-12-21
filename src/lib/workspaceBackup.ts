export const WORKSPACE_BACKUP_FORMAT = 'corollary-workspace-backup';
export const WORKSPACE_BACKUP_VERSION = 1;

// Everything a user creates in the workspace, and nothing that identifies or
// authenticates them. In particular, the agent settings (which contain the API
// key), uploaded CSV data and language preference are intentionally excluded.
export const WORKSPACE_STORAGE_KEYS = {
  reportManualDraft: 'corollary:report-manual-draft-v1',
  prdDraft: 'corollary:prd-draft',
  prdForm: 'corollary:prd-form',
  evalRuns: 'corollary:eval-runs',
  agentFeedback: 'corollary:agent-feedback',
  customEvalCases: 'corollary:eval-custom-cases',
} as const;

export type WorkspaceDataKey = keyof typeof WORKSPACE_STORAGE_KEYS;

export type WorkspaceBackupFile = {
  format: typeof WORKSPACE_BACKUP_FORMAT;
  version: typeof WORKSPACE_BACKUP_VERSION;
  exportedAt: string;
  data: Partial<Record<WorkspaceDataKey, string>>;
};

function isJsonValue(raw: string) {
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

export function createWorkspaceBackup(): WorkspaceBackupFile {
  const data: Partial<Record<WorkspaceDataKey, string>> = {};
  for (const [name, storageKey] of Object.entries(WORKSPACE_STORAGE_KEYS) as [
    WorkspaceDataKey,
    string,
  ][]) {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw !== null && isJsonValue(raw)) data[name] = raw;
    } catch {
      // Private mode / blocked storage: omit that entry rather than losing the whole backup.
    }
  }
  return {
    format: WORKSPACE_BACKUP_FORMAT,
    version: WORKSPACE_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export function serializeWorkspaceBackup() {
  return JSON.stringify(createWorkspaceBackup(), null, 2);
}

export function parseWorkspaceBackup(text: string): WorkspaceBackupFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('not-json');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('not-object');
  }
  const record = parsed as Record<string, unknown>;
  if (
    record.format !== WORKSPACE_BACKUP_FORMAT ||
    record.version !== WORKSPACE_BACKUP_VERSION ||
    !record.data ||
    typeof record.data !== 'object' ||
    Array.isArray(record.data)
  ) {
    throw new Error('not-a-corollary-backup');
  }
  const knownKeys = new Set(Object.keys(WORKSPACE_STORAGE_KEYS));
  const data: Partial<Record<WorkspaceDataKey, string>> = {};
  for (const [name, value] of Object.entries(record.data as Record<string, unknown>)) {
    if (!knownKeys.has(name)) continue;
    if (typeof value !== 'string') throw new Error('invalid-entry');
    if (!isJsonValue(value)) throw new Error('invalid-entry-json');
    data[name as WorkspaceDataKey] = value;
  }
  if (Object.keys(data).length === 0) throw new Error('empty-backup');
  return {
    format: WORKSPACE_BACKUP_FORMAT,
    version: WORKSPACE_BACKUP_VERSION,
    exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : '',
    data,
  };
}

export function applyWorkspaceBackup(backup: WorkspaceBackupFile) {
  for (const [name, storageKey] of Object.entries(WORKSPACE_STORAGE_KEYS) as [
    WorkspaceDataKey,
    string,
  ][]) {
    const raw = backup.data[name];
    try {
      if (typeof raw === 'string') window.localStorage.setItem(storageKey, raw);
      else window.localStorage.removeItem(storageKey);
    } catch {
      // The import continues for other keys; a blocked storage area reports
      // through the normal application storage notices.
    }
  }
}

export function clearWorkspaceData() {
  for (const storageKey of Object.values(WORKSPACE_STORAGE_KEYS)) {
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Nothing else to clear.
    }
  }
}

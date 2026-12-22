import { useRef, useState } from 'react';
import { t, type Lang } from '../lib/i18n';
import {
  applyWorkspaceBackup,
  clearWorkspaceData,
  parseWorkspaceBackup,
  serializeWorkspaceBackup,
} from '../lib/workspaceBackup';

export default function WorkspaceBackup({ lang }: { lang: Lang }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const exportBackup = () => {
    setError(null);
    const blob = new Blob([serializeWorkspaceBackup()], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `youju-agent-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
    setNote(t(lang, 'Workspace JSON exported. It does not contain your key or CSV data.', '工作区 JSON 已导出，不含 API Key 或上传的 CSV。'));
  };

  const importBackup = async (file: File) => {
    setError(null);
    setNote(null);
    try {
      const backup = parseWorkspaceBackup(await file.text());
      const ok = window.confirm(
        t(
          lang,
          'Import this workspace backup? It replaces the decision-brief edits, PRD form/draft, evaluation runs, feedback and regression cases stored in this browser. Your key, uploaded CSV and language preference are not changed.',
          '导入这个工作区备份？它会替换本机浏览器里的决策简报手改、PRD 表单/草稿、评测历史、用户反馈与回归用例；不会修改 API Key、上传的 CSV 或界面语言。',
        ),
      );
      if (!ok) return;
      applyWorkspaceBackup(backup);
      setNote(t(lang, 'Imported. Reloading…', '已导入，正在重新载入…'));
      window.location.reload();
    } catch {
      setError(t(lang, 'That file is not a valid Youju Agent workspace backup. Nothing was changed.', '这个文件不是有效的有据 Agent 工作区备份，当前数据没有被修改。'));
    }
  };

  const clearWorkspace = () => {
    const ok = window.confirm(
      t(
        lang,
        'Clear this workspace backup scope? Decision-brief edits, PRD form/draft, evaluation runs, feedback and regression cases will be removed. Your key, uploaded CSV and language preference are not touched.',
        '清空工作区数据？决策简报手改、PRD 表单/草稿、评测历史、反馈与回归用例会被移除；API Key、上传的 CSV 和界面语言不会被修改。',
      ),
    );
    if (!ok) return;
    clearWorkspaceData();
    setNote(t(lang, 'Workspace data cleared. Reloading…', '工作区数据已清空，正在重新载入…'));
    window.location.reload();
  };

  return (
    <details className="workspace-backup" data-workspace-backup>
      <summary>
        <span>{t(lang, 'Backup', '备份')}</span>
        <span aria-hidden="true" className="workspace-backup-caret">⌄</span>
      </summary>
      <div className="workspace-backup-panel">
        <p className="micro">{t(lang, 'Workspace backup', '工作区备份')}</p>
        <p className="workspace-backup-copy">
          {t(
            lang,
            'Export or restore the local workspace: decision-brief edits, PRD form and draft, evaluation history, feedback and regression cases. Your API key, uploads and language preference are not included.',
            '导出或恢复本机工作区：决策简报手改、PRD 表单与草稿、评测历史、用户反馈和回归用例。不包含 API Key、上传的 CSV 或界面语言。',
          )}
        </p>
        <div className="workspace-backup-actions">
          <button type="button" className="workspace-backup-action" data-workspace-backup-export onClick={exportBackup}>
            {t(lang, 'Export workspace', '导出工作区')}
          </button>
          <button type="button" className="workspace-backup-action" data-workspace-backup-import onClick={() => inputRef.current?.click()}>
            {t(lang, 'Import workspace', '导入工作区')}
          </button>
          <button type="button" className="workspace-backup-action workspace-backup-action--quiet" data-workspace-backup-clear onClick={clearWorkspace}>
            {t(lang, 'Clear workspace data', '清空工作区')}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept="application/json,.json"
            hidden
            data-workspace-backup-file
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importBackup(file);
            }}
          />
        </div>
        {note && <p className="workspace-backup-note" role="status">{note}</p>}
        {error && <p className="workspace-backup-error" role="alert" data-workspace-backup-error>{error}</p>}
      </div>
    </details>
  );
}

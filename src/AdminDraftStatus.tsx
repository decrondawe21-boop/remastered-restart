import { CloudOff, History, Save } from 'lucide-react';
import type { AdminDraftState } from './useAdminDraft';
import './admin-editor-tools.css';

type AdminDraftStatusProps<T> = { draft: AdminDraftState<T> };

function localTime(value: string) {
  return new Intl.DateTimeFormat('cs-CZ', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

export function AdminDraftStatus<T>({ draft }: AdminDraftStatusProps<T>) {
  const { dirty, status, error, savedAt, recoveryCandidate } = draft;
  const statusText = status === 'pending' ? 'Ukládám místní koncept…'
    : status === 'saved' && dirty ? `Místní koncept uložen${savedAt ? ` (${localTime(savedAt)})` : ''}. Změny ještě nejsou na serveru.`
    : dirty ? 'Máte změny neuložené na serveru.' : 'Bez neuložených změn.';

  return (
    <div className="admin-editor-draft" data-state={error ? 'error' : status}>
      <p className="admin-editor-draft-status" role="status" aria-live="polite">
        {error ? <CloudOff size={16} aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
        <span>{statusText}</span>
      </p>
      {recoveryCandidate && (
        <div className="admin-editor-draft-recovery">
          <p><History size={16} aria-hidden="true" /> Nalezen místní koncept z {localTime(recoveryCandidate.savedAt)}. Obnovit jej do editoru?</p>
          <div className="admin-editor-tools-actions">
            <button type="button" className="button secondary" onClick={draft.recoverDraft}>Obnovit koncept</button>
            <button type="button" className="button secondary" onClick={draft.discardRecovery}>Zahodit nalezený koncept</button>
          </div>
        </div>
      )}
      {error && <p className="admin-editor-tools-error" role="alert">{error}</p>}
    </div>
  );
}

export default AdminDraftStatus;

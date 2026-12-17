import { useEffect, useId, useRef, useState } from 'react';
import { History, RotateCcw } from 'lucide-react';
import { listContentRevisions, restoreContentRevision, type ApiContentRecord, type ApiContentRevision, type ContentEntityType } from './api';
import './admin-editor-tools.css';

type AdminRevisionHistoryProps = {
  entityType: ContentEntityType;
  entityId: string;
  currentVersion?: number;
  currentUpdatedAt?: string | null;
  onRestored: (record: ApiContentRecord) => void;
  onNotify?: (message: string) => void;
  onBusyChange?: (busy: boolean) => void;
  hasUnsavedChanges?: boolean;
};

const fieldLabels: Record<string, string> = {
  title: 'Nadpis', subtitle: 'Podnadpis', slug: 'Adresa článku', date: 'Datum',
  excerpt: 'Úvod', body: 'Text', tag: 'Štítek', imageUrl: 'Obrázek',
  ctaLabel: 'Text tlačítka', ctaHref: 'Odkaz tlačítka', sortOrder: 'Pořadí',
  isActive: 'Zveřejnění', label: 'Popisek', contentType: 'Typ obsahu',
  status: 'Stav aktuality', publishAt: 'Zveřejnění od'
};

function textValue(value: unknown, field?: string) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Ano' : 'Ne';
  if (field === 'status' && typeof value === 'string') return ({ draft: 'Koncept', published: 'Zveřejněno', scheduled: 'Naplánováno' } as Record<string, string>)[value] || value;
  return typeof value === 'string' || typeof value === 'number' ? String(value) : JSON.stringify(value);
}

function revisionTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('cs-CZ', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function AdminRevisionHistory({ entityType, entityId, currentVersion, currentUpdatedAt, onRestored, onNotify, onBusyChange, hasUnsavedChanges = false }: AdminRevisionHistoryProps) {
  const headingId = useId();
  const key = `${entityType}:${entityId}`;
  const activeKey = useRef(key);
  activeKey.current = key;
  const generation = useRef(0);
  const [state, setState] = useState<{ key: string; loading: boolean; revisions: ApiContentRevision[]; error: string | null }>({ key, loading: true, revisions: [], error: null });
  const [restoring, setRestoring] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const requestGeneration = ++generation.current;
    let active = true;
    setState({ key, loading: true, revisions: [], error: null });
    setRestoring(null);
    void listContentRevisions(entityType, entityId).then((revisions) => {
      if (!active || requestGeneration !== generation.current) return;
      setState({ key, loading: false, revisions: [...revisions].sort((a, b) => b.version - a.version), error: null });
    }).catch((error: unknown) => {
      if (!active || requestGeneration !== generation.current) return;
      setState({ key, loading: false, revisions: [], error: error instanceof Error ? error.message : 'Historii verzí se nepodařilo načíst.' });
    });
    return () => { active = false; generation.current += 1; };
  }, [key, entityType, entityId, currentVersion, currentUpdatedAt, refresh]);

  const visible = state.key === key ? state : { loading: true, revisions: [], error: null };
  const latest = visible.revisions[0];

  const restore = async (revision: ApiContentRevision) => {
    if (restoring) return;
    const effect = entityType === 'news'
      ? 'U aktuality se obnoví koncept, zveřejnění provedete samostatně.'
      : 'Nahradí současný zveřejněný obsah.';
    const localChanges = hasUnsavedChanges ? ' Současné neuložené úpravy v editoru budou nahrazeny.' : '';
    if (!window.confirm(`Obnovit verzi ${revision.version} z ${revisionTime(revision.createdAt)}? ${effect} Dosavadní verze zůstane v historii.${localChanges}`)) return;
    const requestKey = key;
    const requestGeneration = generation.current;
    setRestoring(revision.id);
    onBusyChange?.(true);
    try {
      const result = await restoreContentRevision(revision.id, { version: currentVersion, updatedAt: currentUpdatedAt || undefined });
      if (activeKey.current !== requestKey || generation.current !== requestGeneration) return;
      onRestored(result.record);
      onNotify?.(entityType === 'news' ? `Verze ${revision.version} byla obnovena do konceptu. Zveřejnění provedete samostatně.` : `Verze ${revision.version} byla obnovena.`);
      setRefresh((value) => value + 1);
    } catch (error: unknown) {
      if (activeKey.current !== requestKey || generation.current !== requestGeneration) return;
      const message = error instanceof Error ? error.message : 'Verzi se nepodařilo obnovit.';
      setState((previous) => ({ ...previous, error: message }));
      onNotify?.(message);
    } finally {
      onBusyChange?.(false);
      if (activeKey.current === requestKey && generation.current === requestGeneration) setRestoring(null);
    }
  };

  return (
    <section className="admin-editor-revisions" aria-labelledby={headingId} aria-busy={visible.loading || Boolean(restoring)}>
      <h3 id={headingId}><History size={18} aria-hidden="true" /> Historie verzí</h3>
      {entityType === 'news' && <p>Obnova vrátí aktualitu do konceptu. Zveřejnění provedete samostatně.</p>}
      {visible.error && <p className="admin-editor-tools-error" role="alert">{visible.error}</p>}
      {visible.loading ? <p role="status">Načítám historii…</p> : visible.revisions.length === 0 ? <p>Pro tento obsah zatím nejsou uložené starší verze.</p> : (
        <ol className="admin-editor-revision-list">
          {visible.revisions.map((revision) => {
            const data = revision.data as unknown as Record<string, unknown>;
            const latestData = latest?.data as unknown as Record<string, unknown> | undefined;
            const fields = Object.keys(fieldLabels).filter((field) => Object.prototype.hasOwnProperty.call(data, field));
            const changes = fields.filter((field) => JSON.stringify(data[field]) !== JSON.stringify(latestData?.[field]));
            const previewFields = changes.length ? changes : fields;
            const isCurrent = currentVersion === revision.version;
            return (
              <li key={revision.id}>
                <div className="admin-editor-revision-meta">
                  <strong>Verze {revision.version}{isCurrent ? ' · aktuální' : ''}</strong>
                  <time dateTime={revision.createdAt}>{revisionTime(revision.createdAt)}</time>
                  <span>{revision.author?.name || revision.author?.email || 'Systém'}{revision.action === 'restore' ? ' · obnova' : ''}</span>
                </div>
                <details>
                  <summary>{changes.length ? `Zobrazit obsah (${changes.length} odlišných polí oproti poslední verzi)` : 'Zobrazit obsah verze'}</summary>
                  <dl className="admin-editor-revision-preview">
                    {previewFields.map((field) => <div key={field}><dt>{fieldLabels[field]}</dt><dd><pre>{textValue(data[field], field)}</pre></dd></div>)}
                  </dl>
                </details>
                <button type="button" className="button secondary" disabled={Boolean(restoring) || isCurrent} onClick={() => void restore(revision)}>
                  <RotateCcw size={14} aria-hidden="true" /> {restoring === revision.id ? 'Obnovuji…' : 'Obnovit tuto verzi'}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default AdminRevisionHistory;

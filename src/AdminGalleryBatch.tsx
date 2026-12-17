import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Upload } from 'lucide-react';
import type { ApiHomepageContentItem } from './api';
import './admin-gallery-batch.css';

type AdminGalleryBatchProps = {
  items: ApiHomepageContentItem[];
  onSave: (record: ApiHomepageContentItem) => Promise<ApiHomepageContentItem>;
  onUpload: (file: File, category: string) => Promise<{ fileUrl: string }>;
  onSaved?: (records: ApiHomepageContentItem[]) => void;
  onEdit?: (record: ApiHomepageContentItem) => void;
  onBusyChange?: (busy: boolean) => void;
};

type UploadEntry = {
  id: string;
  file: File;
  status: 'queued' | 'uploading' | 'saving' | 'done' | 'error';
  imageUrl?: string;
  record?: ApiHomepageContentItem;
  error?: string;
};

const MAX_FILE_SIZE = 10_000_000;
const imageMimeTypes: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', tif: 'image/tiff',
  tiff: 'image/tiff', bmp: 'image/bmp', heic: 'image/heic', heif: 'image/heif'
};

function sortedGallery(items: ApiHomepageContentItem[]) {
  return items.filter((item) => item.contentType === 'gallery').sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Uložení se nezdařilo.';
}

function titleFromFile(file: File) {
  return file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 180) || 'Nová fotografie';
}

function incomplete(item: ApiHomepageContentItem) {
  return !item.title.trim() || !item.body.trim() || !item.imageUrl.trim();
}

export function AdminGalleryBatch({ items, onSave, onUpload, onSaved, onEdit, onBusyChange }: AdminGalleryBatchProps) {
  const titleId = useId();
  const fileId = useId();
  const categoryId = useId();
  const [overrides, setOverrides] = useState<Record<string, ApiHomepageContentItem>>({});
  const gallery = useMemo(() => {
    const merged = new Map(sortedGallery(items).map((item) => [item.id, item]));
    Object.values(overrides).forEach((item) => merged.set(item.id, item));
    return sortedGallery([...merged.values()]);
  }, [items, overrides]);
  const recordsRef = useRef(gallery);
  recordsRef.current = gallery;
  const mounted = useRef(true);
  const operationLock = useRef(false);
  const dragId = useRef<string | null>(null);
  const [orderIds, setOrderIds] = useState<string[]>(() => gallery.map((item) => item.id));
  const [orderDirty, setOrderDirty] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState('');
  const [queue, setQueue] = useState<UploadEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [feedback, setFeedback] = useState('');
  const [failures, setFailures] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<4 | 8>(4);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Acknowledge local successes once their controlled parent record arrives.
  useEffect(() => {
    setOverrides((current) => {
      const remaining = { ...current };
      let changed = false;
      for (const item of items) {
        const local = remaining[item.id];
        if (!local) continue;
        if (JSON.stringify(item) === JSON.stringify(local)
          || (item.version !== undefined && local.version !== undefined && item.version >= local.version)
          || Date.parse(item.updatedAt) > Date.parse(local.updatedAt)) {
          delete remaining[item.id];
          changed = true;
        }
      }
      return changed ? remaining : current;
    });
  }, [items]);

  useEffect(() => {
    const ids = gallery.map((item) => item.id);
    const available = new Set(ids);
    setOrderIds((current) => orderDirty
      ? [...current.filter((id) => available.has(id)), ...ids.filter((id) => !current.includes(id))]
      : ids);
    setSelected((current) => new Set([...current].filter((id) => available.has(id))));
  }, [gallery, orderDirty]);

  const recordMap = new Map(gallery.map((item) => [item.id, item]));
  const ordered = orderIds.map((id) => recordMap.get(id)).filter((item): item is ApiHomepageContentItem => Boolean(item));
  const pageCount = Math.max(1, Math.ceil(ordered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = ordered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selectedItems = ordered.filter((item) => selected.has(item.id));
  const allVisibleSelected = visible.length > 0 && visible.every((item) => selected.has(item.id));
  const waiting = queue.filter((entry) => entry.status !== 'done');

  useEffect(() => {
    if (!busy && waiting.length === 0 && !orderDirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [busy, waiting.length, orderDirty]);

  const remember = (record: ApiHomepageContentItem) => {
    recordsRef.current = [...recordsRef.current.filter((item) => item.id !== record.id), record];
    if (mounted.current) setOverrides((current) => ({ ...current, [record.id]: record }));
  };

  const start = () => {
    if (operationLock.current) return false;
    operationLock.current = true;
    onBusyChange?.(true);
    setBusy(true);
    setFailures([]);
    setFeedback('');
    return true;
  };

  const finish = (saved: ApiHomepageContentItem[], errors: string[], summary: string) => {
    operationLock.current = false;
    onBusyChange?.(false);
    try {
      if (saved.length) onSaved?.([...new Map(saved.map((item) => [item.id, item])).values()]);
    } catch (error) {
      errors.push(`Záznamy jsou uložené, ale aktualizace přehledu se nezdařila: ${message(error)}`);
    }
    if (!mounted.current) return;
    setBusy(false);
    setProgress('');
    setFailures(errors);
    setFeedback(summary);
  };

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const errors: string[] = [];
    const added: UploadEntry[] = [];
    for (const original of Array.from(files)) {
      const extension = original.name.split('.').pop()?.toLowerCase() || '';
      const mimeType = original.type || imageMimeTypes[extension];
      if (!mimeType?.startsWith('image/')) { errors.push(`${original.name}: vyberte obrázek.`); continue; }
      if (!original.size || original.size > MAX_FILE_SIZE) { errors.push(`${original.name}: soubor musí být neprázdný a nejvýše 10 MB.`); continue; }
      const file = original.type ? original : new File([original], original.name, { type: mimeType, lastModified: original.lastModified });
      added.push({ id: `gallery-${crypto.randomUUID()}`, file, status: 'queued' });
    }
    setQueue((current) => [...current, ...added]);
    setFailures(errors);
  };

  const uploadQueue = async () => {
    if (!waiting.length || !start()) return;
    const saved: ApiHomepageContentItem[] = [];
    const errors: string[] = [];
    const sharedCategory = category.trim();
    let nextOrder = Math.max(0, ...recordsRef.current.map((item) => item.sortOrder)) + 10;
    const update = (id: string, patch: Partial<UploadEntry>) => {
      if (mounted.current) setQueue((current) => current.map((entry) => entry.id === id ? { ...entry, ...patch } : entry));
    };
    for (const [index, entry] of waiting.entries()) {
      if (!mounted.current) break;
      setProgress(`Nahrávám ${index + 1}/${waiting.length}: ${entry.file.name}`);
      let imageUrl = entry.imageUrl;
      try {
        if (!imageUrl) {
          update(entry.id, { status: 'uploading', error: undefined });
          imageUrl = (await onUpload(entry.file, 'gallery')).fileUrl;
          if (!imageUrl) throw new Error('Nahrání nevrátilo adresu obrázku.');
          update(entry.id, { imageUrl });
        }
        const pending = entry.record || {
          id: entry.id, contentType: 'gallery' as const, label: sharedCategory,
          title: titleFromFile(entry.file), body: '', imageUrl,
          ctaLabel: '', ctaHref: '', sortOrder: nextOrder, isActive: false, updatedAt: ''
        };
        nextOrder += 10;
        update(entry.id, { status: 'saving', record: pending });
        const record = await onSave(pending);
        saved.push(record);
        remember(record);
        update(entry.id, { status: 'done', record, error: undefined });
      } catch (error) {
        const detail = message(error);
        update(entry.id, { status: 'error', imageUrl, error: detail });
        errors.push(`${entry.file.name}: ${detail}${imageUrl ? ' Obrázek už je nahraný; opakování zkusí jen uložit záznam.' : ''}`);
      }
    }
    finish(saved, errors, `Uloženo ${saved.length} z ${waiting.length} fotografií. Nové snímky jsou skryté; doplňte popisy před zveřejněním.`);
  };

  const applyBulk = async (change: 'show' | 'hide' | 'category') => {
    if (!selectedItems.length || !start()) return;
    const saved: ApiHomepageContentItem[] = [];
    const errors: string[] = [];
    for (const [index, item] of selectedItems.entries()) {
      if (!mounted.current) break;
      setProgress(`Ukládám ${index + 1}/${selectedItems.length}`);
      const latest = recordsRef.current.find((record) => record.id === item.id) || item;
      if (change === 'show' && incomplete(latest)) { errors.push(`${latest.title || 'Fotografie'}: před zveřejněním doplňte nadpis, popis a obrázek.`); continue; }
      try {
        const record = await onSave({ ...latest, ...(change === 'category' ? { label: category.trim() } : { isActive: change === 'show' }) });
        saved.push(record);
        remember(record);
      } catch (error) { errors.push(`${latest.title || 'Fotografie'}: ${message(error)}`); }
    }
    const successful = new Set(saved.map((item) => item.id));
    if (mounted.current) setSelected((current) => new Set([...current].filter((id) => !successful.has(id))));
    finish(saved, errors, `Uloženo ${saved.length} z ${selectedItems.length} vybraných fotografií.${errors.length ? ' Neúspěšné zůstávají vybrané.' : ''}`);
  };

  const move = (id: string, targetId: string) => {
    if (busy || id === targetId) return;
    setOrderIds((current) => {
      const from = current.indexOf(id);
      const to = current.indexOf(targetId);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      next.splice(from, 1);
      next.splice(to, 0, id);
      return next;
    });
    setOrderDirty(true);
  };

  const saveOrder = async () => {
    if (!orderDirty || !ordered.length || !start()) return;
    const saved: ApiHomepageContentItem[] = [];
    const errors: string[] = [];
    const desired = ordered.map((item, index) => ({ item, sortOrder: (index + 1) * 10 }));
    const current = new Map(recordsRef.current.map((item) => [item.id, item]));
    const changes = desired.filter(({ item, sortOrder }) => current.get(item.id)?.sortOrder !== sortOrder);
    if (ordered.length * 10 > 2_147_483_647) {
      finish([], ['Pořadí přesahuje povolený rozsah.'], 'Pořadí nebylo změněno.');
      return;
    }
    // sort_order is not unique: save each changed position once. Successful
    // responses retain their current versions so a retry skips those records.
    for (const [index, { item, sortOrder }] of changes.entries()) {
      if (mounted.current) setProgress(`Ukládám pořadí ${index + 1}/${changes.length}`);
      try {
        const latest = recordsRef.current.find((record) => record.id === item.id) || item;
        const record = await onSave({ ...latest, sortOrder });
        saved.push(record);
        remember(record);
        if (record.sortOrder !== sortOrder) errors.push(`${item.title}: server nepotvrdil požadované pořadí.`);
      } catch (error) { errors.push(`${item.title}: ${message(error)}`); }
    }
    const latest = new Map(recordsRef.current.map((item) => [item.id, item]));
    const remaining = desired.some(({ item, sortOrder }) => latest.get(item.id)?.sortOrder !== sortOrder);
    if (remaining && !errors.length) errors.push('Některé pozice zatím nejsou uložené.');
    if (mounted.current) setOrderDirty(remaining || errors.length > 0);
    finish(saved, errors, errors.length
      ? 'Pořadí bylo uloženo částečně. Opakujte Uložit pořadí; uloží se pouze zbývající změny.'
      : 'Pořadí fotografií je uložené.');
  };

  return (
    <section className="admin-gallery-batch" aria-labelledby={titleId} aria-busy={busy}>
      <h3 id={titleId}>Hromadná správa galerie</h3>
      <p className="admin-gallery-batch-help">Nahrajte více fotografií, doplňte jejich popisy a potom vyberte snímky ke zveřejnění. Nové fotografie zůstávají skryté.</p>
      <div className="admin-gallery-batch-upload">
        <label htmlFor={categoryId}>Společná kategorie nebo místo<input id={categoryId} value={category} onChange={(event) => setCategory(event.target.value)} disabled={busy} placeholder="Např. Zázemí · stavba svépomocí" /></label>
        <label htmlFor={fileId}>Vybrat fotografie<input id={fileId} type="file" accept="image/*" multiple disabled={busy} onChange={(event) => { addFiles(event.target.files); event.target.value = ''; }} /></label>
        <div className="admin-gallery-batch-actions">
          <button type="button" className="button primary" disabled={busy || !waiting.length} onClick={() => void uploadQueue()}><Upload size={15} aria-hidden="true" /> Nahrát čekající ({waiting.length})</button>
          {queue.some((entry) => entry.status === 'done') && <button type="button" className="button secondary" disabled={busy} onClick={() => setQueue((current) => current.filter((entry) => entry.status !== 'done'))}>Skrýt dokončené</button>}
          {waiting.length > 0 && <button type="button" className="button secondary" disabled={busy} onClick={() => { if (window.confirm('Odebrat čekající soubory z fronty? Již nahrané soubory v médiích zůstanou.')) setQueue((current) => current.filter((entry) => entry.status === 'done')); }}>Odebrat čekající</button>}
        </div>
        {queue.length > 0 && <ul className="admin-gallery-upload-queue">{queue.map((entry) => {
          const currentRecord = recordMap.get(entry.id) || entry.record;
          return <li key={entry.id} data-status={entry.status}><span>{entry.file.name}</span><strong>{entry.status === 'done' ? `Uloženo · ${currentRecord?.isActive ? 'zveřejněno' : 'skryto'}` : entry.status === 'uploading' ? 'Nahrávám…' : entry.status === 'saving' ? 'Ukládám záznam…' : entry.status === 'error' ? 'Chyba · lze opakovat' : 'Čeká na nahrání'}</strong>{entry.error && <small>{entry.error}</small>}{entry.status === 'done' && currentRecord && onEdit && <button type="button" className="button secondary" disabled={busy} onClick={() => onEdit(currentRecord)}>{incomplete(currentRecord) ? 'Doplnit popis' : 'Upravit popis'}</button>}</li>;
        })}</ul>}
      </div>
      <div className="admin-gallery-batch-selection">
        <p><strong>{selected.size}</strong> vybraných fotografií</p>
        <div className="admin-gallery-batch-actions">
          <button type="button" className="button secondary" disabled={busy || !selected.size} onClick={() => void applyBulk('show')}>Zveřejnit vybrané</button>
          <button type="button" className="button secondary" disabled={busy || !selected.size} onClick={() => void applyBulk('hide')}>Skrýt vybrané</button>
          <button type="button" className="button secondary" disabled={busy || !selected.size} onClick={() => void applyBulk('category')}>Použít společnou kategorii</button>
          <button type="button" className="button secondary" disabled={busy || !selected.size} onClick={() => setSelected(new Set())}>Zrušit výběr</button>
        </div>
      </div>
      <div className="admin-gallery-batch-list-toolbar">
        <label><input type="checkbox" checked={allVisibleSelected} disabled={busy || !visible.length} onChange={(event) => { const checked = event.target.checked; setSelected((current) => { const next = new Set(current); visible.forEach((item) => checked ? next.add(item.id) : next.delete(item.id)); return next; }); }} /> Vybrat tuto stránku</label>
        <label>Na stránce<select value={pageSize} disabled={busy} onChange={(event) => { setPageSize(Number(event.target.value) as 4 | 8); setPage(1); }}><option value="4">4</option><option value="8">8</option></select></label>
      </div>
      {!ordered.length && <p className="admin-gallery-batch-help">Galerie zatím neobsahuje žádné fotografie.</p>}
      <ol className="admin-gallery-batch-list">
        {visible.map((item) => {
          const index = orderIds.indexOf(item.id);
          return (
            <li key={item.id} draggable={!busy} onDragStart={(event) => { dragId.current = item.id; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.id); }} onDragEnd={() => { dragId.current = null; }} onDragOver={(event) => { if (!busy && dragId.current) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); const source = dragId.current; dragId.current = null; if (source) move(source, item.id); }}>
              <div className="admin-gallery-batch-item-head"><label><input type="checkbox" checked={selected.has(item.id)} disabled={busy} onChange={(event) => { const checked = event.target.checked; setSelected((current) => { const next = new Set(current); checked ? next.add(item.id) : next.delete(item.id); return next; }); }} /><span>{item.title || 'Fotografie bez nadpisu'}</span></label><GripVertical size={16} aria-hidden="true" /></div>
              {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" draggable={false} />}
              <p>{item.label || 'Bez kategorie'} · {item.isActive ? 'Zveřejněno' : 'Skryto'}</p>
              {incomplete(item) && <p className="admin-gallery-batch-warning">{!item.title.trim() ? 'Chybí nadpis. ' : ''}{!item.body.trim() ? 'Chybí popis. ' : ''}{!item.imageUrl.trim() ? 'Chybí obrázek.' : ''}</p>}
              <div className="admin-gallery-batch-actions">
                {onEdit && <button type="button" className="button secondary" disabled={busy} onClick={() => onEdit(item)}>Upravit popis</button>}
                <button type="button" className="button secondary" disabled={busy || index === 0} aria-label={`Posunout ${item.title || 'fotografii'} nahoru`} onClick={() => move(item.id, orderIds[index - 1])}><ArrowUp size={14} aria-hidden="true" /> Nahoru</button>
                <button type="button" className="button secondary" disabled={busy || index === orderIds.length - 1} aria-label={`Posunout ${item.title || 'fotografii'} dolů`} onClick={() => move(item.id, orderIds[index + 1])}><ArrowDown size={14} aria-hidden="true" /> Dolů</button>
              </div>
            </li>
          );
        })}
      </ol>
      <nav className="admin-gallery-batch-pagination" aria-label="Stránky hromadné správy galerie"><button type="button" className="button secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Předchozí</button><span>Stránka {currentPage} z {pageCount} · {ordered.length} fotografií</span><button type="button" className="button secondary" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Další</button></nav>
      <div className="admin-gallery-batch-actions"><button type="button" className="button primary" disabled={busy || !orderDirty} onClick={() => void saveOrder()}>Uložit pořadí</button><button type="button" className="button secondary" disabled={busy || !orderDirty} onClick={() => { setOrderIds(gallery.map((item) => item.id)); setOrderDirty(false); }}>Zrušit změny pořadí</button></div>
      <p className="admin-gallery-batch-feedback" role="status" aria-live="polite">{busy ? progress : feedback || (orderDirty ? 'Nové pořadí ještě není uložené.' : '')}</p>
      {failures.length > 0 && <div className="admin-gallery-batch-errors" role="alert"><strong>Některé položky vyžadují pozornost:</strong><ul>{failures.map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}</ul></div>}
    </section>
  );
}

export default AdminGalleryBatch;

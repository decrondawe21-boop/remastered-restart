import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button } from '@once-ui-system/core/components/Button';
import { Column } from '@once-ui-system/core/components/Column';
import { Row } from '@once-ui-system/core/components/Row';
import { SplitView } from '@once-ui-system/core/components/SplitView';
import { ToggleButton } from '@once-ui-system/core/components/ToggleButton';
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import type { ApiHomepageContentItem } from './api';
import AdminDraftStatus from './AdminDraftStatus';
import AdminRevisionHistory from './AdminRevisionHistory';
import { useAdminDraft } from './useAdminDraft';
import {
  createHomepageConfigRecord,
  economyIconOptions,
  getHomepageFeatures,
  getHomepageLayout,
  homepageBlockDefinitions,
  isHomepageBlockId,
  isHomepageBlockVisible,
  type EconomyCardConfig,
  type EconomyFeatureConfig,
  type HomepageBlockId,
  type HomepageConfigId,
  type HomepageLayout,
  type ParticleFeatureConfig
} from './homepageFeatures';
import './admin-homepage-composer.css';

type ComposerDrafts = Record<string, ApiHomepageContentItem>;
type Props = {
  records: ApiHomepageContentItem[];
  accountId: string;
  onSave: (item: ApiHomepageContentItem) => Promise<ApiHomepageContentItem>;
  onDirtyChange?: (dirty: boolean) => void;
  onPreviewChange?: (records: ApiHomepageContentItem[]) => void;
  onEditSection?: (id: string) => void;
  onRestored?: (record: ApiHomepageContentItem) => void;
};

function mergedRecords(records: ApiHomepageContentItem[], drafts: ComposerDrafts) {
  const merged = new Map(records.map((record) => [record.id, record]));
  Object.values(drafts).forEach((record) => merged.set(record.id, record));
  return [...merged.values()];
}

function editableParticle(record: ApiHomepageContentItem | undefined, fallback: ParticleFeatureConfig): ParticleFeatureConfig {
  if (!record) return fallback;
  try {
    const value = JSON.parse(record.body) as Partial<ParticleFeatureConfig>;
    return {
      ...fallback,
      word: typeof value.word === 'string' ? value.word : fallback.word,
      height: value.height === null || typeof value.height === 'number' ? value.height : fallback.height,
      appearance: value.appearance === 'light' || value.appearance === 'dark' ? value.appearance : fallback.appearance,
      enabled: typeof value.enabled === 'boolean' ? value.enabled : fallback.enabled,
      pulse: typeof value.pulse === 'boolean' ? value.pulse : fallback.pulse
    };
  } catch {
    return fallback;
  }
}

function editableEconomy(record: ApiHomepageContentItem | undefined, fallback: EconomyFeatureConfig): EconomyFeatureConfig {
  if (!record) return fallback;
  try {
    const value = JSON.parse(record.body) as Partial<EconomyFeatureConfig>;
    if (!Array.isArray(value.cards) || value.cards.length < 1 || value.cards.length > 12) return fallback;
    const cards = value.cards.map((card, index) => ({
      id: typeof card.id === 'string' ? card.id : `economy-${index + 1}`,
      value: typeof card.value === 'string' ? card.value : '',
      title: typeof card.title === 'string' ? card.title : '',
      description: typeof card.description === 'string' ? card.description : '',
      icon: economyIconOptions.find((option) => option.value === card.icon)?.value ?? 'building'
    }));
    return { enabled: value.enabled !== false, cards };
  } catch {
    return fallback;
  }
}

function isComposerDraft(value: unknown): value is ComposerDrafts {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  if (entries.length > 24) return false;
  return entries.every(([id, record]) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return false;
    const item = record as Record<string, unknown>;
    const allowedId = id === 'homepage-layout' || homepageBlockDefinitions.some((block) =>
      block.id === id || ('sectionId' in block && block.sectionId === id));
    const validRecord = allowedId && item.id === id && (item.contentType === 'config' || item.contentType === 'section')
      && typeof item.body === 'string' && typeof item.title === 'string'
      && typeof item.label === 'string' && typeof item.isActive === 'boolean'
      && typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder)
      && typeof item.updatedAt === 'string';
    if (!validRecord || item.contentType !== 'config') return validRecord;
    if (!['particle-text', 'particle-heart', 'economy-cards', 'homepage-layout'].includes(id)) return false;
    try {
      const config = JSON.parse(item.body as string) as Record<string, unknown>;
      if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
      if (id === 'homepage-layout') {
        return Array.isArray(config.order) && config.order.every(isHomepageBlockId)
          && new Set(config.order).size === config.order.length
          && Array.isArray(config.hidden) && config.hidden.every(isHomepageBlockId)
          && new Set(config.hidden).size === config.hidden.length;
      }
      if (id === 'economy-cards') {
        return typeof config.enabled === 'boolean' && Array.isArray(config.cards) && config.cards.length >= 1 && config.cards.length <= 12
          && new Set(config.cards.map((card) => card?.id)).size === config.cards.length
          && config.cards.every((card) => card && typeof card === 'object' && ['id', 'value', 'title', 'description', 'icon'].every((key) => typeof card[key] === 'string'));
      }
      return typeof config.word === 'string' && typeof config.enabled === 'boolean' && typeof config.pulse === 'boolean'
        && (config.appearance === 'light' || config.appearance === 'dark')
        && (config.height === null || typeof config.height === 'number');
    } catch {
      return false;
    }
  });
}

function validateRecord(record: ApiHomepageContentItem) {
  if (record.contentType !== 'config') return;
  const config = JSON.parse(record.body) as Record<string, unknown>;
  if (record.id === 'particle-text' || record.id === 'particle-heart') {
    if (typeof config.word !== 'string' || !config.word.trim() || config.word.trim().length > 24) {
      throw new Error('Částicový text musí obsahovat 1 až 24 znaků.');
    }
    if (config.height !== null && (typeof config.height !== 'number' || !Number.isFinite(config.height) || config.height < 96 || config.height > 480)) {
      throw new Error('Výška částicového bloku musí být automatická nebo mezi 96 a 480 px.');
    }
  }
  if (record.id === 'economy-cards') {
    const cards = config.cards as EconomyCardConfig[];
    if (!Array.isArray(cards) || cards.length < 1 || cards.length > 12 || cards.some((card) =>
      !card.title?.trim() || !card.value?.trim() || !card.description?.trim())) {
      throw new Error('Doplňte hodnotu, nadpis a popis všech ekonomických karet.');
    }
  }
}

export default function AdminHomepageComposer({ records, accountId, onSave, onDirtyChange, onPreviewChange, onEditSection, onRestored }: Props) {
  const [drafts, setDrafts] = useState<ComposerDrafts>({});
  const [selectedId, setSelectedId] = useState<HomepageBlockId>('particle-text');
  const [draggedId, setDraggedId] = useState<HomepageBlockId | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const requestInFlight = useRef(false);
  const clearSavedDraft = useRef(false);
  const workingRecords = useMemo(() => mergedRecords(records, drafts), [records, drafts]);
  const layout = getHomepageLayout(workingRecords);
  const features = getHomepageFeatures(workingRecords);
  const textConfig = editableParticle(drafts['particle-text'], features.text);
  const heartConfig = editableParticle(drafts['particle-heart'], features.heart);
  const economyConfig = editableEconomy(drafts['economy-cards'], features.economy);
  const selected = homepageBlockDefinitions.find((block) => block.id === selectedId)!;
  const historyId = selectedId === 'particle-text' || selectedId === 'particle-heart' || selectedId === 'economy-cards' ? selectedId : 'homepage-layout';
  const historyRecord = records.find((record) => record.contentType === 'config' && record.id === historyId);
  const pendingCount = Object.keys(drafts).length;
  const draft = useAdminDraft({
    accountId,
    entityType: 'homepage',
    entityId: 'composer',
    value: drafts,
    onRecover: setDrafts,
    validate: isComposerDraft
  });

  useEffect(() => { onDirtyChange?.(pendingCount > 0); }, [pendingCount, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  useEffect(() => { onPreviewChange?.(workingRecords); }, [workingRecords, onPreviewChange]);
  useEffect(() => {
    if (clearSavedDraft.current && pendingCount === 0) {
      clearSavedDraft.current = false;
      draft.markSaved({});
    }
  }, [pendingCount, draft.markSaved]);

  const updateConfig = (id: HomepageConfigId, value: ParticleFeatureConfig | EconomyFeatureConfig | HomepageLayout) => {
    setDrafts((current) => {
      const existing = current[id] ?? records.find((record) => record.id === id);
      return { ...current, [id]: createHomepageConfigRecord(id, value, existing) };
    });
    setMessage('');
    setError('');
  };

  const setBlockVisibility = (id: HomepageBlockId, visible: boolean) => {
    setDrafts((current) => {
      const all = mergedRecords(records, current);
      const currentLayout = getHomepageLayout(all);
      const currentFeatures = getHomepageFeatures(all);
      const nextLayout = { ...currentLayout, hidden: visible
        ? currentLayout.hidden.filter((entry) => entry !== id)
        : [...new Set([...currentLayout.hidden, id])] };
      const next: ComposerDrafts = { ...current, 'homepage-layout': createHomepageConfigRecord('homepage-layout', nextLayout, all.find((record) => record.id === 'homepage-layout')) };
      if (id === 'particle-text' || id === 'particle-heart' || id === 'economy-cards') {
        const config = id === 'particle-text' ? editableParticle(current[id], currentFeatures.text)
          : id === 'particle-heart' ? editableParticle(current[id], currentFeatures.heart)
            : editableEconomy(current[id], currentFeatures.economy);
        next[id] = createHomepageConfigRecord(id, { ...config, enabled: visible }, all.find((record) => record.id === id));
      }
      const block = homepageBlockDefinitions.find((definition) => definition.id === id);
      const sectionId = block && 'sectionId' in block ? block.sectionId : id;
      const section = all.find((record) => record.id === sectionId && record.contentType === 'section');
      if (section && section.isActive !== visible) next[section.id] = { ...section, isActive: visible };
      return next;
    });
    setMessage('');
    setError('');
  };

  const moveBlock = (id: HomepageBlockId, targetIndex: number) => {
    const order = [...layout.order];
    const previousIndex = order.indexOf(id);
    const boundedIndex = Math.max(0, Math.min(order.length - 1, targetIndex));
    if (previousIndex === boundedIndex) return;
    order.splice(previousIndex, 1);
    order.splice(boundedIndex, 0, id);
    updateConfig('homepage-layout', { ...layout, order });
    setMessage(`Blok přesunut na pozici ${boundedIndex + 1}.`);
  };

  const saveChanges = async (event: FormEvent) => {
    event.preventDefault();
    if (requestInFlight.current || !pendingCount || draft.recoveryCandidate) return;
    const snapshot = Object.values(drafts);
    try {
      snapshot.forEach(validateRecord);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Zkontrolujte vyplněná pole.');
      return;
    }
    requestInFlight.current = true;
    setSaving(true);
    setError('');
    setMessage('');
    let saved = 0;
    try {
      for (const item of snapshot) {
        await onSave(item);
        saved += 1;
        if (saved === snapshot.length) clearSavedDraft.current = true;
        setDrafts((current) => {
          const next = { ...current };
          delete next[item.id];
          return next;
        });
      }
      setMessage('Pořadí a nastavení úvodní stránky je uložené na serveru.');
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : 'Zkuste uložení znovu.';
      setError(saved ? `Uloženo ${saved} z ${snapshot.length} změn. Zbývající úpravy jsou v konceptu. ${detail}` : detail);
    } finally {
      requestInFlight.current = false;
      setSaving(false);
    }
  };

  const resetChanges = () => {
    if (!window.confirm('Zahodit rozpracované změny rozložení a nastavení úvodní stránky?')) return;
    setDrafts({});
    draft.resetBaseline({});
    setError('');
    setMessage('Rozpracované změny byly zahozené.');
  };

  const particle = selectedId === 'particle-heart' ? heartConfig : textConfig;
  const updateParticle = (patch: Partial<ParticleFeatureConfig>) => {
    updateConfig(selectedId === 'particle-heart' ? 'particle-heart' : 'particle-text', { ...particle, ...patch });
  };
  const updateCard = (id: string, patch: Partial<EconomyCardConfig>) => {
    updateConfig('economy-cards', { ...economyConfig, cards: economyConfig.cards.map((card) => card.id === id ? { ...card, ...patch } : card) });
  };

  return (
    <form className="admin-card homepage-composer" onSubmit={saveChanges} aria-labelledby="homepage-composer-title">
      <Row horizontal="between" vertical="center" gap="16" wrap>
        <Column gap="4" flex={1}>
          <h3 id="homepage-composer-title">Sestavení úvodní stránky</h3>
          <p className="form-help">Vyberte blok, upravte pořadí a ověřte výsledek v náhledu celé stránky.</p>
        </Column>
        <Row gap="8" wrap>
          <Button className="button secondary" variant="secondary" type="button" disabled={saving || !pendingCount} onClick={resetChanges}><RotateCcw size={16} /> Zahodit změny</Button>
          <Button className="button primary" type="submit" disabled={saving || !pendingCount || Boolean(draft.recoveryCandidate)}><Save size={16} /> {saving ? 'Ukládám…' : `Uložit změny${pendingCount ? ` (${pendingCount})` : ''}`}</Button>
        </Row>
      </Row>
      <AdminDraftStatus draft={draft} />
      {error && <p className="homepage-composer-error" role="alert">{error}</p>}
      {message && <p className="form-help" role="status">{message}</p>}
      <SplitView
        className="homepage-composer-split"
        fillWidth
        height="640px"
        m={{ height: 'fit' }}
        defaultSplit={0.38}
        minSplit={0.28}
        maxSplit={0.55}
        collapseBelow="m"
        labels={{ left: 'Bloky stránky', right: 'Nastavení bloku' }}
        leftPanel={
          <Column className="homepage-composer-blocks" overflowY="auto" gap="8" fill>
            <p className="form-help">Bloky přetáhněte myší nebo použijte šipky.</p>
            <ol className="homepage-composer-list">
              {layout.order.map((id, index) => {
                const block = homepageBlockDefinitions.find((definition) => definition.id === id)!;
                const visible = isHomepageBlockVisible(id, workingRecords);
                return (
                  <li
                    key={id}
                    className={selectedId === id ? 'is-selected' : ''}
                    draggable={!saving}
                    onDragStart={(event) => { setDraggedId(id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', id); }}
                    onDragEnd={() => setDraggedId(null)}
                    onDragOver={(event) => { if (draggedId && !saving) event.preventDefault(); }}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (draggedId && !saving) moveBlock(draggedId, index);
                      setDraggedId(null);
                    }}
                  >
                    <GripVertical size={16} aria-hidden="true" />
                    <ToggleButton className="homepage-composer-block" selected={selectedId === id} horizontal="start" fillWidth disabled={saving} onClick={() => setSelectedId(id)}>
                      <span><strong>{block.label}</strong><small>{index + 1}. blok · {visible ? 'zobrazený' : 'skrytý'}</small></span>
                    </ToggleButton>
                    <div className="homepage-composer-order">
                      <Button className="icon-tool" type="button" aria-label={`Posunout ${block.label} nahoru`} disabled={saving || index === 0} onClick={() => moveBlock(id, index - 1)}><ArrowUp size={15} /></Button>
                      <Button className="icon-tool" type="button" aria-label={`Posunout ${block.label} dolů`} disabled={saving || index === layout.order.length - 1} onClick={() => moveBlock(id, index + 1)}><ArrowDown size={15} /></Button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Column>
        }
        rightPanel={
          <Column className="homepage-composer-settings" overflowY="auto" gap="16" fill>
            <Column gap="4"><h4>{selected.label}</h4><p className="form-help">{selected.description}</p></Column>
            <fieldset disabled={saving}>
              <label className="checkbox-field homepage-composer-visible"><input type="checkbox" checked={isHomepageBlockVisible(selectedId, workingRecords)} onChange={(event) => setBlockVisibility(selectedId, event.target.checked)} />{isHomepageBlockVisible(selectedId, workingRecords) ? <Eye size={16} /> : <EyeOff size={16} />} Zobrazit blok na úvodní stránce</label>
              {(selectedId === 'particle-text' || selectedId === 'particle-heart') && (
                <Column gap="16">
                  <label>Částicový text<input value={particle.word} maxLength={24} required onChange={(event) => updateParticle({ word: event.target.value })} /><small>Nejvýše 24 znaků.</small></label>
                  <label>Vzhled<select value={particle.appearance} onChange={(event) => updateParticle({ appearance: event.target.value === 'dark' ? 'dark' : 'light' })}><option value="light">Světlá neon</option><option value="dark">Tmavá</option></select></label>
                  <label>Výška vizuálu v px<input type="number" min={96} max={480} value={particle.height ?? ''} placeholder="Automatická" onChange={(event) => updateParticle({ height: event.target.value === '' ? null : Number(event.target.value) })} /><small>Prázdné pole zachová výchozí responzivní výšku.</small></label>
                  <label className="checkbox-field"><input type="checkbox" checked={particle.pulse} onChange={(event) => updateParticle({ pulse: event.target.checked })} /> Jemné pulzování</label>
                </Column>
              )}
              {selectedId === 'economy-cards' && (
                <Column gap="16">
                  <p className="form-help">Při změně čísel zachovejte jejich zdroj a význam uvedený v projektu.</p>
                  {economyConfig.cards.map((card, index) => (
                    <div className="homepage-composer-economy-card" key={card.id}>
                      <Row horizontal="between" vertical="center" gap="12"><strong>Karta {index + 1}</strong><Button className="icon-tool danger" type="button" aria-label={`Odstranit kartu ${index + 1}`} disabled={economyConfig.cards.length === 1} onClick={() => updateConfig('economy-cards', { ...economyConfig, cards: economyConfig.cards.filter((item) => item.id !== card.id) })}><Trash2 size={15} /></Button></Row>
                      <label>Hodnota<input value={card.value} maxLength={100} required onChange={(event) => updateCard(card.id, { value: event.target.value })} /></label>
                      <label>Nadpis karty<input value={card.title} maxLength={180} required onChange={(event) => updateCard(card.id, { title: event.target.value })} /></label>
                      <label>Popis karty<textarea rows={4} value={card.description} maxLength={2000} required onChange={(event) => updateCard(card.id, { description: event.target.value })} /></label>
                      <label>Ikona<select value={card.icon} onChange={(event) => updateCard(card.id, { icon: economyIconOptions.find((option) => option.value === event.target.value)?.value ?? 'building' })}>{economyIconOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                    </div>
                  ))}
                  <Button className="button secondary" variant="secondary" type="button" disabled={economyConfig.cards.length >= 12} onClick={() => updateConfig('economy-cards', { ...economyConfig, cards: [...economyConfig.cards, { id: `economy-${crypto.randomUUID()}`, value: '', title: '', description: '', icon: 'hand-heart' }] })}><Plus size={16} /> Přidat kartu</Button>
                </Column>
              )}
              {onEditSection && (selected.editor === 'hero' || selected.editor === 'gallery' || 'sectionId' in selected) && (
                <Button className="button secondary" variant="secondary" type="button" onClick={() => onEditSection('sectionId' in selected ? selected.sectionId : selected.id)}>
                  {selected.editor === 'hero' ? 'Upravit bannery' : selected.editor === 'gallery' ? 'Upravit fotografie' : 'Upravit text sekce'}
                </Button>
              )}
              {selected.editor === 'fixed' && <p className="form-help">Zde můžete změnit pořadí a viditelnost tohoto bloku.</p>}
            </fieldset>
            {historyRecord && onRestored && (
              <fieldset disabled={saving || pendingCount > 0}>
                {pendingCount > 0 && <p className="form-help">Před obnovením verze uložte nebo zahoďte rozpracované změny.</p>}
                {historyId === 'homepage-layout' && <p className="form-help">Historie pořadí a viditelnosti bloků úvodní stránky.</p>}
                <AdminRevisionHistory
                  entityType="homepage"
                  entityId={historyRecord.id}
                  currentVersion={historyRecord.version}
                  currentUpdatedAt={historyRecord.updatedAt}
                  onRestored={(record) => {
                    if (!('contentType' in record)) return;
                    onRestored(record);
                    setMessage('Předchozí verze konfigurace byla obnovena.');
                  }}
                  onNotify={setMessage}
                />
              </fieldset>
            )}
          </Column>
        }
      />
    </form>
  );
}

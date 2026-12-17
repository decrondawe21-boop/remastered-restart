import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef } from 'react';

export type AdminDraftEntityType = 'news' | 'slide' | 'homepage';
export type AdminDraftSaveStatus = 'idle' | 'pending' | 'saved' | 'error';

export type AdminDraftCandidate<T> = {
  value: T;
  savedAt: string;
};

export type AdminDraftState<T> = {
  ready: boolean;
  dirty: boolean;
  status: AdminDraftSaveStatus;
  savedAt: string | null;
  error: string | null;
  recoveryCandidate: AdminDraftCandidate<T> | null;
  recoverDraft: () => void;
  discardRecovery: () => void;
  discardDraft: () => void;
  markSaved: (savedValue?: T) => void;
  resetBaseline: (nextValue?: T) => void;
  flushDraft: () => boolean;
  confirmLeave: () => boolean;
};

type Options<T> = {
  accountId: string | null | undefined;
  entityType: AdminDraftEntityType;
  entityId: string | null | undefined;
  value: T;
  serverValue?: T;
  sessionId?: string | number;
  onRecover: (value: T) => void;
  enabled?: boolean;
  debounceMs?: number;
  validate?: (value: unknown) => value is T;
};

type Envelope<T> = AdminDraftCandidate<T> & { schemaVersion: 1; scope: string };
type Session<T> = {
  key: string | null;
  scope: string;
  enabled: boolean;
  ready: boolean;
  value: T;
  serialized: string | null;
  serializationError: string | null;
  baseline: string | null;
  candidate: AdminDraftCandidate<T> | null;
  status: AdminDraftSaveStatus;
  savedAt: string | null;
  error: string | null;
  onRecover: (value: T) => void;
  validate?: (value: unknown) => value is T;
  serverValue?: T;
};

const STORAGE_PREFIX = 'restart:public-content-draft:v1:';
const STORAGE_ERROR = 'Koncept se nepodařilo uložit v tomto prohlížeči. Před odchodem uložte obsah na server.';

function serialize(value: unknown): { serialized: string | null; error: string | null } {
  try {
    const serialized = JSON.stringify(value, (_key, current: unknown) => {
      if (current && typeof current === 'object' && !Array.isArray(current)) {
        const record = current as Record<string, unknown>;
        return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
      }
      return current;
    });
    if (serialized === undefined) throw new Error('Unsupported draft');
    return { serialized, error: null };
  } catch {
    return { serialized: null, error: 'Rozpracovaný obsah nelze uložit do místního konceptu.' };
  }
}

function isDirty<T>(session: Session<T>) {
  return Boolean(session.serializationError) || session.serialized !== session.baseline;
}

// Public editor records are JSON objects. Reject malformed or incompatible local
// values before handing them back to a controlled editor.
function compatibleShape(reference: unknown, candidate: unknown): boolean {
  if (reference === undefined || reference === null) return true;
  if (Array.isArray(reference)) return Array.isArray(candidate);
  if (typeof reference !== 'object') return typeof candidate === typeof reference;
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
  const metadata = new Set(['version', 'updatedAt', 'createdAt', 'hasPublishedVersion']);
  return Object.entries(reference).every(([key, value]) => metadata.has(key) || compatibleShape(value, (candidate as Record<string, unknown>)[key]));
}

/** Local drafts are restricted to public content; do not use for client records. */
export function useAdminDraft<T>({
  accountId,
  entityType,
  entityId,
  value,
  serverValue,
  sessionId = 0,
  onRecover,
  enabled = true,
  debounceMs = 700,
  validate
}: Options<T>): AdminDraftState<T> {
  const scope = JSON.stringify([accountId, entityType, entityId]);
  const storageKey = accountId && entityId ? `${STORAGE_PREFIX}${encodeURIComponent(scope)}` : null;
  const encoded = serialize(value);
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  // Each editor opening has its own baseline and cleanup snapshot. Old cleanup
  // callbacks cannot accidentally persist the next entity or account's value.
  const session = useMemo<Session<T>>(() => ({
    key: storageKey, scope, enabled: enabled && Boolean(storageKey), ready: false,
    value, serialized: encoded.serialized, serializationError: encoded.error,
    baseline: serialize(serverValue === undefined ? value : serverValue).serialized, candidate: null, status: 'idle', savedAt: null,
    error: null, onRecover, validate, serverValue
    // Initial value intentionally belongs to this editor session, not each edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [storageKey, sessionId]);
  const activeSession = useRef(session);

  useLayoutEffect(() => {
    activeSession.current = session;
    session.enabled = enabled && Boolean(storageKey);
    session.value = value;
    session.serialized = encoded.serialized;
    session.serializationError = encoded.error;
    session.onRecover = onRecover;
    session.validate = validate;
    session.serverValue = serverValue;
  });

  const refresh = useCallback((target: Session<T>) => {
    if (activeSession.current === target) redraw();
  }, []);

  const removeStored = useCallback((target: Session<T>) => {
    if (!target.key || typeof window === 'undefined') return true;
    try {
      window.localStorage.removeItem(target.key);
      return true;
    } catch {
      target.error = 'Místní koncept se nepodařilo odstranit. Prohlížeč může po otevření nabídnout starší kopii.';
      target.status = 'error';
      return false;
    }
  }, []);

  const persist = useCallback((target: Session<T>, force = false) => {
    if ((!target.enabled && !force) || !target.key || typeof window === 'undefined') return true;
    if (!isDirty(target)) {
      if (target.ready && !target.candidate) {
        const removed = removeStored(target);
        if (removed) { target.status = 'idle'; target.savedAt = null; }
        return removed;
      }
      return true;
    }
    if (target.candidate) {
      target.error = 'Nejprve obnovte nebo zahoďte nalezený koncept. Nové úpravy zatím nejsou místně uložené.';
      target.status = 'error';
      refresh(target);
      return false;
    }
    if (target.serializationError || target.serialized === null) {
      target.error = target.serializationError || STORAGE_ERROR;
      target.status = 'error';
      refresh(target);
      return false;
    }
    try {
      const savedAt = new Date().toISOString();
      const envelope: Envelope<T> = { schemaVersion: 1, scope: target.scope, value: JSON.parse(target.serialized) as T, savedAt };
      window.localStorage.setItem(target.key, JSON.stringify(envelope));
      target.status = 'saved';
      target.savedAt = savedAt;
      target.error = null;
      refresh(target);
      return true;
    } catch {
      target.status = 'error';
      target.error = STORAGE_ERROR;
      refresh(target);
      return false;
    }
  }, [refresh, removeStored]);

  useEffect(() => {
    if (!session.enabled || !session.key || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(session.key);
      if (raw) {
        const stored = JSON.parse(raw) as Partial<Envelope<unknown>>;
        const valid = stored.schemaVersion === 1 && stored.scope === session.scope
          && typeof stored.savedAt === 'string' && Number.isFinite(Date.parse(stored.savedAt))
          && Object.prototype.hasOwnProperty.call(stored, 'value')
          && compatibleShape(session.value, stored.value)
          && (!session.validate || session.validate(stored.value));
        if (!valid) {
          session.error = 'Uložený místní koncept je neplatný a nelze jej obnovit.';
          session.status = 'error';
        } else if (serialize(stored.value).serialized !== session.baseline) {
          if (session.ready && serialize(stored.value).serialized === session.serialized && isDirty(session)) {
            session.candidate = null;
            session.savedAt = stored.savedAt as string;
            session.status = 'saved';
          } else {
            session.candidate = { value: stored.value as T, savedAt: stored.savedAt as string };
          }
        } else {
          removeStored(session);
        }
      }
    } catch {
      session.status = 'error';
      session.error = 'Místní koncepty nejsou dostupné nebo je uložená kopie poškozená. Úpravy ukládejte na server.';
    }
    session.ready = true;
    refresh(session);
    return () => { persist(session, true); };
  }, [session, enabled, persist, refresh, removeStored]);

  const dirty = enabled && Boolean(storageKey) && (Boolean(encoded.error) || encoded.serialized !== session.baseline);

  useEffect(() => {
    if (!session.enabled || !session.ready) return;
    if (!dirty) {
      if (!session.candidate) { persist(session); refresh(session); }
      return;
    }
    if (session.candidate) return;
    session.status = 'pending';
    session.error = null;
    refresh(session);
    const timeout = window.setTimeout(() => persist(session), Math.max(0, debounceMs));
    return () => window.clearTimeout(timeout);
  }, [session, enabled, encoded.serialized, encoded.error, dirty, debounceMs, persist, refresh, session.candidate]);

  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      persist(session);
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty, session, persist]);

  const flushDraft = useCallback(() => persist(session), [persist, session]);
  const discardRecovery = useCallback(() => {
    if (!removeStored(session)) { refresh(session); return; }
    session.candidate = null;
    session.error = null;
    session.status = 'idle';
    session.savedAt = null;
    refresh(session);
    if (isDirty(session)) persist(session);
  }, [session, removeStored, refresh, persist]);

  const resetBaseline = useCallback((nextValue?: T) => {
    const next = serialize(nextValue === undefined ? session.value : nextValue);
    session.baseline = next.serialized;
    if (nextValue !== undefined) {
      session.value = nextValue;
      session.serialized = next.serialized;
      session.serializationError = next.error;
    }
    session.candidate = null;
    session.savedAt = null;
    session.status = next.error ? 'error' : 'idle';
    session.error = next.error;
    removeStored(session);
    refresh(session);
  }, [session, removeStored, refresh]);

  const markSaved = useCallback((savedValue?: T) => {
    const saved = serialize(savedValue === undefined ? session.value : savedValue);
    if (saved.error) { session.error = saved.error; session.status = 'error'; refresh(session); return; }
    session.baseline = saved.serialized;
    session.candidate = null;
    session.status = 'idle';
    session.savedAt = null;
    session.error = null;
    // A request can finish after the user has typed again. Keep that latest
    // value as a new local draft against the snapshot the server just saved.
    if (isDirty(session)) persist(session);
    else removeStored(session);
    refresh(session);
  }, [session, persist, removeStored, refresh]);

  const recoverDraft = useCallback(() => {
    const candidate = session.candidate;
    if (!candidate) return;
    if (isDirty(session) && !window.confirm('Obnovení nalezeného konceptu nahradí současné rozpracované úpravy. Pokračovat?')) return;
    let recovered = candidate.value;
    if (session.serverValue && typeof session.serverValue === 'object' && candidate.value && typeof candidate.value === 'object') {
      const current = session.serverValue as Record<string, unknown>;
      const previous = candidate.value as Record<string, unknown>;
      const changedVersion = current.version !== undefined && current.version !== previous.version;
      const changedTimestamp = typeof current.updatedAt === 'string' && current.updatedAt !== previous.updatedAt;
      if ((changedVersion || changedTimestamp) && !window.confirm('Na serveru je novější verze než základ místního konceptu. Obnovit místní text a další úpravy přes tuto novější verzi? Při příštím uložení nahradí její obsah.')) return;
      recovered = { ...previous, id: current.id, version: current.version, updatedAt: current.updatedAt,
        ...(Object.prototype.hasOwnProperty.call(current, 'hasPublishedVersion') ? { hasPublishedVersion: current.hasPublishedVersion } : {}) } as T;
      session.baseline = serialize(session.serverValue).serialized;
    }
    session.onRecover(recovered);
    session.candidate = null;
    session.savedAt = candidate.savedAt;
    session.status = 'saved';
    session.error = null;
    refresh(session);
  }, [session, refresh]);

  const confirmLeave = useCallback(() => {
    if (!session.enabled || !isDirty(session)) return true;
    if (!persist(session)) return false;
    return window.confirm('Máte změny, které ještě nejsou uložené na serveru. Místní koncept zůstane v tomto prohlížeči pro váš účet. Opravdu odejít?');
  }, [session, persist]);

  return {
    ready: enabled && session.enabled && session.ready,
    dirty, status: session.status, savedAt: session.savedAt, error: session.error,
    recoveryCandidate: session.candidate, recoverDraft, discardRecovery,
    discardDraft: resetBaseline, resetBaseline, markSaved, flushDraft, confirmLeave
  };
}

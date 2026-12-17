import { useEffect, useState } from 'react';
import { getClientStats, type ApiClientStats } from './api';

const dateFormat = new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', dateStyle: 'medium' });

export default function ClientStat() {
  const [stats, setStats] = useState<ApiClientStats | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    let pending: AbortController | null = null;

    const refresh = async () => {
      if (pending || document.visibilityState === 'hidden') return;
      const controller = new AbortController();
      pending = controller;
      const timeout = window.setTimeout(() => controller.abort(), 10_000);
      try {
        const next = await getClientStats(controller.signal);
        if (active) {
          setStats(next);
          setUnavailable(false);
        }
      } catch {
        if (active) setUnavailable(true);
      } finally {
        window.clearTimeout(timeout);
        if (pending === controller) pending = null;
      }
    };

    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 60_000);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      pending?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  return (
    <div className="client-stat" role="status" aria-atomic="true">
      <strong aria-label={stats ? undefined : unavailable ? 'Počet není dostupný' : 'Načítám počet klientů'}>
        {stats ? stats.registeredClients.toLocaleString('cs-CZ') : unavailable ? '—' : '…'}
      </strong>
      <span>klientů v evidenci</span>
      {stats && <small>Stav k <time dateTime={stats.updatedAt}>{dateFormat.format(new Date(stats.updatedAt))}</time></small>}
      {unavailable && <small>{stats ? 'Aktualizace se nezdařila; zobrazen poslední ověřený stav.' : 'Počet je dočasně nedostupný.'}</small>}
    </div>
  );
}

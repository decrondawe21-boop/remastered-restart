import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { getSiteSettings, updateSiteSettings, type ApiSiteSettings, type ApiSiteSettingsUpdate } from './api';
import publicContact from './publicContact.json';

export const defaultSiteSettings: ApiSiteSettings = {
  organizationName: 'REST||ART Integrace',
  seoTitle: 'RESTART Integrace | REST||ART - oficiální projekt druhých šancí',
  seoDescription: 'RESTART Integrace (REST||ART) je oficiální projekt druhých šancí. Pomáhá lidem v sociální krizi znovu získat stabilitu, práci, bydlení a důstojnost.',
  publicContact: { ...publicContact },
  updatedAt: null
};

type SiteSettingsContextValue = {
  settings: ApiSiteSettings;
  loading: boolean;
  error: string | null;
  saveSettings: (patch: ApiSiteSettingsUpdate) => Promise<ApiSiteSettings>;
};

const SiteSettingsContext = createContext<SiteSettingsContextValue | null>(null);

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(defaultSiteSettings);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const savedVersion = useRef(0);
  const pendingSave = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    const initialVersion = savedVersion.current;
    getSiteSettings()
      .then((loaded) => {
        if (active && savedVersion.current === initialVersion) {
          setSettings(loaded);
          setError(null);
        }
      })
      .catch((reason) => {
        if (active && savedVersion.current === initialVersion) {
          setError(reason instanceof Error ? reason.message : 'Nastavení webu se nepodařilo načíst.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const saveSettings = useCallback((patch: ApiSiteSettingsUpdate) => {
    const operation = pendingSave.current
      .then(() => updateSiteSettings(patch))
      .then((saved) => {
        savedVersion.current += 1;
        setSettings(saved);
        setError(null);
        return saved;
      })
      .catch((reason) => {
        setError(reason instanceof Error ? reason.message : 'Nastavení webu se nepodařilo uložit.');
        throw reason;
      });
    pendingSave.current = operation.catch(() => undefined);
    return operation;
  }, []);

  return (
    <SiteSettingsContext.Provider value={{ settings, loading, error, saveSettings }}>
      {children}
    </SiteSettingsContext.Provider>
  );
}

export function useSiteSettings() {
  const context = useContext(SiteSettingsContext);
  if (!context) throw new Error('useSiteSettings requires SiteSettingsProvider.');
  return context;
}

import { BriefcaseBusiness, Building2, HandHeart, Heart, Home, ShieldCheck, TrendingUp, Users } from 'lucide-react';
import type { ApiHomepageContentItem } from './api';
import { realityCards } from './content';
import type { ParticleAppearance } from './components/ri';

export const homepageBlockDefinitions = [
  { id: 'hero', label: 'Úvodní bannery', description: 'Slideshow a hlavní sdělení projektu.', editor: 'hero' },
  { id: 'particle-text', label: 'Druhá šance · částicový text', description: 'JAILBREAK a světelný text.', editor: 'feature' },
  { id: 'gallery', label: 'Fotografie z praxe', description: 'Slideshow veřejné fotogalerie.', editor: 'gallery' },
  { id: 'streetwise', label: 'STREETWISE', description: 'Zázemí a první kontakt.', editor: 'section', sectionId: 'streetwise' },
  { id: 'stats', label: 'Základní čísla', description: 'Přehled základních údajů projektu.', editor: 'fixed' },
  { id: 'green-band', label: 'Jak pracujeme', description: 'Zelený pruh s odkazem na přístup projektu.', editor: 'section', sectionId: 'green-band' },
  { id: 'reveal', label: 'Představení projektu', description: 'Krátké vizuální představení.', editor: 'fixed' },
  { id: 'reality', label: 'Realita bez filtru', description: 'Východiska a důvod vzniku projektu.', editor: 'fixed' },
  { id: 'economy-cards', label: 'Ekonomika druhé šance', description: 'Srovnání nákladů a přínosů.', editor: 'feature', sectionId: 'economy' },
  { id: 'solution', label: 'Principy řešení', description: 'Propojení, příběhy a odpovědnost.', editor: 'section', sectionId: 'solution' },
  { id: 'impact', label: 'Dopad projektu', description: 'Ukazatele a cíle projektu.', editor: 'section', sectionId: 'impact' },
  { id: 'seo', label: 'O projektu', description: 'Veřejné shrnutí a oblasti podpory.', editor: 'section', sectionId: 'seo' },
  { id: 'video', label: 'Video o projektu', description: 'Animace a aktuální upoutávka.', editor: 'fixed' },
  { id: 'particle-heart', label: 'Partnerství · částicové srdce', description: 'Výzva k zapojení a pulzující srdce.', editor: 'feature', sectionId: 'partners' },
  { id: 'links', label: 'Rozcestník', description: 'Hlavní vstupní cesty webem.', editor: 'fixed' },
  { id: 'news', label: 'Poslední zprávy', description: 'Nejnovější publikované aktuality.', editor: 'fixed' }
] as const;

export type HomepageBlockId = (typeof homepageBlockDefinitions)[number]['id'];
export type HomepageConfigId = 'particle-text' | 'particle-heart' | 'economy-cards' | 'homepage-layout';
export type HomepageLayout = { order: HomepageBlockId[]; hidden: HomepageBlockId[] };
export type ParticleFeatureConfig = {
  word: string;
  appearance: ParticleAppearance;
  enabled: boolean;
  pulse: boolean;
  height: number | null;
};

export const economyIconOptions = [
  { value: 'building', label: 'Budova', icon: Building2 },
  { value: 'hand-heart', label: 'Podpora', icon: HandHeart },
  { value: 'trending-up', label: 'Růst', icon: TrendingUp },
  { value: 'users', label: 'Lidé', icon: Users },
  { value: 'briefcase', label: 'Práce', icon: BriefcaseBusiness },
  { value: 'home', label: 'Bydlení', icon: Home },
  { value: 'shield', label: 'Stabilita', icon: ShieldCheck },
  { value: 'heart', label: 'Srdce', icon: Heart }
] as const;

export type EconomyIcon = (typeof economyIconOptions)[number]['value'];
export type EconomyCardConfig = { id: string; value: string; title: string; description: string; icon: EconomyIcon };
export type EconomyFeatureConfig = { enabled: boolean; cards: EconomyCardConfig[] };
export type HomepageFeatures = {
  text: ParticleFeatureConfig;
  heart: ParticleFeatureConfig;
  economy: EconomyFeatureConfig;
};

const defaultCardIcons: EconomyIcon[] = ['building', 'hand-heart', 'trending-up'];
const defaultBlockOrder = homepageBlockDefinitions.map((block) => block.id);

export function defaultHomepageFeatures(): HomepageFeatures {
  return {
    text: { word: 'DRUHÁ ŠANCE', appearance: 'light', enabled: true, pulse: false, height: null },
    heart: { word: 'DRUHÁ ŠANCE', appearance: 'light', enabled: true, pulse: true, height: null },
    economy: {
      enabled: true,
      cards: realityCards.map((item, index) => ({
        id: `economy-${index + 1}`,
        value: item.value,
        title: item.title,
        description: item.text,
        icon: defaultCardIcons[index % defaultCardIcons.length]
      }))
    }
  };
}

export function isHomepageBlockId(value: unknown): value is HomepageBlockId {
  return homepageBlockDefinitions.some((block) => block.id === value);
}

function configObject(record?: ApiHomepageContentItem): Record<string, unknown> {
  if (!record) return {};
  try {
    const value: unknown = JSON.parse(record.body);
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function configRecord(records: ApiHomepageContentItem[], id: HomepageConfigId) {
  return records.find((record) => record.contentType === 'config' && record.id === id);
}

function stringValue(value: unknown, fallback: string, maxLength: number) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : fallback;
}

function particleConfig(record: ApiHomepageContentItem | undefined, fallback: ParticleFeatureConfig): ParticleFeatureConfig {
  const config = configObject(record);
  return {
    word: stringValue(config.word, fallback.word, 24),
    appearance: config.appearance === 'dark' || config.appearance === 'light' ? config.appearance : fallback.appearance,
    enabled: record?.isActive !== false && config.enabled !== false,
    pulse: typeof config.pulse === 'boolean' ? config.pulse : fallback.pulse,
    height: typeof config.height === 'number' && Number.isFinite(config.height)
      ? Math.min(480, Math.max(96, config.height))
      : null
  };
}

export function getHomepageFeatures(records: ApiHomepageContentItem[] = []): HomepageFeatures {
  const fallback = defaultHomepageFeatures();
  const economyRecord = configRecord(records, 'economy-cards');
  const economy = configObject(economyRecord);
  const cards = Array.isArray(economy.cards)
    ? economy.cards.slice(0, 12).flatMap((raw, index): EconomyCardConfig[] => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
        const card = raw as Record<string, unknown>;
        const defaultCard = fallback.economy.cards[index % fallback.economy.cards.length];
        const icon = economyIconOptions.find((option) => option.value === card.icon)?.value ?? defaultCard.icon;
        return [{
          id: stringValue(card.id, `economy-${index + 1}`, 120),
          value: stringValue(card.value, defaultCard.value, 100),
          title: stringValue(card.title, defaultCard.title, 180),
          description: stringValue(card.description, defaultCard.description, 2000),
          icon
        }];
      })
    : fallback.economy.cards;
  return {
    text: particleConfig(configRecord(records, 'particle-text'), fallback.text),
    heart: particleConfig(configRecord(records, 'particle-heart'), fallback.heart),
    economy: { enabled: economyRecord?.isActive !== false && economy.enabled !== false, cards: cards.length ? cards : fallback.economy.cards }
  };
}

export function getHomepageLayout(records: ApiHomepageContentItem[] = []): HomepageLayout {
  const record = configRecord(records, 'homepage-layout');
  const config: Record<string, unknown> = record?.isActive === false ? {} : configObject(record);
  const savedOrder = Array.isArray(config.order) ? config.order.filter(isHomepageBlockId) : [];
  const order = [...new Set([...savedOrder, ...defaultBlockOrder])];
  const hidden = Array.isArray(config.hidden) ? [...new Set(config.hidden.filter(isHomepageBlockId))] : [];
  return { order, hidden };
}

export function isHomepageBlockVisible(id: HomepageBlockId, records: ApiHomepageContentItem[] = []) {
  if (getHomepageLayout(records).hidden.includes(id)) return false;
  const features = getHomepageFeatures(records);
  if (id === 'particle-text' && !features.text.enabled) return false;
  if (id === 'particle-heart' && !features.heart.enabled) return false;
  if (id === 'economy-cards' && !features.economy.enabled) return false;
  const definition = homepageBlockDefinitions.find((block) => block.id === id);
  const sectionId = definition && 'sectionId' in definition ? definition.sectionId : id;
  return records.find((record) => record.contentType === 'section' && record.id === sectionId)?.isActive !== false;
}

export function createHomepageConfigRecord(
  id: HomepageConfigId,
  value: ParticleFeatureConfig | EconomyFeatureConfig | HomepageLayout,
  existing?: ApiHomepageContentItem
): ApiHomepageContentItem {
  const title = id === 'homepage-layout' ? 'Pořadí úvodní stránky' : homepageBlockDefinitions.find((block) => block.id === id)?.label ?? id;
  return {
    ...existing,
    id,
    contentType: 'config',
    label: existing?.label || 'Nastavení úvodní stránky',
    title,
    body: JSON.stringify(value),
    imageUrl: existing?.imageUrl || '',
    ctaLabel: existing?.ctaLabel || '',
    ctaHref: existing?.ctaHref || '',
    sortOrder: existing?.sortOrder ?? 0,
    isActive: 'enabled' in value ? value.enabled : true,
    updatedAt: existing?.updatedAt || ''
  };
}

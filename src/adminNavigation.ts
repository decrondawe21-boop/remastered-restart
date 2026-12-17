import type { ComponentType } from 'react';
import {
  Bell,
  ClipboardList,
  FileStack,
  FolderOpen,
  Image as ImageIcon,
  LayoutDashboard,
  Newspaper,
  PackageOpen,
  Palette,
  Settings,
  Star,
  UserCog,
  Users,
  Wrench
} from 'lucide-react';

type NavigationIcon = ComponentType<{ size?: number; strokeWidth?: number }>;
export type AdminArea = 'overview' | 'clients' | 'content' | 'management';

export const adminNavItems = [
  { id: 'dashboard', area: 'overview', label: 'Dashboard', text: 'Statistiky a rychlé akce', icon: LayoutDashboard },
  { id: 'news', area: 'content', label: 'Aktuality', text: 'Publikace a archiv', icon: Newspaper },
  { id: 'content', area: 'content', label: 'Obsah webu', text: 'Hero, galerie a veřejné sekce', icon: FileStack },
  { id: 'clients', area: 'clients', label: 'Klienti', text: 'Seznam, detail, stav', icon: Users },
  { id: 'forms', area: 'clients', label: 'Tiskové formuláře', text: 'Šablony a exporty', icon: ClipboardList },
  { id: 'tools', area: 'clients', label: 'Tools', text: 'ID, čárové kódy, QR', icon: Wrench },
  { id: 'codeArchive', area: 'clients', label: 'Archiv kódů', text: 'CSV, čárové kódy, QR', icon: FolderOpen },
  { id: 'media', area: 'content', label: 'Média', text: 'Obrázky a dokumenty', icon: ImageIcon },
  { id: 'designSystem', area: 'content', label: 'Design systém', text: 'Vizuální knihovna a pravidla', icon: Palette },
  { id: 'materialOffers', area: 'management', label: 'Materiální dary', text: 'Oblečení, vybavení a knihy', icon: PackageOpen },
  { id: 'users', area: 'management', label: 'Uživatelé a role', text: 'Admin, editor, user', icon: UserCog },
  { id: 'notifications', area: 'overview', label: 'Notifikace', text: 'Zprávy a upozornění', icon: Bell },
  { id: 'settings', area: 'management', label: 'Nastavení', text: 'Branding, SEO, bezpečnost', icon: Settings }
] as const satisfies ReadonlyArray<{ id: string; area: AdminArea; label: string; text: string; icon: NavigationIcon }>;

export type AdminSection = (typeof adminNavItems)[number]['id'];

export const adminAreas = [
  { id: 'overview', label: 'Přehled', icon: LayoutDashboard },
  { id: 'clients', label: 'Klienti', icon: Users },
  { id: 'content', label: 'Obsah webu', icon: FileStack },
  { id: 'management', label: 'Správa', icon: Settings }
] as const satisfies ReadonlyArray<{ id: AdminArea; label: string; icon: NavigationIcon }>;

export const adminContentTabs = [
  { id: 'hero', label: 'Úvodní hero', text: 'Bannery na úvodní stránce', icon: Star },
  { id: 'gallery', label: 'Galerie webu', text: 'Fotografie a jejich pořadí', icon: ImageIcon },
  { id: 'sections', label: 'Další sekce', text: 'Texty a veřejné bloky', icon: FileStack }
] as const;

export type ContentEditorTab = (typeof adminContentTabs)[number]['id'];

type AdminEntityTarget = {
  clientId?: string;
  newsId?: string;
  commentId?: string;
  userId?: string;
  notificationId?: string;
  documentId?: string;
  applicationId?: string;
  materialOfferId?: string;
  templateId?: string;
};

export type AdminNavigationTarget = AdminEntityTarget & {
  tab: AdminSection;
  contentTab?: ContentEditorTab;
};

export type AdminNavigationState = AdminNavigationTarget & {
  contentTab: ContentEditorTab;
};

const entityQueryFields: Array<{
  field: keyof AdminEntityTarget;
  query: string;
  sections: AdminSection[];
}> = [
  { field: 'clientId', query: 'client', sections: ['clients', 'forms', 'tools'] },
  { field: 'newsId', query: 'news', sections: ['news'] },
  { field: 'commentId', query: 'comment', sections: ['news'] },
  { field: 'userId', query: 'user', sections: ['users'] },
  { field: 'notificationId', query: 'notification', sections: ['notifications'] },
  { field: 'documentId', query: 'document', sections: ['forms'] },
  { field: 'applicationId', query: 'application', sections: ['users'] },
  { field: 'materialOfferId', query: 'offer', sections: ['materialOffers'] },
  { field: 'templateId', query: 'template', sections: ['forms'] }
];

export function isAdminSection(value: unknown): value is AdminSection {
  return adminNavItems.some((item) => item.id === value);
}

export function isContentEditorTab(value: unknown): value is ContentEditorTab {
  return adminContentTabs.some((item) => item.id === value);
}

export function normalizeAdminNavigation(target: AdminNavigationTarget): AdminNavigationState {
  const tab = isAdminSection(target.tab) ? target.tab : 'dashboard';
  const contentTab = tab === 'content' && isContentEditorTab(target.contentTab) ? target.contentTab : 'hero';
  const entities: AdminEntityTarget = {};
  for (const { field, sections } of entityQueryFields) {
    const value = target[field]?.trim();
    if (value && sections.includes(tab)) entities[field] = value;
  }
  if (!entities.newsId) delete entities.commentId;
  return { tab, contentTab, ...entities };
}

export function parseAdminHref(href: string): AdminNavigationState | null {
  const path = href.trim().replace(/^#(?=\/)/, '');
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  const url = new URL(path, 'https://restart-integrace.invalid');
  if (url.pathname.replace(/\/$/, '') !== '/admin') return null;
  const tabValue = url.searchParams.get('tab');
  const contentValue = url.searchParams.get('content');
  const entities: AdminEntityTarget = {};
  for (const { field, query } of entityQueryFields) {
    entities[field] = url.searchParams.get(query) ?? undefined;
  }
  return normalizeAdminNavigation({
    tab: isAdminSection(tabValue) ? tabValue : 'dashboard',
    contentTab: isContentEditorTab(contentValue) ? contentValue : 'hero',
    ...entities
  });
}

export function formatAdminHref(target: AdminNavigationTarget): string {
  const navigation = normalizeAdminNavigation(target);
  const query = new URLSearchParams();
  if (navigation.tab !== 'dashboard') query.set('tab', navigation.tab);
  if (navigation.tab === 'content') query.set('content', navigation.contentTab);
  for (const { field, query: key } of entityQueryFields) {
    const value = navigation[field];
    if (value) query.set(key, value);
  }
  const search = query.toString();
  return search ? `/admin?${search}` : '/admin';
}

export function readAdminNavigation(location?: Pick<Location, 'pathname' | 'search' | 'hash'>): AdminNavigationState {
  const currentLocation = location ?? (typeof window === 'undefined' ? undefined : window.location);
  if (!currentLocation) return { tab: 'dashboard', contentTab: 'hero' };
  const href = currentLocation.hash.startsWith('#/')
    ? currentLocation.hash
    : `${currentLocation.pathname}${currentLocation.search}`;
  return parseAdminHref(href) ?? { tab: 'dashboard', contentTab: 'hero' };
}

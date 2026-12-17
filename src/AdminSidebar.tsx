import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@once-ui-system/core/components/Avatar';
import { Column } from '@once-ui-system/core/components/Column';
import { Drawer } from '@once-ui-system/core/components/Drawer';
import { HoverCard } from '@once-ui-system/core/components/HoverCard';
import { IconButton } from '@once-ui-system/core/components/IconButton';
import { Row } from '@once-ui-system/core/components/Row';
import { Text } from '@once-ui-system/core/components/Text';
import { Tooltip } from '@once-ui-system/core/components/Tooltip';
import { ToggleButton } from '@once-ui-system/core/components/ToggleButton';
import { LayoutProvider } from '@once-ui-system/core/contexts';
import { Globe, LogOut, Menu, X } from 'lucide-react';
import { adminAreas, adminContentTabs, adminNavItems, type AdminSection, type ContentEditorTab } from './adminNavigation';
import './admin-sidebar.css';

export { adminNavItems, type AdminSection } from './adminNavigation';

type AdminSidebarProps = {
  active: AdminSection;
  onSelect: (id: AdminSection) => void;
  activeContentTab?: ContentEditorTab;
  onContentTabSelect?: (tab: ContentEditorTab) => void;
  counts?: Partial<Record<AdminSection, number>>;
  account: { name: string; email: string };
  onLogout: () => void;
};

export default function AdminSidebar({
  active,
  onSelect,
  activeContentTab = 'hero',
  onContentTabSelect,
  counts = {},
  account,
  onLogout
}: AdminSidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const currentItem = adminNavItems.find((item) => item.id === active) ?? adminNavItems[0];
  const currentArea = adminAreas.find((area) => area.id === currentItem.area) ?? adminAreas[0];
  const areaItems = adminNavItems.filter((item) => item.area === currentArea.id);
  const initials = account.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase('cs-CZ') || 'RI';

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1051px)');
    const closeOnDesktop = () => {
      if (desktop.matches) setMenuOpen(false);
    };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  const selectSection = (id: AdminSection) => {
    onSelect(id);
    setMenuOpen(false);
  };

  const renderPanels = (mobile: boolean) => (
    <Row
      as={mobile ? 'div' : 'aside'}
      aria-label={mobile ? 'Navigace administrace' : 'Admin menu'}
      className={`admin-nav-theme admin-nav-panels ${mobile ? 'admin-nav-mobile-panels' : 'admin-nav-desktop'}`}
      theme="light"
      themeBorder="conservative"
      themeSurface="filled"
      themeSolid="color"
      data-brand="emerald"
      data-accent="yellow"
      data-neutral="sand"
      fillWidth
    >
      <Column className="admin-nav-rail" horizontal="center" gap="24">
        <Avatar
          src="/images/brand/restart-integrace-standard-tree-mark.png"
          size="l"
          className="admin-nav-brand-mark"
          aria-label="REST||ART Integrace"
        />
        <Column as="nav" aria-label="Oblasti administrace" gap="12">
          {adminAreas.map((area) => {
            const AreaIcon = area.icon;
            return (
              <HoverCard
                key={area.id}
                placement="right"
                offsetDistance="8"
                trigger={
                  <ToggleButton
                    selected={currentArea.id === area.id}
                    className="admin-nav-area"
                    aria-label={`Oblast ${area.label}`}
                    onClick={() => {
                      const firstItem = adminNavItems.find((item) => item.area === area.id);
                      if (firstItem) onSelect(firstItem.id);
                    }}
                  >
                    <AreaIcon size={21} />
                  </ToggleButton>
                }
              >
                <Tooltip
                  label={area.label}
                  className="admin-nav-theme admin-nav-area-tooltip"
                  theme="light"
                  data-brand="emerald"
                  data-neutral="sand"
                />
              </HoverCard>
            );
          })}
        </Column>
        <IconButton className="admin-nav-public-link" variant="ghost" href="/" aria-label="Veřejný web" title="Veřejný web">
          <Globe size={20} />
        </IconButton>
      </Column>
      <Column className="admin-nav-pane" flex={1}>
        <Column className="admin-nav-heading" gap="4">
          <Text variant="label-strong-s" className="admin-nav-brand">REST||ART Integrace</Text>
          <Text variant="body-default-xs" className="admin-nav-muted">Administrace</Text>
        </Column>
        <Column className="admin-nav-section" gap="12" flex={1}>
          <Text as="h2" variant="label-strong-m" className="admin-nav-area-heading">{currentArea.label}</Text>
          <Column as="nav" aria-label={currentArea.label} gap="4">
            {areaItems.map((item) => {
              const ItemIcon = item.icon;
              return (
                <Column key={item.id} gap="4" fillWidth>
                  <ToggleButton
                    className="admin-nav-item"
                    selected={active === item.id}
                    aria-current={active === item.id ? 'page' : undefined}
                    fillWidth
                    horizontal="start"
                    onClick={() => selectSection(item.id)}
                  >
                    <Row gap="8" vertical="center" fillWidth>
                      <ItemIcon size={18} />
                      <Column className="admin-nav-item-copy" gap="4" flex={1}>
                        <Text variant="label-strong-s">{item.label}</Text>
                        <Text variant="body-default-xs" className="admin-nav-item-description">{item.text}</Text>
                      </Column>
                      {counts[item.id] !== undefined && (
                        <Text variant="label-strong-xs" className="admin-nav-count">{counts[item.id]}</Text>
                      )}
                    </Row>
                  </ToggleButton>
                  {item.id === 'content' && onContentTabSelect && (
                    <Column as="nav" className="admin-nav-content-children" aria-label="Úpravy obsahu" gap="4">
                      {adminContentTabs.map((contentTab) => {
                        const ContentIcon = contentTab.icon;
                        const selected = active === 'content' && activeContentTab === contentTab.id;
                        return (
                          <ToggleButton
                            key={contentTab.id}
                            className="admin-nav-content-child"
                            selected={selected}
                            aria-current={selected ? 'location' : undefined}
                            horizontal="start"
                            fillWidth
                            onClick={() => {
                              onContentTabSelect(contentTab.id);
                              setMenuOpen(false);
                            }}
                          >
                            <Row gap="8" vertical="center"><ContentIcon size={15} /><Text variant="label-default-xs">{contentTab.label}</Text></Row>
                          </ToggleButton>
                        );
                      })}
                    </Column>
                  )}
                </Column>
              );
            })}
          </Column>
        </Column>
        <Column as="footer" className="admin-nav-account" gap="12">
          <Row gap="8" vertical="center" fillWidth>
            <Avatar value={initials} size="m" aria-label={`Účet ${account.name}`} />
            <Column className="admin-nav-account-copy" gap="4" flex={1}>
              <Text variant="label-strong-s" truncate title={account.name}>{account.name}</Text>
              <Text variant="body-default-xs" truncate title={account.email} className="admin-nav-muted">{account.email}</Text>
            </Column>
          </Row>
          <ToggleButton className="admin-nav-logout" horizontal="start" fillWidth onClick={onLogout}>
            <Row gap="8" vertical="center"><LogOut size={16} /><Text variant="label-default-s">Odhlásit</Text></Row>
          </ToggleButton>
        </Column>
      </Column>
    </Row>
  );

  return (
    <LayoutProvider>
      <Column
        className="admin-nav-theme admin-navigation"
        theme="light"
        themeBorder="conservative"
        themeSurface="filled"
        data-brand="emerald"
        data-accent="yellow"
        data-neutral="sand"
        fillWidth
      >
        {renderPanels(false)}
        <Row className="admin-nav-mobile-bar" gap="12" vertical="center">
          <IconButton
            ref={menuButtonRef}
            className="admin-nav-menu-button"
            variant="secondary"
            aria-label="Menu administrace"
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={21} />
          </IconButton>
          <Column gap="4">
            <Text variant="body-default-xs" className="admin-nav-muted">{currentArea.label}</Text>
            <Text variant="label-strong-s">{currentItem.label}</Text>
          </Column>
        </Row>
        <Drawer
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          side="left"
          size="m"
          title="Menu administrace"
          closeLabel="Zavřít menu"
          showClose={false}
          flush
          returnFocusRef={menuButtonRef}
          className="admin-nav-theme admin-nav-drawer"
          theme="light"
          themeBorder="conservative"
          themeSurface="filled"
          data-brand="emerald"
          data-accent="yellow"
          data-neutral="sand"
        >
          <Row className="admin-nav-drawer-heading" horizontal="between" vertical="center" gap="12">
            <Text variant="label-strong-m">Menu administrace</Text>
            <IconButton className="admin-nav-close" variant="tertiary" aria-label="Zavřít menu" onClick={() => setMenuOpen(false)}>
              <X size={20} />
            </IconButton>
          </Row>
          {renderPanels(true)}
        </Drawer>
      </Column>
    </LayoutProvider>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  formatAdminHref,
  readAdminNavigation,
  type AdminNavigationTarget,
  type AdminSection,
  type ContentEditorTab
} from './adminNavigation';

export function useAdminNavigation() {
  const [navigation, setNavigation] = useState(() => readAdminNavigation());

  useEffect(() => {
    const syncNavigation = () => setNavigation(readAdminNavigation());
    window.addEventListener('popstate', syncNavigation);
    window.addEventListener('hashchange', syncNavigation);
    return () => {
      window.removeEventListener('popstate', syncNavigation);
      window.removeEventListener('hashchange', syncNavigation);
    };
  }, []);

  const navigateAdmin = useCallback((target: AdminNavigationTarget, options: { replace?: boolean; skipGuard?: boolean } = {}) => {
    const href = formatAdminHref(target);
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (href === currentHref) return true;
    if (!options.skipGuard && !window.dispatchEvent(new CustomEvent('restart:admin-before-leave', { cancelable: true }))) return false;
    if (options.replace) {
      window.history.replaceState(window.history.state, '', href);
    } else {
      window.history.pushState(window.history.state, '', href);
    }
    window.dispatchEvent(new PopStateEvent('popstate'));
    return true;
  }, []);

  const selectAdminTab = useCallback((tab: AdminSection) => {
    return navigateAdmin({ ...readAdminNavigation(), tab });
  }, [navigateAdmin]);

  const setContentEditorTab = useCallback((contentTab: ContentEditorTab) => {
    return navigateAdmin({ tab: 'content', contentTab });
  }, [navigateAdmin]);

  return {
    activeTab: navigation.tab,
    contentEditorTab: navigation.contentTab,
    navigation,
    selectAdminTab,
    setContentEditorTab,
    navigateAdmin
  };
}

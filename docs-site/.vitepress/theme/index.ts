import DefaultTheme from 'vitepress/theme';
import type { EnhanceAppContext } from 'vitepress';
import { h } from 'vue';
import ImageZoom from './ImageZoom.vue';
import OldVersionBanner from './OldVersionBanner.vue';
import VersionSwitcher from './VersionSwitcher.vue';
import { movedTo } from './redirects';

export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'layout-top': () => h(OldVersionBanner),
      'nav-bar-content-after': () => h(VersionSwitcher),
      'nav-screen-content-after': () => h(VersionSwitcher),
      'layout-bottom': () => h(ImageZoom),
    }),
  enhanceApp({ router }: EnhanceAppContext) {
    if (typeof window === 'undefined') return;
    // A saved link to a page or section that moved: go to where it is now.
    const first = movedTo(window.location.href, window.location.origin);
    if (first) window.location.replace(first);
    window.addEventListener('hashchange', () => {
      const to = movedTo(window.location.href, window.location.origin);
      if (to) window.location.replace(to);
    });
    router.onBeforeRouteChange = (to) => {
      const target = movedTo(to, window.location.origin);
      if (!target) return;
      void router.go(target);
      return false;
    };
  },
};

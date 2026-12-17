import { defineConfig } from 'vitepress';

const repo = 'https://github.com/yayitazale/eink-hub';
const base = process.env.DOCS_BASE ?? '/';

// Published by the `pages` job in .github/workflows/release.yml to https://yayitazale.github.io/eink-hub/.
export default defineConfig({
  title: 'E-Ink Hub',
  description: 'Self-hosted control center for e-ink photo frames: BLOOMIN8, SwitchBot, TRMNL and your own DIY frames, with Immich.',
  lang: 'en-GB',
  base,
  // Set by scripts/build-all.mjs: which release this build documents, and where the site root is
  // (the version switcher reads versions.json from there).
  vite: {
    define: {
      __DOCS_VERSION__: JSON.stringify(process.env.DOCS_VERSION ?? 'dev'),
      __DOCS_ROOT__: JSON.stringify(process.env.DOCS_ROOT ?? '/'),
    },
  },
  // build-all.mjs and the Pages workflow pick the site up from `public` at the repository root.
  outDir: '../public',
  cleanUrls: true,
  lastUpdated: true,
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}favicon.svg` }],
    ['meta', { name: 'theme-color', content: '#1d1c1a' }],
  ],
  themeConfig: {
    logo: '/logo.png',
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Devices', link: '/devices/' },
      { text: 'Build your own', link: '/diy/' },
      { text: 'API', link: '/api/' },
      { text: 'Development', link: '/development/' },
      { text: 'Changelog', link: `${repo}/blob/main/CHANGELOG.md` },
    ],
    sidebar: {
      '/guide/': [
        {
          text: 'Guide',
          items: [
            { text: 'Getting started', link: '/guide/getting-started' },
            { text: 'Adding a Canvas', link: '/guide/canvases' },
            { text: 'Collections', link: '/guide/collections' },
            { text: 'Sending a picture', link: '/guide/sending' },
            { text: 'Schedules', link: '/guide/schedules' },
            { text: 'Location', link: '/guide/locations' },
            { text: 'Label on the photo', link: '/guide/labels' },
            { text: 'Bluetooth wake', link: '/guide/bluetooth' },
            { text: 'Low-battery notifications', link: '/guide/notifications' },
            { text: 'Logs', link: '/guide/logs' },
          ],
        },
        {
          text: 'Deployment',
          collapsed: false,
          items: [
            { text: 'Docker', link: '/guide/docker' },
            { text: 'Unraid', link: '/guide/unraid' },
          ],
        },
        {
          text: 'Access & users',
          collapsed: false,
          items: [
            { text: 'Accessing the hub', link: '/guide/access' },
            { text: 'Hub addresses', link: '/guide/addresses' },
            { text: 'Users & passkeys', link: '/guide/users' },
          ],
        },
        {
          text: 'Sources',
          collapsed: false,
          items: [
            { text: 'Overview', link: '/guide/sources' },
            { text: 'Uploads', link: '/guide/uploads' },
            { text: 'Immich', link: '/guide/immich' },
            { text: 'Google Photos', link: '/guide/google-photos' },
            { text: 'NASA picture of the day', link: '/guide/apod' },
            { text: 'Wikimedia Commons picture of the day', link: '/guide/commons' },
            { text: 'Unsplash', link: '/guide/unsplash' },
            { text: 'AI images', link: '/guide/ai-images' },
            { text: 'Weather', link: '/guide/weather-report' },
          ],
        },
      ],
      '/devices/': [
        {
          text: 'Devices',
          items: [
            { text: 'Overview', link: '/devices/' },
            { text: 'BLOOMIN8', link: '/devices/bloomin8' },
            { text: 'SwitchBot AI Art Frame', link: '/devices/switchbot' },
            { text: 'TRMNL firmware', link: '/devices/trmnl' },
            { text: 'Virtual frame', link: '/devices/virtual' },
            { text: 'Not supported (yet)', link: '/devices/unsupported' },
          ],
        },
      ],
      '/diy/': [
        {
          text: 'Build your own frame',
          items: [
            { text: 'What a frame must do', link: '/diy/' },
            { text: 'Open Frame protocol', link: '/diy/protocol' },
            { text: 'ESP32 example', link: '/diy/esp32' },
            { text: 'Raspberry Pi example', link: '/diy/raspberry-pi' },
          ],
        },
      ],
      '/api/': [
        {
          text: 'API',
          items: [
            { text: 'Overview', link: '/api/' },
            { text: 'Interactive reference', link: '/api/reference' },
          ],
        },
      ],
      '/development/': [
        {
          text: 'Development',
          items: [
            { text: 'Contributing', link: '/development/' },
            { text: 'Adding a weather provider', link: '/development/weather-providers' },
            { text: 'Adding an image provider', link: '/development/image-providers' },
            { text: 'Adding a source', link: '/development/sources' },
          ],
        },
      ],
    },
    // "On this page" lists ##, ### and #### headings.
    outline: { level: [2, 4], label: 'On this page' },
    socialLinks: [{ icon: 'github', link: repo }],
    editLink: { pattern: `${repo}/edit/main/docs-site/:path`, text: 'Edit this page on GitHub' },
    search: { provider: 'local' },
    footer: {
      message: `Released under the <a href="${repo}/blob/main/LICENSE">MIT License</a>. Not affiliated with BLOOMIN8, SwitchBot or TRMNL.`,
      copyright: '© 2026 <a href="https://josebaegia.me/">Joseba Egia</a>',
    },
  },
});

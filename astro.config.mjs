import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://plus.onesparklabo.org',
  output: 'static',
  integrations: [sitemap()],
  compressHTML: true,
  build: {
    // Keep CSS and JS in external, cacheable files. This lets the Content-Security-Policy
    // forbid inline scripts entirely (script-src 'self').
    inlineStylesheets: 'never',
  },
  vite: {
    build: { assetsInlineLimit: 0 },
  },
});

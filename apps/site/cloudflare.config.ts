// The site as static assets on Cloudflare Workers: the documentation and
// the share page (play/). Deploy with `npx cf deploy` from this folder.
// `_headers` in the build output sets the security headers (ADR 0041).
import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'algomotion',
    compatibilityDate: '2026-10-01',
    domains: ['algomotion.turing2234.com'],
    assets: {
      notFoundHandling: '404-page',
    },
    observability: { enabled: false },
  },
});

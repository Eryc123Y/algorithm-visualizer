// The Worker's configuration. The name is part of the Worker's workers.dev
// address; a copy deployed to another account may pick its own (README).
// The default build deploys anywhere, to workers.dev; this project's own
// deploy adds its custom domain with `npx cf deploy --mode custom-domain`.
import { bindings, defineConfig } from 'cf/config';

export default defineConfig(({ mode }) => ({
  worker: {
    name: 'algomotion-mcp',
    compatibilityDate: '2026-10-01',
    entrypoint: './src/worker.ts',
    ...(mode === 'custom-domain'
      ? { domains: ['algomotion-mcp.turing2234.com'] }
      : {}),
    observability: { enabled: false },
    env: {
      // One client IP may make 60 requests a minute; the namespace id is any
      // integer unique within your account.
      RATE_LIMITER: bindings.rateLimit({
        namespace: '1001',
        simple: { limit: 60, period: 60 },
      }),
      // Share links (ADR 0040): the address of the share page, the site's
      // play/ page. algomotion_show and algomotion_run_recipe return a link to
      // it. A copy on another account sets its own page, or removes it to make
      // no links.
      ALGOMOTION_SHARE_URL: bindings.text(
        'https://algomotion.turing2234.com/play/',
      ),
    },
  },
}));

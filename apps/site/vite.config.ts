/**
 * The static site: the share page, `play/` (ADR 0040), and the script of
 * the documentation pages, which `scripts/build-pages.ts` then writes from
 * the registry (roadmap 3.4). `@cloudflare/vite-plugin` emits the build
 * output under `.cloudflare/output/v1/workers/default/assets/` with
 * relative URLs; `_headers` sets Cloudflare's response headers.
 */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

import { cloudflare } from '@cloudflare/vite-plugin';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

import { headersFile, withPolicy } from './src/headers.ts';

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * The pages' security headers: the policy in a `<meta>` right after the
 * charset, before anything it governs (only in the build: the dev server
 * needs its own scripts and socket), and every header in `_headers`.
 */
const securityHeaders = (): Plugin => ({
  name: 'algomotion:security-headers',
  apply: 'build',
  transformIndexHtml(html, { filename }) {
    return withPolicy(html, filename);
  },
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: '_headers',
      source: headersFile(),
    });
  },
});

/**
 * Writes the static documentation pages and their figures into Vite's built
 * client output directory after the bundle and manifest are written.
 */
const buildPages = (): Plugin => ({
  name: 'algomotion:build-pages',
  apply: 'build',
  closeBundle(error?: Error) {
    if (error !== undefined || this.environment.name !== 'client') return;
    const outDir = resolve(
      this.environment.config.root,
      this.environment.config.build.outDir,
    );
    execFileSync(
      process.execPath,
      [
        '--conditions=@algomotion/source',
        page('scripts/build-pages.ts'),
        outDir,
      ],
      { stdio: 'inherit' },
    );
  },
});

export default defineConfig({
  base: './',
  resolve: {
    // Workspace packages resolve to their TypeScript sources.
    conditions: ['@algomotion/source', ...defaultClientConditions],
  },
  plugins: [cloudflare(), securityHeaders(), buildPages()],
  build: {
    target: 'es2022',
    // Every asset as a file: the policy allows no data: URLs.
    assetsInlineLimit: 0,
    // The pages built from the registry find the docs script here.
    manifest: true,
    rollupOptions: {
      input: {
        play: page('play/index.html'),
        docs: page('src/docs/main.ts'),
      },
    },
  },
});

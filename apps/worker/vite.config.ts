/**
 * Bundles the Worker with @cloudflare/vite-plugin, with the guide and the
 * player page embedded (ADR 0039): the server's two file reads become the
 * files' text, so the bundle needs no file system.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig, type Plugin } from 'vite';

import {
  embeddedGuide,
  embeddedPlayer,
  mcpRoot,
} from '../../packages/mcp/scripts/embed.ts';

/** Builds the MCP player HTML before bundling if it has not been built yet. */
const ensurePlayer = (): Plugin => ({
  name: 'algomotion-ensure-player',
  buildStart() {
    if (existsSync(join(mcpRoot, 'ui', 'player.html'))) return;
    execFileSync('npm', ['run', 'build:app', '-w', '@algomotion/mcp'], {
      cwd: join(mcpRoot, '..', '..'),
      stdio: 'inherit',
    });
  },
});

export default defineConfig({
  environments: {
    ssr: {
      resolve: {
        conditions: [
          '@algomotion/source',
          'workerd',
          'worker',
          'browser',
          'module',
          'import',
          'default',
        ],
      },
    },
  },
  plugins: [cloudflare(), ensurePlayer(), embeddedGuide(), embeddedPlayer()],
  build: {
    target: 'es2023',
    minify: true,
    reportCompressedSize: false,
  },
});

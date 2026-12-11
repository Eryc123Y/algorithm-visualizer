/**
 * Bundles the Worker with @cloudflare/vite-plugin, with the guide and the
 * player page embedded (ADR 0039): the server's two file reads become the
 * files' text, so the bundle needs no file system.
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig, type Plugin } from 'vite';

import {
  embeddedGuide,
  embeddedPlayer,
  mcpRoot,
} from '../../packages/mcp/scripts/embed.ts';

/** Rebuilds the MCP player HTML before bundling so it never goes stale. */
const ensurePlayer = (): Plugin => ({
  name: 'algomotion-ensure-player',
  buildStart() {
    if (this.environment.name !== 'ssr') return;
    const repoRoot = join(mcpRoot, '..', '..');
    const npmExecPath = process.env['npm_execpath'];
    const isJsCli =
      npmExecPath !== undefined && /\.[cm]?js$/i.test(npmExecPath);
    if (isJsCli) {
      execFileSync(
        process.execPath,
        [npmExecPath, 'run', 'build:app', '-w', '@algomotion/mcp'],
        { cwd: repoRoot, stdio: 'inherit' },
      );
      return;
    }
    execFileSync(
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
      ['run', 'build:app', '-w', '@algomotion/mcp'],
      {
        cwd: repoRoot,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      },
    );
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

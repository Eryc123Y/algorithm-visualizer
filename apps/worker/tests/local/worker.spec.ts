/**
 * The built Worker (`.cloudflare/output/v1/workers/default/bundle/index.js`)
 * in Miniflare's local workerd runtime, with the Build Output's rate limit
 * binding simulated. The SDK's own client lists and calls the tools over
 * Streamable HTTP. Nothing is deployed and no Cloudflare account is used.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { Miniflare, type MiniflareOptions } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type WorkerConfig = MiniflareOptions['workers'][number]['config'];
type ManifestModules = NonNullable<
  NonNullable<WorkerConfig['manifest']>['modules']
>;
type ModuleType = ManifestModules[string]['type'];

interface BuiltWorkerConfig extends Omit<WorkerConfig, 'manifest'> {
  readonly manifest: {
    readonly mainModule: string;
    readonly modules?: Record<string, { readonly type: ModuleType }>;
  };
}

const WORKER_OUTPUT = fileURLToPath(
  new URL('../../.cloudflare/output/v1/workers/default', import.meta.url),
);

function inferModuleType(filePath: string): ModuleType {
  switch (extname(filePath).toLowerCase()) {
    case '.cjs':
      return 'cjs';
    case '.wasm':
      return 'wasm';
    case '.json':
      return 'json';
    case '.txt':
      return 'text';
    case '.js':
    case '.mjs':
      return 'esm';
    default:
      return 'data';
  }
}

function collectBundleModules(
  bundleDir: string,
  manifestModules: Record<string, { readonly type: ModuleType }> = {},
  relDir = '',
): ManifestModules {
  const modules: ManifestModules = {};
  const dir = relDir === '' ? bundleDir : join(bundleDir, relDir);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relPath = relDir === '' ? entry.name : posix.join(relDir, entry.name);
    if (entry.isDirectory()) {
      Object.assign(
        modules,
        collectBundleModules(bundleDir, manifestModules, relPath),
      );
      continue;
    }
    if (!entry.isFile()) continue;
    const type = manifestModules[relPath]?.type ?? inferModuleType(entry.name);
    modules[relPath] = {
      type,
      contents: readFileSync(join(bundleDir, relPath)),
    };
  }
  return modules;
}

function startBuiltWorker(
  extraEnv?: Record<string, { type: 'text'; value: string }>,
): Miniflare {
  const built = JSON.parse(
    readFileSync(join(WORKER_OUTPUT, 'worker.config.json'), 'utf8'),
  ) as BuiltWorkerConfig;
  const { mainModule } = built.manifest;
  const bundleDir = join(WORKER_OUTPUT, 'bundle');
  const modules = collectBundleModules(bundleDir, built.manifest.modules);
  return new Miniflare({
    host: '127.0.0.1',
    port: 0,
    workers: [
      {
        config: {
          ...built,
          env: { ...built.env, ...extraEnv },
          manifest: {
            mainModule,
            modules,
          },
        },
      },
    ],
  });
}

let worker: Miniflare;
let base: URL;

beforeAll(async () => {
  worker = startBuiltWorker();
  base = await worker.ready;
});
afterAll(async () => {
  await worker?.dispose();
});

const mcp = () => new URL('/mcp', base);

describe('the Worker in workerd', () => {
  it('describes itself at /', async () => {
    const res = await fetch(base);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('/mcp');
  });

  it('serves the SDK client: tools, a call, the player page and the guide', async () => {
    const client = new Client({ name: 'local-test', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(mcp()));
    expect(client.getServerVersion()?.name).toBe('algomotion');
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        'algomotion_validate',
        'algomotion_render',
        'algomotion_show',
      ]),
    );
    const rendered = await client.callTool({
      name: 'algomotion_render',
      arguments: {
        recipe: 'dijkstra',
        input: 'A-B 4, B-C 1, A-C 7',
        frame: -1,
      },
    });
    expect(rendered.isError).toBeFalsy();
    expect(JSON.stringify(rendered)).toContain('<svg');
    const shown = await client.callTool({
      name: 'algomotion_show',
      arguments: { recipe: 'stack' },
    });
    expect(shown.structuredContent).toMatchObject({ frame: 0 });
    const page = await client.readResource({
      uri: 'ui://algomotion/player.html',
    });
    expect(JSON.stringify(page.contents[0])).toContain('<html');
    const guide = await client.callTool({
      name: 'algomotion_guide',
      arguments: { kinds: ['graph'] },
    });
    expect(JSON.stringify(guide)).toContain('## graph');
    await client.close();
  });

  it('keeps the request rules: preflight, path, method and size', async () => {
    const pre = await fetch(mcp(), {
      method: 'OPTIONS',
      headers: {
        origin: 'https://app.example',
        'access-control-request-method': 'POST',
      },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe('*');
    expect(
      (await fetch(new URL('/nope', base), { method: 'POST' })).status,
    ).toBe(404);
    expect((await fetch(mcp())).status).toBe(405);
    const big = await fetch(mcp(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(1024 * 1024 + 1),
    });
    expect(big.status).toBe(413);
  });

  // Last, since it spends a client's allowance for the minute. It sends
  // 130 requests, over twice the limit, so that even a window that rolls
  // over mid-loop counts more than 60 in one of its halves.
  it('answers 429 with Retry-After once a client passes the limit, per client', async () => {
    const as = (ip: string) =>
      fetch(mcp(), { method: 'GET', headers: { 'cf-connecting-ip': ip } });
    const statuses: number[] = [];
    let retry: string | null = null;
    for (let k = 0; k < 130; k++) {
      const res = await as('192.0.2.1');
      statuses.push(res.status);
      if (res.status === 429) retry = res.headers.get('retry-after');
    }
    expect(statuses).toContain(429);
    expect(statuses.slice(0, 60).every((s) => s === 405)).toBe(true);
    expect(retry).toBe('60');
    // Another client still has its own allowance.
    expect((await as('192.0.2.2')).status).toBe(405);
  });
});

describe('share links in workerd (ADR 0040)', () => {
  let shared: Miniflare;
  let sharedUrl: URL;
  beforeAll(async () => {
    shared = startBuiltWorker({
      ALGOMOTION_SHARE_URL: {
        type: 'text',
        value: 'https://example.org/play/',
      },
    });
    sharedUrl = await shared.ready;
  });
  afterAll(async () => {
    await shared?.dispose();
  });

  it('links a recipe and a compressed document', async () => {
    const client = new Client({ name: 'local-test', version: '0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL('/mcp', sharedUrl)),
    );
    const texts = (r: Awaited<ReturnType<Client['callTool']>>) =>
      (r.content as { text: string }[]).map((c) => c.text);
    const recipe = await client.callTool({
      name: 'algomotion_show',
      arguments: { recipe: 'bfs', input: 'A-B, B-C' },
    });
    expect(texts(recipe)[1]).toMatch(
      /: https:\/\/example\.org\/play\/#v=1&alg=bfs&in=A-B%2C%20B-C$/,
    );
    const document = await client.callTool({
      name: 'algomotion_show',
      arguments: {
        document: {
          version: '1.0',
          structures: { s: { kind: 'stack', initial: [] } },
          steps: [{ actions: [{ target: 's', type: 'push', element: 1 }] }],
        },
      },
    });
    expect(texts(document)[1]).toMatch(
      /: https:\/\/example\.org\/play\/#v=1&doc=[A-Za-z0-9_-]+$/,
    );
    await client.close();
  });
});

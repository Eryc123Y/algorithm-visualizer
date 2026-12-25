# @algomotion/a2ui

Adapts algomotion documents and registry algorithm runs to declarative **A2UI v1.0** JSON/JSONL message streams ([ADR 0051](https://github.com/Eryc123Y/algorithm-visualizer/blob/main/docs/adr/0051-a2ui-adapter.md)). Pure ES2022 with zero DOM, Node.js, or `Intl` dependencies.

## Install

```sh
npm install @algomotion/a2ui
```

## Stream an algorithm to any A2UI host

By default, `createA2uiSession` and `toA2uiMessages` target the standard A2UI v1.0 Basic Catalog (`https://a2ui.org/catalogs/basic/v1`), rendering each frame as an outlined SVG data URI alongside narration, variables, code listing, section jumps, and step controls:

```js
import { createA2uiSession, serializeA2uiJsonl } from '@algomotion/a2ui';

const created = createA2uiSession(
  { algorithm: 'dijkstra', input: 'A-B 4, A-C 2, C-B 1' },
  { surfaceId: 'dijkstra-1', step: 'relax#2', theme: 'light', locale: 'en' },
);
if (!created.ok) throw new Error(created.error[0].message);

const session = created.value;
const stream = serializeA2uiJsonl(session.initialMessages());

// Dispatch incoming A2UI renderer-to-agent actions for incremental data updates:
const delta = session.handleAction({
  version: '1.0',
  action: { surfaceId: 'dijkstra-1', name: 'next' },
});
```

## Multi-frame series and custom player catalog

- Pass `steps: ['0', 'relax#1', '-1']` to `toA2uiMessages` to emit a multi-frame strip sharing one trace-wide canvas.
- Pass `catalog: 'algomotion'` for hosts that register `ALGOMOTION_A2UI_CATALOG` (`AlgoMotionPlayer` backed by `<algo-player>`).
- Pass `plugins` and `unknownCustomKinds` (ADR 0050) for documents using third-party structure kinds.

## Licence

GPL-3.0-or-later.

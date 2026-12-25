# 0051. An A2UI adapter package (`@algomotion/a2ui`)

- Status: Accepted
- Date: 2026-12-25

## Context

Algomotion delivers algorithm visualizations to web pages (`@algomotion/elements`), static documents (`@algomotion/svg`, `@algomotion/tikz`, Typst, LaTeX), and MCP hosts (`@algomotion/mcp` via MCP Apps HTML). A growing class of agentic clients uses **A2UI (Agent-to-User Interface)** (`a2ui-project/a2ui`, protocol v1.0), a declarative, catalog-driven JSON streaming protocol where agents emit UI structure (`createSurface`, `updateComponents`), reactive state (`updateDataModel`), and teardown (`deleteSurface`) messages, and receive structured `action` events from native client renderers (Web/React/Lit/Angular, Flutter, SwiftUI, Jetpack Compose) without shipping raw HTML, iframes, or executable scripts.

Bridging algomotion into A2UI ecosystems requires:

1. **Zero custom host widget requirement by default.** Any compliant A2UI renderer supporting the Basic Catalog (`https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json`) should render interactive stepped visualizations immediately.
2. **Optional native player catalog.** A2UI hosts that register `<algo-player>` should be able to opt into an `AlgoMotionPlayer` custom catalog component for smooth keyed web animation.
3. **Deterministic serialization and pure state transitions.** Identical inputs must produce byte-for-byte identical A2UI JSON and JSONL streams (no random UUIDs, timestamps, or insertion-order key drift), with zero DOM or Node.js dependencies and zero `Intl` usage so the adapter runs in browsers, Cloudflare Workers, Node.js, and QuickJS.
4. **Full reuse of algomotion idioms.** Support both raw/canonical visualization documents (including protocol 1.3 cross-structure links and ADR 0050 third-party structure kind plugins) and registry algorithm runs (`algorithm` + `input`, ADR 0032), ADR 0020 step selectors (`frame`, `relax#2`, `insert-5`, ranges), all nine built-in themes, and `en` / `zh` locales.

## Decision

### 1. New workspace package: `@algomotion/a2ui`

Add `packages/a2ui` (`@algomotion/a2ui`) depending on existing workspace packages (`@algomotion/spec`, `@algomotion/core`, `@algomotion/svg`, `@algomotion/recipes`) and `zod` for action validation, with zero new third-party runtime dependencies. Target `lib: ["ES2022"]`, `types: []` (no DOM, no Node.js globals, no `Intl`).

### 2. A2UI v1.0 wire protocol and two catalog modes

`@algomotion/a2ui` emits A2UI v1.0 envelopes (`version: "1.0"`):

- `createSurface`: `{ version: "1.0", createSurface: { surfaceId, catalogId } }`
- `updateComponents`: `{ version: "1.0", updateComponents: { surfaceId, components } }` (flat adjacency list rooted at `id: "root"`)
- `updateDataModel`: `{ version: "1.0", updateDataModel: { surfaceId, path, value } }` (RFC 6901 JSON Pointer paths; components bind dynamically via `{ "@path": "/..." }`)
- `deleteSurface`: `{ version: "1.0", deleteSurface: { surfaceId } }`

Two catalog modes are supported via `options.catalog`:

1. **`'basic'` (default, `https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json`)**:
   - Uses only A2UI v1.0 Basic Catalog components and properties: `Card`, `Column`, `Row`, `Text` (`variant: 'body' | 'caption'`), `Image` (`description`, `fit: 'contain'`), `Button` (`variant: 'default' | 'primary' | 'borderless'`, `action: { event: ... }`, `@checks` bound to `/canPrev` and `/canNext`), `Slider` (`min`, `max`, `steps`, paired with a `Go` / `跳转` seek `Button`), and `Divider` (`axis: 'horizontal'`).
   - Renders each frame as an outlined standalone SVG via `@algomotion/svg` encoded as a deterministic UTF-8 percent-encoded `data:image/svg+xml;charset=utf-8,...` URI (`encodeSvgDataUri`), sanitizing unpaired UTF-16 surrogates to `U+FFFD` and requiring neither `Buffer` nor `btoa`.
   - Separates static layout (`updateComponents`) from reactive frame state (`updateDataModel` at `/`): `/title`, `/status`, `/sectionTitle`, `/narration`, `/frame`, `/maxFrame`, `/selector`, `/imageUrl`, `/imageAlt`, `/varsText`, `/codeText`, `/codeLanguage`, `/theme`, `/canPrev`, `/canNext`.
   - Includes localized EN/ZH controls (`First`, `Previous`, `Next`, `Last`, timeline `Slider` + `Go` seek button), optional section jump buttons (when `sections` exist), optional code language buttons (when multi-language `sources` exist), and optional multi-frame strip rendering when `steps` selectors are provided to `toA2uiMessages`.
2. **`'algomotion'` (`https://algomotion.turing2234.com/a2ui/catalog/v1`)**:
   - Emits a declarative `AlgoMotionPlayer` component bound to `/player/*` data model paths (`document`, `frame`, `selector`, `theme`, `layout`, `locale`, `language`), plus exports the machine-readable Draft 2020-12 catalog descriptor `ALGOMOTION_A2UI_CATALOG` (`$id`, `catalogId`, `extends: A2UI_BASIC_CATALOG_ID`) for host registration and prompt grounding.

### 3. Stateful interactive session and action dispatch

`createA2uiSession(source, options?)` accepts either `{ document }` or `{ algorithm, input? }` alongside `surfaceId`, `catalog`, `step`, `theme`, `layout`, `locale`, `language`, `plugins`, `unknownCustomKinds`, and panel toggles. It returns `Result<A2uiSession, readonly Diagnostic[]>`:

- `initialMessages()`: returns `[createSurface, updateComponents, updateDataModel]`.
- `handleAction(rawAction)`: validates untrusted renderer-to-agent `action` messages via `parseA2uiAction` (Zod strict validation, `__proto__` rejection, `surfaceId` match check) and handles:
  - `prev`, `next`, `first`, `last`: step navigation clamped to `[0, frames - 1]`.
  - `seek`: accepts a frame number (`context.frame` or `context.value` from `Slider`) or an ADR 0020 selector string (`context.selector`).
  - `select_section`: jumps to the opening frame (`section.start + 1`) of a declared section id.
  - `select_language`: switches the active code listing language among the document's `sources`.
  - `select_theme`: switches among the nine built-in themes and re-measures/re-renders scenes in the new theme's font metrics (ADR 0024).
  - Returns minimal incremental `[updateDataModel]` deltas (avoiding re-transmitting the component tree on every step).
- `deleteMessages()`: returns `[deleteSurface]`.

### 4. Deterministic canonical serialization

- `canonicalJson(value)` recursively sorts all plain-object keys in code-unit order and omits `undefined` object entries, guaranteeing deterministic output regardless of JS property insertion order.
- `serializeA2uiJsonl(messages)` serializes an array of `A2uiMessage` objects as newline-delimited canonical JSON (`\n`-separated, no trailing garbage).
- Component IDs are deterministic strings derived solely from `surfaceId`, fixed panel roles, and sorted/declared indices (never random IDs or timestamps).

### Rejected alternatives

- **Taking a runtime dependency on `@a2ui/web_core` or Lit renderers inside `@algomotion/a2ui`**: rejected because `@algomotion/a2ui` is a pure server/agent-side adapter that must run with zero DOM or Node assumptions (including Cloudflare Workers and QuickJS) and zero new third-party runtime dependencies.
- **Emitting only a custom `AlgoMotionPlayer` component**: rejected because standard A2UI hosts (Flutter, SwiftUI, Jetpack Compose, generic web clients) reject unregistered custom components; defaulting to Basic Catalog guarantees universal out-of-the-box rendering.
- **Embedding raw HTML or `<algo-player>` markup in A2UI `Text` components**: rejected because A2UI strictly forbids raw HTML/script execution as a core security boundary.

## Consequences

- Agents and MCP/A2A backends can stream interactive algomotion visualizations to any A2UI v1.0 host in both English and Chinese using either the universal Basic Catalog or a custom `AlgoMotionPlayer` catalog.
- Third-party structure kind plugins (ADR 0050) and protocol 1.3 cross-structure links (ADR 0049) render seamlessly through `@algomotion/a2ui`.
- Adding a new workspace package requires updating root `package.json`, `package-lock.json`, `tsconfig.json`, `scripts/versions.ts`, and `scripts/publish.sh`, all verified by `scripts/versions.spec.ts` and CI.

# 0050. Third-party structure kinds via explicit, sandboxed plugin registries

- Status: Accepted
- Date: 2026-12-25

## Context

[ADR 0012](0012-kind-registry.md) structured built-in kinds as plug-ins of a protocol registry (`KindSpec` in `@algomotion/spec`) and an engine registry (`KindRuntime` in `@algomotion/core`), noting that third-party kinds would eventually need external registration and a namespacing rule.

Algomotion ships twelve built-in structure kinds (`array`, `stack`, `queue`, `linkedList`, `tree`, `graph`, `table`, `hashTable`, `priorityQueue`, `btree`, `plane`, `skipList`) covering standard algorithms and data structures. Domain-specific courses, libraries, and research projects need custom structures (for example ring buffers, Bloom filters, Turing machine tapes, suffix automata, or memory arenas) without forking core packages or inflating the core CDN, Typst, and standalone bundles.

At the same time, three invariants must hold without compromise:

1. **Core protocol conformance stays strict and closed by default.** Existing `parseVisualization(input)` calls, the canonical JSON Schema (`visualization.schema.json`), `kindNames` (12 built-ins), and every built-in conformance fixture must keep exact behavior with zero regressions.
2. **No global mutable registries.** Multiple players, documents, SSR renders, or Cloudflare Worker requests in one process must never leak plugin state across calls.
3. **No untrusted code execution and bounded scene output.** Documents remain pure declarative JSON; third-party plugins are supplied by host code, and both unregistered fallback payloads and plugin-produced `Scene` blocks must obey strict structural and geometric safety boundaries.

## Decision

### 1. Namespaced kind identifiers

Third-party structure kinds use lowercase kebab-case namespaced identifiers of the form `<namespace>:<name>`:

- Syntax: `/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*:[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/`, with each half at most 32 characters (e.g. `acme:ring-buffer`, `bio:dna-helix`, `cs101:turing-tape`).
- Built-in kinds stay unnamespaced (`array`, `skipList`, etc.); the colon guarantees third-party names can never collide with current or future built-in kinds or JavaScript prototype properties (`__proto__`, `constructor`, `toString`).
- Namespaces `algomotion` and `core` are reserved and rejected by registration and parsing (`RESERVED_KIND_NAMESPACES`).

Exported helpers in `@algomotion/spec`: `CustomKindName`, `isCustomKindName`, `isBuiltInKindName`, and `RESERVED_KIND_NAMESPACES`.

### 2. Core protocol stays at 1.3; plugins are an opt-in runtime layer

Core protocol version remains `1.3` (`PROTOCOL_VERSION = '1.3'`), and the published `visualization.schema.json` stays closed over the twelve built-in kinds. Third-party kinds are an opt-in extension layer passed explicitly via options (`ParseOptions`, `CompileOptions`, `SeriesOptions`, `AlgoPlayer.plugins`).

This keeps built-in documents portable across every reader (web, CLI, MCP, Typst, LaTeX) while giving host applications full type-safe extensibility.

### 3. Protocol extension contract (`@algomotion/spec`)

`@algomotion/spec` exposes:

- `CustomKindSpec<T>`: extends `KindSpec<T>` (ADR 0012) with a `CustomKindName` discriminant, optional `label`/`place` base fields, and optional `linkLocators?: readonly CustomLinkLocator[]` (default `['id']`) declaring which protocol 1.3 cross-structure link endpoint locators (`id`, `index`, `cell`, `bucket`) the kind accepts.
- `SpecExtensionRegistry` and `createSpecRegistry(specs)`: immutable per-call registry validating namespaced kind syntax, reserved namespaces, uniqueness, required hooks, unique non-empty `actionTypes`, and valid `linkLocators`.
- `ParseOptions`:
  - `extensions?: SpecExtensionRegistry | readonly CustomKindSpec[]`
  - `unknownCustomKinds?: 'error' | 'fallback'` (default `'error'`)
- `ProtocolErrorCode` gains `UNKNOWN_KIND`. When a document declares a valid namespaced custom kind that is not registered and `unknownCustomKinds` is `'error'`, `parseVisualization` reports `UNKNOWN_KIND` at `$.structures.<name>.kind` with an actionable hint. Bare (non-namespaced) unknown kinds continue to fail with `INVALID_SHAPE`.
- Overloaded `parseVisualization`:
  - `parseVisualization(input)` returns `Result<Visualization, readonly ProtocolError[]>` (unchanged).
  - `parseVisualization(input, options)` returns `Result<ExtendedVisualization, readonly ProtocolError[]>`, where `Visualization` is a subtype of `ExtendedVisualization`.
- For registered custom kinds, the parser enforces the full built-in lifecycle: `declInput` Zod parse, `normalizeDecl`, canonical `decl` parse, invariant check that `normalizeDecl` preserves `kind`, trace-wide `declIds` uniqueness, `validateDecl`, action `type` membership in `actionTypes`, `actionInput` parse, `normalizeAction` with `ActionContext.allocateId`, canonical `action` parse, invariant check that `normalizeAction` keeps a declared `type`, and trace-wide `introducedIds` uniqueness.

### 4. Engine plugin contract and cross-structure link interop (`@algomotion/core`)

`@algomotion/core` exposes:

- `CustomKindRuntime<Decl, State, Action, Metrics>`: extends `KindRuntime<Decl, State, Action, Metrics>` (ADR 0012) with two optional hooks for protocol 1.3 cross-structure links (ADR 0049):
  - `validateLinkEndpoint?(endpoint, state, path): ReduceError | undefined`
  - `resolveLinkAnchor?(endpoint, state, items, name): SceneItem | undefined`
- `StructureKindPlugin<T, State, Metrics>` and `defineStructureKindPlugin(...)`: combines `{ kind, spec, runtime }` into one type-checked registration unit.
- `PluginRegistry` and `createPluginRegistry(plugins)`: immutable registry wrapping `SpecExtensionRegistry` and validating `plugin.kind === plugin.spec.kind` and all required runtime methods.
- `Trace<V, S>` keeps `Trace` (no arguments) identical to `Trace<Visualization, VisualizationState>` and adds `ExtendedTrace = Trace<ExtendedVisualization, ExtendedVisualizationState>`, attaching resolved `plugins` and `unknownCustomKinds` so `measureTrace`, `layoutTrace`, and `renderSeries` dispatch custom kinds automatically without redundant arguments.
- `compileTrace` and `loadTrace` accept optional `{ plugins, unknownCustomKinds }` options; `measureState` and `layoutState` accept an optional trailing `plugins?: PluginRegistry` argument.

### 5. Safe fallback rendering for unregistered custom kinds

When a reader opts into `unknownCustomKinds: 'fallback'`, documents containing valid namespaced custom kinds without an installed plugin still parse, replay, and render safely:

- **Validation**: fallback declarations and actions are strictly bounded to plain JSON values (`validateFallbackPayload`: finite numbers, strings `<= LIMITS.textLength`, max nesting depth 12, max 2,000 JSON nodes per payload, and recursive rejection of `__proto__`, `constructor`, and `prototype` own-keys). `label` and `place` are validated with the standard schemas; `action.type` must be a non-empty string within `LIMITS.nameLength`.
- **State machine**: `fallbackKindRuntime` tracks `{ kind, actionCount, lastAction }` immutably, clearing transient `updated` marks on `beginStep` and updating on every action targeting the structure. All other (built-in or registered) structures, narration, variables, sections, and code highlights execute normally.
- **Layout**: `layoutFallbackBlock` emits standard `SceneBox` and `SceneText` items (structure title, framed box displaying the custom kind id, and a localized EN/ZH caption noting that the plugin is not loaded plus action count / last action). Because it uses only core `SceneItem` primitives measured against `LayoutFonts`, it renders cleanly in SVG, TikZ, and `<algo-player>` across all nine built-in themes and passes scene, fit, and overlap checks.
- **Cross-structure links**: links targeting a fallback structure attach cleanly to its `${name}/fallback-box` anchor rather than failing the whole visualization.

### 6. Runtime safety boundaries

1. **Declarative documents only**: documents never carry executable code; plugins are registered exclusively in host code.
2. **Scene sandboxing (`sandboxBlock`)**: every `Block` returned by a third-party `layout(...)` is validated before merging into the scene:
   - `width`, `height`, and optional `reserved` must be finite non-negative numbers within `MAX_SCENE_COORD` (`1_000_000`).
   - Item count must not exceed `MAX_CUSTOM_SCENE_ITEMS` (`8_000`).
   - Every `item.key` must start with `${name}/` (preventing spoofing of `$links/` or sibling structure keys) and must be unique within the block.
   - All numeric item fields (`x`, `y`, `width`, `height`, `radius`, `x1`, `y1`, `x2`, `y2`, `fontSize`, `via` points, `labelAngle`, `labelAt`) must be finite and within safe bounds, with non-negative dimensions/font sizes.
   - Violations throw `PluginSafetyError` carrying `code`, `pluginKind`, and `structureName`.
3. **Host integration**: `SeriesOptions` in `@algomotion/svg` (shared by `@algomotion/tikz`) and `AlgoPlayer` in `@algomotion/elements` (`plugins` property and `unknown-custom-kinds` attribute) wire plugins and fallback policy through with zero DOM/Node assumptions in core packages and zero `Intl` usage (QuickJS compatible).

### Rejected alternatives

- **Global `registerKind(...)` singleton**: rejected because global mutable state causes cross-test, SSR, multi-player, and Cloudflare Worker isolation bugs.
- **Bumping protocol to `1.4` and loosening `visualization.schema.json`**: rejected because allowing arbitrary structure shapes in the core JSON Schema would weaken static validation for LLMs and built-in tooling without adding a universally portable built-in kind.
- **Embedding custom renderer JS/SVG snippets inside documents**: rejected as an arbitrary code execution / XSS surface violating ADR 0003 and the site's strict Content Security Policy.

## Consequences

- Third-party authors can package a custom structure kind as a plain ES module exporting a `StructureKindPlugin`, using the exact `KindSpec` + `KindRuntime` contracts of ADR 0012, and plug it into `@algomotion/spec`, `@algomotion/core`, `@algomotion/svg`, `@algomotion/tikz`, and `<algo-player>`.
- Built-in `kindNames` (12), `Visualization`, `KindedState`, `visualization.schema.json`, and all existing conformance fixtures remain unchanged.
- Readers without a plugin installed can either fail fast with `UNKNOWN_KIND` (default) or opt into `unknownCustomKinds: 'fallback'` to keep the rest of the visualization readable and navigable.
- Bundle size impact is small because core ships only the registry contract, payload/scene validators, and fallback block layout, with zero third-party kinds bundled.

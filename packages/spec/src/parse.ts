/**
 * Parsing pipeline: untrusted input → canonical `Visualization`.
 *
 * 1. Reject versions this package cannot read with a dedicated error
 *    (ADR 0021).
 * 2. Check the document's shape (actions only by `target` and `type`).
 * 3. Expand shorthands in structure declarations.
 * 4. Validate each action against the schema of its target's kind, expand
 *    its shorthands, and check that ids it introduces are new.
 * 5. Check that steps point into the source code: `meta.line` into
 *    `source`, or `meta.at` at an anchor of every entry of `sources`
 *    (ADR 0017).
 * 6. Check sections against the steps (ADR 0020), and that `version` holds
 *    every feature the document uses (ADR 0021).
 *
 * Every kind-specific step goes through the kind registry (ADR 0012).
 *
 * Only static validity is checked here. Whether an action is valid at its
 * point in the timeline (e.g. an index within the current length) depends
 * on state and is checked by the core reducer.
 */
import {
  formatPath,
  fromZodIssues,
  type ProtocolError,
  type ProtocolErrorCode,
} from './errors.ts';
import {
  cloneSafeJson,
  FallbackDeclBase,
  isBuiltInKindName,
  isCustomDecl,
  isCustomKindName,
  RESERVED_KIND_NAMESPACES,
  resolveSpecRegistry,
  validateFallbackPayload,
  type AnyCustomKindSpec,
  type AnyStructureDecl,
  type AnyTargetedAction,
  type CustomStructureDecl,
  type ExtendedVisualization,
  type ParseOptions,
  type SpecExtensionRegistry,
  type UnknownCustomKindPolicy,
} from './extensions.ts';
import {
  kinds,
  type ActionContext,
  type DeclIssue,
  type IdRef,
  type KindTypeMap,
  type StructureKindName,
} from './kinds/index.ts';
import {
  LINK_ACTION_TYPES,
  LinkActionInput,
  validateLinkEndpoint,
  type LinkAction,
  type LinkDecl,
  type LinkDeclInput,
} from './links.ts';
import {
  LIMITS,
  type AnchoredSource,
  type Section,
  type Source,
  type StepMeta,
} from './common.ts';
import { err, ok, type Result } from './result.ts';
import {
  checkFeatures,
  checkVersion,
  upgradeDocument,
  listOf,
  PROTOCOL_FEATURES,
  type ProtocolVersion,
} from './version.ts';
import {
  ExtendedEnvelope,
  StructureDeclInput,
  type StructureDecl,
  type StructureDeclInput as StructureDeclInputType,
  type Visualization,
} from './visualization.ts';

export function parseVisualization(
  input: unknown,
): Result<Visualization, readonly ProtocolError[]>;
export function parseVisualization(
  input: unknown,
  options: ParseOptions | undefined,
): Result<ExtendedVisualization, readonly ProtocolError[]>;
export function parseVisualization(
  input: unknown,
  options?: ParseOptions,
): Result<ExtendedVisualization, readonly ProtocolError[]> {
  const versionError = checkDocumentVersion(input);
  if (versionError) return err([versionError]);
  return parseCurrent(upgradeDocument(input).document, options);
}

/** Parses one structure declaration against built-in, registered custom, or fallback rules. */
function parseStructureDecl(
  name: string,
  raw: { readonly kind: string; [key: string]: unknown },
  extensions: SpecExtensionRegistry | undefined,
  unknownPolicy: UnknownCustomKindPolicy,
): Result<
  { readonly decl: AnyStructureDecl; readonly fallback: boolean },
  readonly ProtocolError[]
> {
  const path = ['structures', name];
  if (isBuiltInKindName(raw.kind)) {
    const parsed = kinds[raw.kind].declInput.safeParse(raw);
    if (!parsed.success)
      return err(fromZodIssues(parsed.error.issues, path, 'INVALID_SHAPE'));
    return ok({
      decl: normalizeDecl(parsed.data),
      fallback: false,
    });
  }

  const customSpec = extensions?.get(raw.kind);
  if (customSpec !== undefined) {
    const parsed = customSpec.declInput.safeParse(raw);
    if (!parsed.success)
      return err(fromZodIssues(parsed.error.issues, path, 'INVALID_SHAPE'));
    const normalized = customSpec.normalizeDecl(parsed.data);
    if (!isRecord(normalized) || normalized['kind'] !== raw.kind) {
      return err([
        {
          code: 'INVALID_STRUCTURE',
          path: formatPath([...path, 'kind']),
          message: `Plugin for "${raw.kind}" normalized declaration kind to ${JSON.stringify(isRecord(normalized) ? normalized['kind'] : normalized)}`,
          hint: 'Custom kind normalizeDecl must return an object preserving the declared kind.',
        },
      ]);
    }
    const canonical = customSpec.decl.safeParse(normalized);
    if (!canonical.success)
      return err(fromZodIssues(canonical.error.issues, path, 'INVALID_SHAPE'));
    return ok({ decl: canonical.data, fallback: false });
  }

  if (isCustomKindName(raw.kind)) {
    if (unknownPolicy === 'error') {
      return err([
        {
          code: 'UNKNOWN_KIND',
          path: formatPath([...path, 'kind']),
          message: `Custom structure kind "${raw.kind}" is not registered`,
          hint: `Register a plugin for "${raw.kind}" in options.extensions, or pass unknownCustomKinds: "fallback" to render a placeholder.`,
        },
      ]);
    }
    const base = FallbackDeclBase.safeParse(raw);
    if (!base.success)
      return err(fromZodIssues(base.error.issues, path, 'INVALID_SHAPE'));
    const payloadErrors = validateFallbackPayload(raw, path, 'INVALID_SHAPE');
    if (payloadErrors.length > 0) return err(payloadErrors);
    return ok({
      decl: cloneSafeJson(raw) as CustomStructureDecl,
      fallback: true,
    });
  }

  if (raw.kind.includes(':')) {
    return err([
      {
        code: 'INVALID_SHAPE',
        path: formatPath([...path, 'kind']),
        message: `Invalid custom structure kind "${raw.kind}"`,
        hint: `Use "<namespace>:<name>" in lower-case kebab-case (each part <= 32 chars), excluding reserved namespaces (${RESERVED_KIND_NAMESPACES.join(', ')}).`,
      },
    ]);
  }

  const fallbackShape = StructureDeclInput.safeParse(raw);
  return err(
    fallbackShape.success
      ? [
          {
            code: 'INVALID_SHAPE',
            path: formatPath([...path, 'kind']),
            message: `Unknown structure kind "${raw.kind}"`,
          },
        ]
      : fromZodIssues(fallbackShape.error.issues, path, 'INVALID_SHAPE'),
  );
}

/** Collects per-structure declared ids and runs structural validation hooks. */
function validateDeclaredStructures(
  structures: Readonly<Record<string, AnyStructureDecl>>,
  fallbackStructures: ReadonlySet<string>,
  extensions: SpecExtensionRegistry | undefined,
  errors: ProtocolError[],
): Map<string, Set<string>> {
  // Ids are unique per structure for the whole trace (ADR 0007), so an id
  // removed earlier cannot be reused by a later action.
  const usedIds = new Map<string, Set<string>>();
  for (const [name, decl] of Object.entries(structures)) {
    const ids = new Set<string>();
    if (!fallbackStructures.has(name)) {
      const idRefs = isCustomDecl(decl)
        ? (extensions?.get(decl.kind)?.declIds(decl) ?? [])
        : declIds(decl);
      for (const { id, path } of idRefs) {
        if (ids.has(id))
          errors.push(duplicateId(id, name, ['structures', name, ...path]));
        ids.add(id);
      }
      const issues = isCustomDecl(decl)
        ? (extensions?.get(decl.kind)?.validateDecl?.(decl) ?? [])
        : validateDecl(decl);
      for (const issue of issues)
        errors.push({
          code: 'INVALID_STRUCTURE',
          path: formatPath(['structures', name, ...issue.path]),
          message: issue.message,
          ...(issue.hint === undefined ? {} : { hint: issue.hint }),
        });
    }
    usedIds.set(name, ids);
  }
  return usedIds;
}

/** Parses a document of the current version. */
function parseCurrent(
  input: unknown,
  options?: ParseOptions,
): Result<ExtendedVisualization, readonly ProtocolError[]> {
  const extensions = resolveSpecRegistry(options?.extensions);
  const unknownPolicy = options?.unknownCustomKinds ?? 'error';

  const protoErrors = checkProtoKeys(input);
  if (protoErrors.length > 0) return err(protoErrors);

  const envelope = ExtendedEnvelope.safeParse(input);
  if (!envelope.success)
    return err(fromZodIssues(envelope.error.issues, [], 'INVALID_SHAPE'));
  const doc = envelope.data;

  const structureErrors: ProtocolError[] = [];
  const structures: Record<string, AnyStructureDecl> = {};
  const fallbackStructures = new Set<string>();
  for (const [name, raw] of Object.entries(doc.structures)) {
    const parsed = parseStructureDecl(name, raw, extensions, unknownPolicy);
    if (!parsed.ok) {
      structureErrors.push(...parsed.error);
      continue;
    }
    structures[name] = parsed.value.decl;
    if (parsed.value.fallback) fallbackStructures.add(name);
  }
  // Stop on structure shape or unknown-kind errors just as the built-in
  // envelope pass does, before validating actions against broken structures.
  if (structureErrors.length > 0) return err(structureErrors);

  const errors: ProtocolError[] = checkSources(doc.source, doc.sources);
  const usedIds = validateDeclaredStructures(
    structures,
    fallbackStructures,
    extensions,
    errors,
  );

  // Cross-structure link ids are unique across the whole trace (ADR 0007, 0049).
  // Reserve every explicitly written link id across both top-level `links` and
  // `steps[*].links` up front so generated `l0`, `l1`, ... ids never collide.
  const usedLinkIds = new Set<string>();
  const reservedLinkIds = collectExplicitLinkIds(doc.links, doc.steps);
  const links =
    doc.links === undefined
      ? undefined
      : parseInitialLinks(
          doc.links,
          structures,
          usedLinkIds,
          reservedLinkIds,
          errors,
          extensions,
          fallbackStructures,
        );

  const code = codeOf(doc.source, doc.sources);
  const steps = doc.steps.map((step, s) => {
    if (step.meta !== undefined)
      errors.push(...checkStepCode(step.meta, ['steps', s, 'meta'], code));
    const actions = step.actions.flatMap((raw, a): AnyTargetedAction[] => {
      const path = ['steps', s, 'actions', a];
      const result = parseAction(
        raw,
        structures,
        usedIds,
        path,
        extensions,
        fallbackStructures,
      );
      if (!result.ok) {
        errors.push(...result.error);
        return [];
      }
      return [result.value];
    });
    const stepLinks =
      step.links === undefined
        ? undefined
        : step.links.flatMap((raw, a): LinkAction[] => {
            const path = ['steps', s, 'links', a];
            const result = parseLinkAction(
              raw,
              structures,
              usedLinkIds,
              reservedLinkIds,
              path,
              extensions,
              fallbackStructures,
            );
            if (!result.ok) {
              errors.push(...result.error);
              return [];
            }
            return [result.value];
          });
    return {
      actions,
      ...(stepLinks === undefined ? {} : { links: stepLinks }),
      ...(step.meta === undefined ? {} : { meta: step.meta }),
    };
  });
  if (doc.sections !== undefined)
    errors.push(...checkSections(doc.sections, steps.length));

  const vis: ExtendedVisualization = {
    version: doc.version,
    ...(doc.title === undefined ? {} : { title: doc.title }),
    ...(doc.source === undefined ? {} : { source: doc.source }),
    ...(doc.sources === undefined ? {} : { sources: doc.sources }),
    structures,
    ...(links === undefined ? {} : { links }),
    steps,
    ...(doc.sections === undefined ? {} : { sections: doc.sections }),
  };
  // The version is the first thing to fix, so it is reported first.
  const tooOld = checkFeatures<ProtocolVersion>(
    vis,
    doc.version,
    PROTOCOL_FEATURES,
  );
  if (tooOld !== undefined) errors.unshift(tooOld);
  return errors.length > 0 ? err(errors) : ok(vis);
}

const lineCount = (code: string) => code.split('\n').length;

/**
 * Checks the source code itself: not both forms, one entry per language,
 * and every anchor on a line of its code.
 */
function checkSources(
  source: Source | undefined,
  sources: readonly AnchoredSource[] | undefined,
): ProtocolError[] {
  if (sources === undefined) return [];
  const errors: ProtocolError[] = [];
  if (source !== undefined)
    errors.push({
      code: 'MIXED_SOURCES',
      path: '$.sources',
      message: 'The document gives both `source` and `sources`',
      hint: 'Keep only `sources`, with the code of `source` as one of its languages, or only `source`.',
    });
  const languages = new Map<string, number>();
  sources.forEach(({ language, code, anchors }, k) => {
    const first = languages.get(language);
    if (first !== undefined)
      errors.push({
        code: 'DUPLICATE_LANGUAGE',
        path: formatPath(['sources', k, 'language']),
        message: `Language "${language}" is already used by sources[${first}]`,
        hint: 'Give each language once in `sources`.',
      });
    else languages.set(language, k);
    const lines = lineCount(code);
    for (const [name, line] of Object.entries(anchors))
      if (line > lines)
        errors.push({
          code: 'LINE_OUT_OF_RANGE',
          path: formatPath(['sources', k, 'anchors', name]),
          message: `Anchor "${name}" is on line ${line}, past the end of the ${language} code`,
          hint: `The ${language} code has ${lines} lines.`,
        });
  });
  return errors;
}

/** What steps can point at: lines of `source`, or anchors of `sources`. */
type CodeContext =
  | { readonly form: 'none' }
  | { readonly form: 'source'; readonly lines: number }
  | { readonly form: 'sources'; readonly sources: readonly AnchoredSource[] };

function codeOf(
  source: Source | undefined,
  sources: readonly AnchoredSource[] | undefined,
): CodeContext {
  // With both, `checkSources` reports the mix once; steps are checked
  // against `sources`, which is what a reader shows.
  if (sources !== undefined) return { form: 'sources', sources };
  if (source !== undefined)
    return { form: 'source', lines: lineCount(source.code) };
  return { form: 'none' };
}

/** At most this many names in a hint. */
const HINT_NAMES = 12;

const quoted = (names: readonly string[]) =>
  names.length === 0
    ? ''
    : `${names
        .slice(0, HINT_NAMES)
        .map((n) => `"${n}"`)
        .join(', ')}${names.length > HINT_NAMES ? ', …' : ''}`;

/** Checks a step's `meta.line` or `meta.at` against the document's code. */
function checkStepCode(
  { line, at }: StepMeta,
  path: readonly PropertyKey[],
  code: CodeContext,
): ProtocolError[] {
  const errors: ProtocolError[] = [];
  if (line !== undefined) {
    if (code.form === 'sources')
      errors.push({
        code: 'MIXED_SOURCES',
        path: formatPath([...path, 'line']),
        message:
          '`meta.line` cannot be used with `sources`, whose languages put the step on different lines',
        hint: "Name the step's point in the code in `meta.at`, and give its line in each source's `anchors`.",
      });
    else if (code.form === 'source' && line > code.lines)
      errors.push({
        code: 'LINE_OUT_OF_RANGE',
        path: formatPath([...path, 'line']),
        message: `Line ${line} is past the end of the source code`,
        hint: `The source code has ${code.lines} lines.`,
      });
  }
  if (at !== undefined) {
    const error = anchorError(at, code);
    if (error !== undefined)
      errors.push({ ...error, path: formatPath([...path, 'at']) });
  }
  return errors;
}

function anchorError(
  at: string,
  code: CodeContext,
): Omit<ProtocolError, 'path'> | undefined {
  if (code.form === 'source')
    return {
      code: 'MIXED_SOURCES',
      message: `\`meta.at\` ("${at}") needs \`sources\`, but the document gives \`source\``,
      hint: 'Replace `source` with `sources`: [{ "language", "code", "anchors" }], or point at a line with `meta.line`.',
    };
  if (code.form === 'none')
    return {
      code: 'UNKNOWN_ANCHOR',
      message: `Anchor "${at}" needs code in \`sources\`, but the document has none`,
      hint: 'Give the code in `sources`, each language with an `anchors` map, or remove `meta.at`.',
    };
  const missing = code.sources.filter((s) => !Object.hasOwn(s.anchors, at));
  if (missing.length === 0) return undefined;
  // Anchors that every source has, which `meta.at` could name instead.
  const shared = Object.keys(code.sources[0]!.anchors).filter((name) =>
    code.sources.every((s) => Object.hasOwn(s.anchors, name)),
  );
  const languages = listOf(missing.map((s) => s.language));
  return {
    code: 'UNKNOWN_ANCHOR',
    message: `Anchor "${at}" is not in the ${languages} source${missing.length > 1 ? 's' : ''}`,
    hint: `Every source must map "${at}" to a line in \`anchors\`. ${
      shared.length === 0
        ? 'No anchor is in every source yet.'
        : `Anchors in every source: ${quoted(shared)}.`
    }`,
  };
}

/**
 * Sections start at a step, each after the one before, and have distinct
 * ids. Starting after the previous one also keeps every section non-empty.
 */
function checkSections(
  sections: readonly Section[],
  stepCount: number,
): ProtocolError[] {
  const errors: ProtocolError[] = [];
  const ids = new Set<string>();
  sections.forEach(({ id, start }, k) => {
    if (ids.has(id))
      errors.push({
        code: 'DUPLICATE_SECTION',
        path: formatPath(['sections', k, 'id']),
        message: `Section id "${id}" is already used`,
        hint: 'Section ids must be unique within a document.',
      });
    ids.add(id);
    const previous = sections[k - 1];
    if (start >= stepCount)
      errors.push({
        code: 'SECTION_OUT_OF_RANGE',
        path: formatPath(['sections', k, 'start']),
        message: `Section "${id}" starts at step ${start}, past the last step`,
        hint:
          stepCount === 0
            ? 'The document has no steps, so it can have no sections.'
            : `Steps are numbered 0 to ${stepCount - 1}.`,
      });
    else if (previous !== undefined && start <= previous.start)
      errors.push({
        code: 'SECTION_OUT_OF_ORDER',
        path: formatPath(['sections', k, 'start']),
        message: `Section "${id}" starts at step ${start}, but must start after section "${previous.id}" (step ${previous.start})`,
        hint: 'List sections in the order of their steps; each has at least one step.',
      });
  });
  return errors;
}

/** A missing `version` is left to the shape check, which reports it. */
function checkDocumentVersion(input: unknown): ProtocolError | undefined {
  if (typeof input !== 'object' || input === null || !('version' in input))
    return undefined;
  return checkVersion(input.version);
}

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/**
 * Reports `__proto__` own-keys where documents use names as keys or where
 * first-pass `z.looseObject` schemas would silently strip them (ADR 0050).
 */
function checkProtoKeys(input: unknown): ProtocolError[] {
  const errors: ProtocolError[] = [];
  const check = (obj: unknown, path: PropertyKey[]) => {
    if (isRecord(obj) && Object.hasOwn(obj, '__proto__'))
      errors.push({
        code: 'INVALID_SHAPE',
        path: formatPath([...path, '__proto__']),
        message: '"__proto__" cannot be used as a name',
        hint: 'Choose another name.',
      });
  };
  if (!isRecord(input)) return errors;
  const rawStructures = input['structures'];
  check(rawStructures, ['structures']);
  if (isRecord(rawStructures)) {
    for (const [name, decl] of Object.entries(rawStructures))
      check(decl, ['structures', name]);
  }
  const sources = input['sources'];
  if (Array.isArray(sources))
    sources.forEach((source: unknown, k) => {
      check(isRecord(source) ? source['anchors'] : undefined, [
        'sources',
        k,
        'anchors',
      ]);
    });
  const steps = input['steps'];
  if (Array.isArray(steps))
    steps.forEach((step: unknown, s) => {
      if (!isRecord(step)) return;
      const meta = step['meta'];
      check(isRecord(meta) ? meta['vars'] : undefined, [
        'steps',
        s,
        'meta',
        'vars',
      ]);
      const actions = step['actions'];
      if (Array.isArray(actions))
        actions.forEach((act: unknown, a) => {
          check(act, ['steps', s, 'actions', a]);
        });
      const stepLinks = step['links'];
      if (Array.isArray(stepLinks))
        stepLinks.forEach((lnk: unknown, a) => {
          check(lnk, ['steps', s, 'links', a]);
        });
    });
  return errors;
}

// Kind dispatch. Each helper is generic in the kind, so `kinds[kind]` has
// the matching spec type; the casts restate what the discriminant guarantees.

function normalizeDeclOf<K extends StructureKindName>(
  kind: K,
  input: KindTypeMap[K]['declInput'],
): KindTypeMap[K]['decl'] {
  return kinds[kind].normalizeDecl(input);
}

function declIdsOf<K extends StructureKindName>(
  kind: K,
  decl: KindTypeMap[K]['decl'],
): readonly IdRef[] {
  return kinds[kind].declIds(decl);
}

function normalizeActionOf<K extends StructureKindName>(
  kind: K,
  input: KindTypeMap[K]['actionInput'],
  ctx: ActionContext,
): KindTypeMap[K]['action'] {
  return kinds[kind].normalizeAction(input, ctx);
}

function introducedIdsOf<K extends StructureKindName>(
  kind: K,
  action: KindTypeMap[K]['action'],
): readonly IdRef[] {
  return kinds[kind].introducedIds(action);
}

const normalizeDecl = (input: StructureDeclInputType): StructureDecl =>
  normalizeDeclOf(input.kind, input);

function validateDeclOf<K extends StructureKindName>(
  kind: K,
  decl: KindTypeMap[K]['decl'],
): readonly DeclIssue[] {
  return kinds[kind].validateDecl?.(decl) ?? [];
}

const validateDecl = (decl: StructureDecl): readonly DeclIssue[] =>
  validateDeclOf(decl.kind, decl);

const declIds = (decl: StructureDecl): readonly IdRef[] =>
  declIdsOf(decl.kind, decl);

function duplicateId(
  id: string,
  target: string,
  path: readonly PropertyKey[],
): ProtocolError {
  return {
    code: 'DUPLICATE_ID',
    path: formatPath(path),
    message: `Id "${id}" is already used in "${target}"`,
    hint: 'Ids must be unique within a structure for the whole trace, even after removal; choose a new id.',
  };
}

/** Parses and normalizes an action targeting a registered custom kind. */
function parseCustomAction(
  target: string,
  payload: { type: string; [key: string]: unknown },
  spec: AnyCustomKindSpec,
  usedIds: ReadonlyMap<string, Set<string>>,
  path: readonly PropertyKey[],
): Result<AnyTargetedAction, ProtocolError[]> {
  if (!spec.actionTypes.includes(payload.type)) {
    return fail(
      'UNKNOWN_ACTION',
      [...path, 'type'],
      `"${payload.type}" is not an action of ${spec.kind} "${target}"`,
      `Valid actions for ${spec.kind}: ${spec.actionTypes.join(', ')}.`,
    );
  }
  const parsed = spec.actionInput.safeParse(payload);
  if (!parsed.success)
    return err(fromZodIssues(parsed.error.issues, path, 'INVALID_ACTION'));

  const ids = usedIds.get(target) ?? new Set<string>();
  const allocated = new Set<string>();
  const action = spec.normalizeAction(parsed.data, {
    allocateId(prefix, avoid = []) {
      let n = 0;
      while (ids.has(`${prefix}${n}`) || avoid.includes(`${prefix}${n}`))
        n += 1;
      const id = `${prefix}${n}`;
      ids.add(id);
      allocated.add(id);
      return id;
    },
  });
  if (
    !isRecord(action) ||
    typeof action['type'] !== 'string' ||
    !spec.actionTypes.includes(action['type'])
  ) {
    return fail(
      'INVALID_ACTION',
      [...path, 'type'],
      `Plugin for "${spec.kind}" normalized action type to undeclared ${JSON.stringify(isRecord(action) ? action['type'] : action)}`,
      `Valid actions for ${spec.kind}: ${spec.actionTypes.join(', ')}.`,
    );
  }
  if (Object.hasOwn(action, 'target')) {
    return fail(
      'INVALID_ACTION',
      [...path, 'target'],
      `Plugin for "${spec.kind}" cannot redefine "target" inside a custom action payload`,
      'Omit "target" from the custom kind action schema and normalizeAction return value.',
    );
  }
  const canonical = spec.action.safeParse(action);
  if (!canonical.success)
    return err(fromZodIssues(canonical.error.issues, path, 'INVALID_ACTION'));
  if (Object.hasOwn(canonical.data, 'target')) {
    return fail(
      'INVALID_ACTION',
      [...path, 'target'],
      `Plugin for "${spec.kind}" cannot redefine "target" inside a canonical custom action`,
      'Omit "target" from the custom kind canonical action schema.',
    );
  }
  const errors: ProtocolError[] = [];
  for (const ref of spec.introducedIds(canonical.data)) {
    if (
      ids.has(ref.id) &&
      !allocated.has(ref.id) &&
      !wasAllocated(parsed.data, ref)
    ) {
      errors.push(duplicateId(ref.id, target, [...path, ...ref.path]));
    }
    ids.add(ref.id);
  }
  if (errors.length > 0) return err(errors);
  return ok({ ...canonical.data, target });
}

function parseAction(
  raw: { target: string; type: string; [key: string]: unknown },
  structures: Readonly<Record<string, AnyStructureDecl>>,
  usedIds: ReadonlyMap<string, Set<string>>,
  path: readonly PropertyKey[],
  extensions?: SpecExtensionRegistry,
  fallbackStructures?: ReadonlySet<string>,
): Result<AnyTargetedAction, ProtocolError[]> {
  const { target, ...payload } = raw;
  const decl = Object.hasOwn(structures, target)
    ? structures[target]
    : undefined;
  if (decl === undefined) {
    return fail(
      'UNKNOWN_TARGET',
      [...path, 'target'],
      `No structure named "${target}"`,
      `Declared structures: ${Object.keys(structures).join(', ')}.`,
    );
  }

  if (fallbackStructures?.has(target)) {
    if (payload.type.length > LIMITS.nameLength) {
      return fail(
        'INVALID_ACTION',
        [...path, 'type'],
        `Action type exceeds ${LIMITS.nameLength} characters`,
        'Choose a shorter action type name.',
      );
    }
    const payloadErrors = validateFallbackPayload(
      payload,
      path,
      'INVALID_ACTION',
    );
    if (payloadErrors.length > 0) return err(payloadErrors);
    return ok({
      target,
      ...(cloneSafeJson(payload) as { type: string; [key: string]: unknown }),
    });
  }

  if (isCustomDecl(decl)) {
    const customSpec = extensions?.get(decl.kind);
    if (customSpec === undefined) {
      return fail(
        'UNKNOWN_KIND',
        [...path, 'target'],
        `Custom structure kind "${decl.kind}" for "${target}" is not registered`,
        `Register a plugin for "${decl.kind}" in options.extensions.`,
      );
    }
    return parseCustomAction(target, payload, customSpec, usedIds, path);
  }

  const kind: StructureKindName = decl.kind;
  const spec = kinds[kind];
  if (!spec.actionTypes.includes(raw.type)) {
    return fail(
      'UNKNOWN_ACTION',
      [...path, 'type'],
      `"${raw.type}" is not an action of ${kind} "${target}"`,
      `Valid actions for ${kind}: ${spec.actionTypes.join(', ')}.`,
    );
  }

  const parsed = spec.actionInput.safeParse(payload);
  if (!parsed.success)
    return err(fromZodIssues(parsed.error.issues, path, 'INVALID_ACTION'));

  const ids = usedIds.get(target) ?? new Set<string>();
  // The payload was parsed with this kind's schema, so it is this kind's input.
  const input = parsed.data;
  // Ids generated for this action, which the duplicate check below must not
  // report as duplicates of themselves (ADR 0046).
  const allocated = new Set<string>();
  const action = normalizeActionOf(kind, input, {
    allocateId(prefix, avoid = []) {
      let n = 0;
      while (ids.has(`${prefix}${n}`) || avoid.includes(`${prefix}${n}`))
        n += 1;
      const id = `${prefix}${n}`;
      ids.add(id);
      allocated.add(id);
      return id;
    },
  });
  // Shorthands can produce values the canonical schema rejects, such as an
  // id made from a node name with a space; check the result as well.
  const canonical = spec.action.safeParse(action);
  if (!canonical.success)
    return err(fromZodIssues(canonical.error.issues, path, 'INVALID_ACTION'));
  const errors: ProtocolError[] = [];
  for (const ref of introducedIdsOf(kind, action)) {
    if (
      ids.has(ref.id) &&
      !allocated.has(ref.id) &&
      !wasAllocated(input, ref)
    ) {
      errors.push(duplicateId(ref.id, target, [...path, ...ref.path]));
    }
    ids.add(ref.id);
  }
  if (errors.length > 0) return err(errors);
  return ok({ target, ...action });
}

/**
 * Whether an introduced id was generated during normalisation (and so
 * already reserved), rather than written in the input.
 */
function wasAllocated(input: unknown, ref: IdRef): boolean {
  let node: unknown = input;
  for (const key of ref.path) {
    if (typeof node !== 'object' || node === null) return true;
    node = (node as Record<PropertyKey, unknown>)[key];
  }
  return node === undefined;
}

function fail(
  code: ProtocolErrorCode,
  path: readonly PropertyKey[],
  message: string,
  hint: string,
): Result<never, ProtocolError[]> {
  return err([{ code, path: formatPath(path), message, hint }]);
}

/** Allocates the next free `l<n>` link id, avoiding both used and reserved sets. */
function allocateLinkId(
  used: Set<string>,
  reserved: ReadonlySet<string> = new Set(),
): string {
  let n = 0;
  while (used.has(`l${n}`) || reserved.has(`l${n}`)) n += 1;
  const id = `l${n}`;
  used.add(id);
  return id;
}

function duplicateLinkId(
  id: string,
  path: readonly PropertyKey[],
): ProtocolError {
  return {
    code: 'DUPLICATE_ID',
    path: formatPath(path),
    message: `Link id "${id}" is already used`,
    hint: 'Link ids must be unique across the whole trace, even after removal; choose a new id.',
  };
}

/**
 * Collects all explicitly written link ids from top-level `links` and
 * step-level `link` actions so omitted ids never generate a conflicting `l<n>`.
 */
function collectExplicitLinkIds(
  rawLinks: readonly LinkDeclInput[] | undefined,
  rawSteps: readonly {
    readonly links?:
      readonly { readonly type: string; [key: string]: unknown }[] | undefined;
  }[],
): Set<string> {
  const reserved = new Set<string>();
  for (const item of rawLinks ?? []) {
    if (item.id !== undefined) reserved.add(item.id);
  }
  for (const step of rawSteps) {
    for (const action of step.links ?? []) {
      if (action.type === 'link' && typeof action['id'] === 'string')
        reserved.add(action['id']);
    }
  }
  return reserved;
}

/**
 * Validates and normalizes top-level `links` declarations (ADR 0049).
 */
function parseInitialLinks(
  rawLinks: readonly LinkDeclInput[],
  structures: Readonly<Record<string, AnyStructureDecl>>,
  usedLinkIds: Set<string>,
  reservedLinkIds: ReadonlySet<string>,
  errors: ProtocolError[],
  extensions?: SpecExtensionRegistry,
  fallbackStructures?: ReadonlySet<string>,
): LinkDecl[] {
  const normalized: LinkDecl[] = [];
  rawLinks.forEach((item, k) => {
    const path = ['links', k];
    let id: string;
    if (item.id === undefined) {
      id = allocateLinkId(usedLinkIds, reservedLinkIds);
    } else {
      id = item.id;
      if (usedLinkIds.has(id))
        errors.push(duplicateLinkId(id, [...path, 'id']));
      usedLinkIds.add(id);
    }
    const fromErr = validateLinkEndpoint(
      item.from,
      structures,
      [...path, 'from'],
      'INVALID_STRUCTURE',
      extensions,
      fallbackStructures,
    );
    if (fromErr !== undefined) errors.push(fromErr);
    const toErr = validateLinkEndpoint(
      item.to,
      structures,
      [...path, 'to'],
      'INVALID_STRUCTURE',
      extensions,
      fallbackStructures,
    );
    if (toErr !== undefined) errors.push(toErr);
    if (
      fromErr === undefined &&
      toErr === undefined &&
      item.from.structure === item.to.structure
    ) {
      errors.push({
        code: 'INVALID_STRUCTURE',
        path: formatPath([...path, 'to', 'structure']),
        message: `Cross-structure link "${id}" cannot connect "${item.from.structure}" to itself`,
        hint: 'Point `from` and `to` at two different declared structures.',
      });
    }
    normalized.push({
      id,
      from: item.from,
      to: item.to,
      ...(item.label === undefined ? {} : { label: item.label }),
    });
  });
  return normalized;
}

/** Validates and normalizes one step-level cross-structure link action. */
function parseLinkAction(
  raw: { type: string; [key: string]: unknown },
  structures: Readonly<Record<string, AnyStructureDecl>>,
  usedLinkIds: Set<string>,
  reservedLinkIds: ReadonlySet<string>,
  path: readonly PropertyKey[],
  extensions?: SpecExtensionRegistry,
  fallbackStructures?: ReadonlySet<string>,
): Result<LinkAction, ProtocolError[]> {
  if (!(LINK_ACTION_TYPES as readonly string[]).includes(raw.type)) {
    return fail(
      'UNKNOWN_ACTION',
      [...path, 'type'],
      `"${raw.type}" is not a cross-structure link action`,
      `Valid link actions: ${LINK_ACTION_TYPES.join(', ')}.`,
    );
  }
  const parsed = LinkActionInput.safeParse(raw);
  if (!parsed.success)
    return err(fromZodIssues(parsed.error.issues, path, 'INVALID_ACTION'));

  const action = parsed.data;
  const errors: ProtocolError[] = [];

  if (action.type === 'link') {
    let id: string;
    if (action.id === undefined) {
      id = allocateLinkId(usedLinkIds, reservedLinkIds);
    } else {
      id = action.id;
      if (usedLinkIds.has(id))
        errors.push(duplicateLinkId(id, [...path, 'id']));
      usedLinkIds.add(id);
    }
    const fromErr = validateLinkEndpoint(
      action.from,
      structures,
      [...path, 'from'],
      'INVALID_ACTION',
      extensions,
      fallbackStructures,
    );
    if (fromErr !== undefined) errors.push(fromErr);
    const toErr = validateLinkEndpoint(
      action.to,
      structures,
      [...path, 'to'],
      'INVALID_ACTION',
      extensions,
      fallbackStructures,
    );
    if (toErr !== undefined) errors.push(toErr);
    if (
      fromErr === undefined &&
      toErr === undefined &&
      action.from.structure === action.to.structure
    ) {
      errors.push({
        code: 'INVALID_ACTION',
        path: formatPath([...path, 'to', 'structure']),
        message: `Cross-structure link "${id}" cannot connect "${action.from.structure}" to itself`,
        hint: 'Point `from` and `to` at two different declared structures.',
      });
    }
    if (errors.length > 0) return err(errors);
    return ok({
      type: 'link',
      id,
      from: action.from,
      to: action.to,
      ...(action.label === undefined ? {} : { label: action.label }),
    });
  }

  if (action.type === 'relink') {
    const fromErr =
      action.from === undefined
        ? undefined
        : validateLinkEndpoint(
            action.from,
            structures,
            [...path, 'from'],
            'INVALID_ACTION',
            extensions,
            fallbackStructures,
          );
    if (fromErr !== undefined) errors.push(fromErr);
    const toErr =
      action.to === undefined
        ? undefined
        : validateLinkEndpoint(
            action.to,
            structures,
            [...path, 'to'],
            'INVALID_ACTION',
            extensions,
            fallbackStructures,
          );
    if (toErr !== undefined) errors.push(toErr);
    if (
      fromErr === undefined &&
      toErr === undefined &&
      action.from !== undefined &&
      action.to !== undefined &&
      action.from.structure === action.to.structure
    ) {
      errors.push({
        code: 'INVALID_ACTION',
        path: formatPath([...path, 'to', 'structure']),
        message: `Cross-structure link "${action.id}" cannot connect "${action.from.structure}" to itself`,
        hint: 'Point `from` and `to` at two different declared structures.',
      });
    }
    if (errors.length > 0) return err(errors);
    return ok(action);
  }

  return ok(action);
}

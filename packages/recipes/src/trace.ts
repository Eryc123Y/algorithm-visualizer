/**
 * Where an algorithm records its run (ADR 0019): it declares structures,
 * starts steps at anchors of its code and starts sections. A recording
 * trace writes them into a document; a silent trace drops them, so the
 * same code builds a starting state without animating it (ADR 0018).
 */
import {
  actionTypesOf,
  type LinkDeclInput,
  type Locale,
  type StepMeta,
  type StructureDeclInput,
  type StructureKindName,
} from '@algomotion/spec';

import type {
  Handle,
  LinkCreateInput,
  LinkUpdateInput,
  Recorder,
} from './recorder.ts';
import type { JoinedCode, Listing } from './snippet.ts';
import { textIn, type Text } from './text.ts';

export interface StepOptions {
  /** The step's name (ADR 0020); by default its anchor. */
  readonly id?: string;
  /** Variables to show with the step. */
  readonly vars?: StepMeta['vars'];
}

export interface Trace {
  /** The locale the run is written in (ADR 0045). */
  readonly locale: Locale;
  /**
   * `text` in the run's locale, for the labels, notes and annotations a
   * recipe passes to its structures.
   */
  say(text: Text): string;
  /**
   * Declares a structure and returns the handle that records its actions.
   * `heading` names it where a figure would show its id (ADR 0045).
   */
  add<const D extends StructureDeclInput>(
    name: string,
    decl: D,
    options?: { readonly heading?: Text },
  ): Handle<D['kind']>;
  /**
   * Starts a step at an anchor of the code, which names a line in every
   * language (ADR 0017), or at `null` for a step with no line, such as
   * "The array is sorted.". Actions recorded until the next step belong to
   * it. The step is named after its anchor unless `id` says otherwise; a
   * step at `null` needs an `id` to be named.
   */
  step(anchor: string | null, narration: Text, options?: StepOptions): void;
  /**
   * Starts a section at the next step (ADR 0020). Its id is a selector, the
   * same in every locale; its title is in the run's locale.
   */
  section(id: string, title: Text): void;
  /** Declares an initial cross-structure link before the first step (ADR 0049). */
  declareLink(spec: LinkDeclInput): void;
  /** Creates a cross-structure link in the current step (ADR 0049). */
  link(spec: LinkCreateInput): void;
  /** Removes an active cross-structure link in the current step (ADR 0049). */
  unlink(id: string): void;
  /** Retargets or relabels an active cross-structure link in the current step (ADR 0049). */
  relink(spec: LinkUpdateInput): void;
  /** Highlights active cross-structure links for the current step only (ADR 0049). */
  highlightLinks(ids: readonly string[]): void;
}

/** A handle whose methods record nothing. */
export function silentHandle<K extends StructureKindName>(kind: K): Handle<K> {
  const handle: Record<string, () => unknown> = {};
  for (const type of actionTypesOf(kind)) handle[type] = () => handle;
  return Object.freeze(handle) as unknown as Handle<K>;
}

/** A trace that records nothing, though it still speaks `locale`. */
export function silentTrace(locale: Locale = 'en'): Trace {
  return {
    locale,
    say: (text) => textIn(text, locale),
    add: <const D extends StructureDeclInput>(_: string, decl: D) =>
      silentHandle(decl.kind),
    step: () => undefined,
    section: () => undefined,
    declareLink: () => undefined,
    link: () => undefined,
    unlink: () => undefined,
    relink: () => undefined,
    highlightLinks: () => undefined,
  };
}

/**
 * A trace that records into `recorder`, whose code has `anchors`. Unknown
 * anchors and empty narrations are programming errors, so they throw an
 * Error rather than a RangeError.
 */
export function recordingTrace(
  recorder: Recorder,
  anchors: ReadonlySet<string>,
  locale: Locale = 'en',
): Trace {
  return {
    locale,
    say: (text) => textIn(text, locale),
    add: <const D extends StructureDeclInput>(
      name: string,
      decl: D,
      { heading }: { readonly heading?: Text } = {},
    ) =>
      recorder.add(
        name,
        decl,
        heading === undefined ? {} : { heading: textIn(heading, locale) },
      ),
    step(anchor, text, { id, vars } = {}) {
      if (anchor !== null && !anchors.has(anchor))
        throw new Error(`No anchor "${anchor}" in the code`);
      const narration = textIn(text, locale);
      if (narration.trim() === '') throw new Error('A step needs a narration');
      const name = id ?? anchor ?? undefined;
      recorder.step({
        ...(name === undefined ? {} : { id: name }),
        ...(anchor === null ? {} : { at: anchor }),
        narration,
        ...(vars === undefined ? {} : { vars }),
      });
    },
    section(id, title) {
      recorder.section(id, textIn(title, locale));
    },
    declareLink(spec) {
      recorder.declareLink(spec);
    },
    link(spec) {
      recorder.link(spec);
    },
    unlink(id) {
      recorder.unlink(id);
    },
    relink(spec) {
      recorder.relink(spec);
    },
    highlightLinks(ids) {
      recorder.highlightLinks(ids);
    },
  };
}

/**
 * The trace of one listing among joined ones: a step names a marker of
 * `listing`, which becomes the document's anchor for it, and is named after
 * the marker. `first`, if given, runs right after the first step starts,
 * e.g. to clear pointers an earlier operation left behind.
 */
export function listingTrace(
  trace: Trace,
  code: JoinedCode,
  listing: Listing,
  first?: () => void,
): Trace {
  let pending = first;
  return {
    locale: trace.locale,
    say: (text) => trace.say(text),
    add: (name, decl, options) => trace.add(name, decl, options),
    step(marker, narration, options = {}) {
      const id = options.id ?? marker ?? undefined;
      trace.step(
        marker === null ? null : code.anchor(listing, marker),
        narration,
        { ...options, ...(id === undefined ? {} : { id }) },
      );
      const run = pending;
      pending = undefined;
      run?.();
    },
    section: (id, title) => trace.section(id, title),
    declareLink: (spec) => trace.declareLink(spec),
    link: (spec) => trace.link(spec),
    unlink: (id) => trace.unlink(id),
    relink: (spec) => trace.relink(spec),
    highlightLinks: (ids) => trace.highlightLinks(ids),
  };
}

/**
 * A trace that runs `first` right after its first step starts. Structures
 * use it to show what their declaration cannot, such as the heights of an
 * AVL tree, so the marks are there from the first step of an operation.
 */
export function afterFirstStep(trace: Trace, first: () => void): Trace {
  let pending: (() => void) | undefined = first;
  return {
    locale: trace.locale,
    say: (text) => trace.say(text),
    add: (name, decl, options) => trace.add(name, decl, options),
    step(anchor, narration, options) {
      trace.step(anchor, narration, options);
      const run = pending;
      pending = undefined;
      run?.();
    },
    section: (id, title) => trace.section(id, title),
    declareLink: (spec) => trace.declareLink(spec),
    link: (spec) => trace.link(spec),
    unlink: (id) => trace.unlink(id),
    relink: (spec) => trace.relink(spec),
    highlightLinks: (ids) => trace.highlightLinks(ids),
  };
}

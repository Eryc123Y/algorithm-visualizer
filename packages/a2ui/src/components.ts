/**
 * Declarative A2UI v1.0 flat component-tree builders (ADR 0051).
 *
 * Produces deterministic, cycle-free adjacency lists rooted at `id: "root"`
 * for:
 * - interactive Basic Catalog surfaces (stepped SVG + controls + narration +
 *   variables + code + sections + language switches),
 * - multi-frame Basic Catalog series strips (`steps` selectors), and
 * - custom `AlgoMotionPlayer` catalog surfaces.
 */
import type { Locale, Section } from '@algomotion/spec';

import { A2UI_CHROME_TEXT, languageLabel } from './chrome.ts';
import type {
  A2uiActionSpec,
  A2uiCheckRule,
  A2uiComponent,
} from './protocol.ts';

export interface BasicTreeConfig {
  readonly maxFrame: number;
  readonly locale: Locale;
  readonly hasVars: boolean;
  readonly includeCode: boolean;
  readonly languages: readonly (string | undefined)[];
  readonly includeControls: boolean;
  readonly sections: readonly Section[];
}

/** Appends a Basic Catalog `Button` with a child `Text` node to `out`. */
function pushButton(
  out: A2uiComponent[],
  id: string,
  label: string,
  event: A2uiActionSpec['event'],
  variant: 'default' | 'primary' | 'borderless',
  checks?: readonly A2uiCheckRule[],
): void {
  const labelId = `${id}_label`;
  out.push(
    {
      id,
      component: 'Button',
      child: labelId,
      action: { event },
      variant,
      ...(checks === undefined ? {} : { '@checks': checks }),
    },
    { id: labelId, component: 'Text', text: label, variant: 'body' },
  );
}

/** Appends code-language selector buttons and code block to a Basic Catalog tree. */
function appendCodeBlock(
  components: A2uiComponent[],
  namedLanguages: readonly string[],
  locale: Locale,
): void {
  if (namedLanguages.length > 1) {
    const langButtonIds: string[] = [];
    const langButtons: A2uiComponent[] = [];
    namedLanguages.forEach((lang, idx) => {
      const id = `lang_btn_${idx}`;
      langButtonIds.push(id);
      pushButton(
        langButtons,
        id,
        languageLabel(lang, locale),
        { name: 'select_language', context: { language: lang } },
        'borderless',
      );
    });
    components.push(
      { id: 'languages_row', component: 'Row', children: langButtonIds },
      ...langButtons,
    );
  }
  components.push({
    id: 'code',
    component: 'Text',
    text: { '@path': '/codeText' },
    variant: 'body',
  });
}

/** Appends section-jump buttons to a Basic Catalog tree. */
function appendSectionButtons(
  components: A2uiComponent[],
  sections: readonly Section[],
): void {
  const sectionButtonIds: string[] = [];
  const sectionButtons: A2uiComponent[] = [];
  sections.forEach((section, idx) => {
    const id = `section_btn_${idx}`;
    sectionButtonIds.push(id);
    pushButton(
      sectionButtons,
      id,
      section.title,
      { name: 'select_section', context: { sectionId: section.id } },
      'borderless',
    );
  });
  components.push(
    { id: 'sections_row', component: 'Row', children: sectionButtonIds },
    ...sectionButtons,
  );
}

/** Appends timeline slider + seek button and step navigation buttons to a Basic Catalog tree. */
function appendControlBar(
  components: A2uiComponent[],
  maxFrame: number,
  locale: Locale,
): void {
  const t = A2UI_CHROME_TEXT[locale];
  const canPrevCheck: readonly A2uiCheckRule[] = [
    { condition: { '@path': '/canPrev' } },
  ];
  const canNextCheck: readonly A2uiCheckRule[] = [
    { condition: { '@path': '/canNext' } },
  ];

  components.push(
    { id: 'controls_divider', component: 'Divider', axis: 'horizontal' },
    {
      id: 'timeline_row',
      component: 'Row',
      align: 'center',
      children: ['timeline_slider', 'btn_seek'],
    },
    {
      id: 'timeline_slider',
      component: 'Slider',
      value: { '@path': '/frame' },
      min: 0,
      max: maxFrame,
      steps: maxFrame,
      label: t.timeline,
    },
  );
  pushButton(
    components,
    'btn_seek',
    t.seek,
    { name: 'seek', context: { frame: { '@path': '/frame' } } },
    'default',
  );
  components.push({
    id: 'controls_row',
    component: 'Row',
    justify: 'spaceBetween',
    children: ['btn_first', 'btn_prev', 'btn_next', 'btn_last'],
  });
  pushButton(
    components,
    'btn_first',
    t.first,
    { name: 'first' },
    'borderless',
    canPrevCheck,
  );
  pushButton(
    components,
    'btn_prev',
    t.previous,
    { name: 'prev' },
    'default',
    canPrevCheck,
  );
  pushButton(
    components,
    'btn_next',
    t.next,
    { name: 'next' },
    'primary',
    canNextCheck,
  );
  pushButton(
    components,
    'btn_last',
    t.last,
    { name: 'last' },
    'borderless',
    canNextCheck,
  );
}

/**
 * Builds the flat A2UI v1.0 Basic Catalog component adjacency list for an
 * interactive single-surface algomotion viewer.
 */
export function buildBasicComponents(
  config: BasicTreeConfig,
): readonly A2uiComponent[] {
  const components: A2uiComponent[] = [];
  const columnChildren: string[] = ['header', 'status', 'stage', 'narration'];
  const namedLanguages = config.languages.filter(
    (l): l is string => l !== undefined,
  );

  if (config.hasVars) columnChildren.push('vars');
  if (config.includeCode) {
    if (namedLanguages.length > 1) columnChildren.push('languages_row');
    columnChildren.push('code');
  }
  if (config.sections.length > 0) columnChildren.push('sections_row');
  if (config.includeControls && config.maxFrame > 0) {
    columnChildren.push('controls_divider', 'timeline_row', 'controls_row');
  }

  components.push(
    { id: 'root', component: 'Card', child: 'layout' },
    { id: 'layout', component: 'Column', children: columnChildren },
    {
      id: 'header',
      component: 'Text',
      text: { '@path': '/title' },
      variant: 'body',
    },
    {
      id: 'status',
      component: 'Text',
      text: { '@path': '/status' },
      variant: 'caption',
    },
    {
      id: 'stage',
      component: 'Image',
      url: { '@path': '/imageUrl' },
      description: { '@path': '/imageAlt' },
      fit: 'contain',
    },
    {
      id: 'narration',
      component: 'Text',
      text: { '@path': '/narration' },
      variant: 'body',
    },
  );

  if (config.hasVars) {
    components.push({
      id: 'vars',
      component: 'Text',
      text: { '@path': '/varsText' },
      variant: 'caption',
    });
  }
  if (config.includeCode) {
    appendCodeBlock(components, namedLanguages, config.locale);
  }
  if (config.sections.length > 0) {
    appendSectionButtons(components, config.sections);
  }
  if (config.includeControls && config.maxFrame > 0) {
    appendControlBar(components, config.maxFrame, config.locale);
  }

  return components;
}

/**
 * Builds a flat A2UI v1.0 Basic Catalog strip displaying multiple selected
 * frames (`steps` series) sharing one trace-wide canvas.
 */
export function buildBasicSeriesComponents(
  count: number,
): readonly A2uiComponent[] {
  const cardIds = Array.from({ length: count }, (_, i) => `frame_card_${i}`);
  const components: A2uiComponent[] = [
    { id: 'root', component: 'Card', child: 'series_layout' },
    {
      id: 'series_layout',
      component: 'Column',
      children: ['header', ...cardIds],
    },
    {
      id: 'header',
      component: 'Text',
      text: { '@path': '/title' },
      variant: 'body',
    },
  ];

  for (let i = 0; i < count; i++) {
    components.push(
      { id: `frame_card_${i}`, component: 'Card', child: `frame_col_${i}` },
      {
        id: `frame_col_${i}`,
        component: 'Column',
        children: [`frame_status_${i}`, `frame_img_${i}`, `frame_note_${i}`],
      },
      {
        id: `frame_status_${i}`,
        component: 'Text',
        text: { '@path': `/frames/${i}/status` },
        variant: 'caption',
      },
      {
        id: `frame_img_${i}`,
        component: 'Image',
        url: { '@path': `/frames/${i}/imageUrl` },
        description: { '@path': `/frames/${i}/imageAlt` },
        fit: 'contain',
      },
      {
        id: `frame_note_${i}`,
        component: 'Text',
        text: { '@path': `/frames/${i}/narration` },
        variant: 'body',
      },
    );
  }

  return components;
}

/**
 * Builds the flat A2UI v1.0 component list for the custom `AlgoMotionPlayer`
 * catalog (`A2UI_ALGOMOTION_CATALOG_ID`).
 */
export function buildCustomPlayerComponents(
  hasLanguage: boolean,
): readonly A2uiComponent[] {
  return [
    { id: 'root', component: 'Card', child: 'player' },
    {
      id: 'player',
      component: 'AlgoMotionPlayer',
      document: { '@path': '/player/document' },
      frame: { '@path': '/player/frame' },
      selector: { '@path': '/player/selector' },
      theme: { '@path': '/player/theme' },
      layout: { '@path': '/player/layout' },
      locale: { '@path': '/player/locale' },
      ...(hasLanguage ? { language: { '@path': '/player/language' } } : {}),
    },
  ];
}

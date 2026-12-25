/**
 * Localized UI labels emitted in A2UI Basic Catalog components (ADR 0045, 0051).
 *
 * Mirrors `@algomotion/elements` chrome wording in English and Simplified
 * Chinese without `Intl` dependencies.
 */
import type { Locale } from '@algomotion/spec';

export interface A2uiChromeText {
  readonly initialState: string;
  readonly first: string;
  readonly previous: string;
  readonly next: string;
  readonly last: string;
  readonly seek: string;
  readonly timeline: string;
  readonly variables: string;
  readonly sections: string;
  readonly code: string;
  readonly pseudocode: string;
  frameStatus(index: number, length: number, section?: string): string;
}

export const A2UI_CHROME_TEXT: Readonly<Record<Locale, A2uiChromeText>> = {
  en: {
    initialState: 'Initial state.',
    first: 'First',
    previous: 'Previous',
    next: 'Next',
    last: 'Last',
    seek: 'Go',
    timeline: 'Frame',
    variables: 'Variables',
    sections: 'Sections',
    code: 'Code',
    pseudocode: 'Pseudocode',
    frameStatus: (index, length, section) =>
      `Frame ${index} of ${length}${section === undefined ? '' : `, ${section}`}`,
  },
  zh: {
    initialState: '初始状态。',
    first: '首帧',
    previous: '上一步',
    next: '下一步',
    last: '末帧',
    seek: '跳转',
    timeline: '帧',
    variables: '变量',
    sections: '章节',
    code: '代码',
    pseudocode: '伪代码',
    frameStatus: (index, length, section) =>
      `第 ${index} 帧，共 ${length} 帧${section === undefined ? '' : `：${section}`}`,
  },
};

const LANGUAGE_LABELS: Readonly<Record<string, string>> = {
  python: 'Python',
  cpp: 'C++',
  java: 'Java',
  javascript: 'JavaScript',
};

/** Human-readable display name for a source code language tag. */
export function languageLabel(
  language: string | undefined,
  locale: Locale,
): string {
  if (language === undefined) return A2UI_CHROME_TEXT[locale].code;
  if (language === 'pseudocode') return A2UI_CHROME_TEXT[locale].pseudocode;
  return LANGUAGE_LABELS[language] ?? language;
}

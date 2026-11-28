import { formatNumber } from './format';
import type { MessageValue, TranslateParams } from './types';

const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** The text of a message for `params.count` (a plain string is returned as is), placeholders still in it. */
export function selectForm(value: MessageValue, params: TranslateParams | undefined): string {
  if (typeof value === 'string') return value;
  const count = params && Object.hasOwn(params, 'count') ? params.count : undefined;
  const number = typeof count === 'number' ? count : typeof count === 'string' && count.trim() !== '' ? Number(count) : NaN;
  return value[number === 1 ? 'one' : 'other'] ?? value.other;
}

/**
 * Selects the plural form and fills `{name}` placeholders. A placeholder without a parameter is left as written.
 * `count` prints with en-IN grouping and Latin digits; other numbers print as they are (format money yourself and
 * pass the string). A `{t: key}` parameter is translated by `translateNested`.
 */
export function formatMessage(value: MessageValue, params: TranslateParams | undefined, translateNested: (key: string) => string): string {
  const text = selectForm(value, params);
  if (!params) return text;
  return text.replace(PLACEHOLDER, (match, name: string) => {
    if (!Object.hasOwn(params, name)) return match;
    const param = params[name];
    if (typeof param === 'number') return name === 'count' ? formatNumber(param) : String(param);
    if (typeof param === 'string') return param;
    return param && typeof param.t === 'string' ? translateNested(param.t) : match;
  });
}

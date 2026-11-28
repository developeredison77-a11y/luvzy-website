import { Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { englishText } from './english';
import type { MessageKey, NestedKey } from './types';

type TransParams = Record<string, string | number | NestedKey | ReactElement>;

// Elements cannot go through the string formatter, so they are swapped for a marker and put back afterwards.
const MARK = '\u0001';
const MARKER = new RegExp(`${MARK}([A-Za-z_][A-Za-z0-9_]*)${MARK}`, 'g');

/**
 * A message with React elements in it: `<Trans k={key} params={{ terms: <Link to="/terms">…</Link> }} />` for a
 * text such as "I accept the {terms}". Strings, numbers and `{t: key}` params work as in `t()`.
 */
export function TextWithLinks({ k, params = {} }: { k: MessageKey; params?: TransParams }): ReactNode {
  const t = englishText;
  const elements: Record<string, ReactElement> = {};
  const plain: Record<string, string | number | NestedKey> = {};
  for (const [name, value] of Object.entries(params)) {
    if (isValidElement(value)) { elements[name] = value; plain[name] = `${MARK}${name}${MARK}`; } else plain[name] = value;
  }
  const text = t(k, plain);
  if (Object.keys(elements).length === 0) return <>{text}</>;
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(MARKER)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(text.slice(last, index));
    nodes.push(<Fragment key={`${match[1]}-${index}`}>{elements[match[1]]}</Fragment>);
    last = index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <>{nodes}</>;
}

import enGenerated from './generated/en.json';
import { formatMessage } from './message';
import type { MessageKey, Messages, TranslateFn } from './types';

const messages = (enGenerated as { messages: Messages }).messages;
export const englishText: TranslateFn = (key, params) => {
  const value = messages[key];
  if (value === undefined) {
    if (import.meta.env.DEV) console.warn(`[text] Missing English text for ${key}`);
    return key;
  }
  return formatMessage(value, params, (nested) => englishText(nested as MessageKey));
};
export const ENGLISH_LOCALE = 'en';
export const englishLocale = () => ({ locale: 'en' as const, direction: 'ltr' as const, languages: [] });

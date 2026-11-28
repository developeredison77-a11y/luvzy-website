import type { MessageKey } from './generated/keys';
export type { MessageKey };
export type PluralForms = { one?: string; other: string };
export type MessageValue = string | PluralForms;
export type Messages = Record<string, MessageValue>;
export type NestedKey = { t: string };
export type TranslateParams = Record<string, string | number | NestedKey>;
export type TranslateFn = (key: MessageKey, params?: TranslateParams) => string;

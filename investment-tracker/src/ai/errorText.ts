// SHARED FILE: identical in every app that has src/ai/.
import { t, type TKey } from '../i18n';
import { AiError } from './aiClient';

/** Why the AI did not answer, in the person's language. */
export function aiErrorText(err: unknown): string {
  return t(`ai.error.${err instanceof AiError ? err.code : 'UPSTREAM'}` as TKey);
}

import { enUS, ptBR } from 'date-fns/locale';
import { getLang } from '../i18n';

/** date-fns locale for the person's language: month and weekday names follow it. */
export function dfLocale() {
  return getLang() === 'pt' ? ptBR : enUS;
}

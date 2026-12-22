// The page-loading fallback (src/shell/). SHARED FILE: identical in every app that has src/shell/.
import { defineDict } from '../lang';

export const shell = defineDict(
  { 'shell.failed': 'This page could not be loaded. Check the connection and try again.', 'shell.retry': 'Try again' },
  { 'shell.failed': 'Não foi possível carregar esta página. Verifique a conexão e tente de novo.', 'shell.retry': 'Tentar de novo' }
);

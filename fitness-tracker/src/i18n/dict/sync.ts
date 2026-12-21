import { defineDict } from '../lang';

// SyncStatusBadge's text. SHARED FILE: identical in every app that has src/sync/.
export default defineDict(
  {
    'sync.starting': 'Connecting…',
    'sync.synced': 'Saved on the server',
    'sync.saving': 'Saving…',
    'sync.offline': 'Offline · saved on this device',
    'sync.blocked': 'Saving paused',
    'sync.readonly': 'Read only',
    'sync.lastSynced': 'Last synced: {when}',
    'sync.shrinkWarning': 'This change deletes {removed} of {total} items at once, so it was not sent to the server.',
    'sync.forceConfirm': 'Delete these items on the server too, for everyone?',
    'sync.forceSave': 'It was on purpose, save',
  },
  {
    'sync.starting': 'Conectando…',
    'sync.synced': 'Salvo no servidor',
    'sync.saving': 'Salvando…',
    'sync.offline': 'Sem conexão · salvo neste aparelho',
    'sync.blocked': 'Salvamento pausado',
    'sync.readonly': 'Somente leitura',
    'sync.lastSynced': 'Última sincronização: {when}',
    'sync.shrinkWarning': 'Esta alteração apaga {removed} de {total} itens de uma vez, então não foi enviada ao servidor.',
    'sync.forceConfirm': 'Apagar esses itens também no servidor, para todos?',
    'sync.forceSave': 'Foi de propósito, salvar',
  },
);

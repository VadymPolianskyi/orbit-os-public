import { defineDict } from '../lang';

// Errors shown in toasts: the client's own, and the server's known messages (server/server.js
// answers in English; errorText() in store/toastStore.ts maps these, anything else shows as is).
export default defineDict(
  {
    'err.readImage': 'Could not read the image',
    'err.unsupportedFile': 'Unsupported file: {name}',
    'err.busy': 'Already being processed',
    'err.tooLarge': 'File larger than 25 MB',
    'err.emptyFile': 'The file is empty',
    'err.notZip': 'Not a valid backup file (zip)',
    'err.noData': 'The backup has no data.json',
    'err.badJson': "The backup's data.json is not valid JSON",
    'err.notSaude': 'Not a Saúde backup',
    'err.noProposal': 'No proposal waiting',
    'err.notFound': 'Not found — it may have been deleted',
    'err.trash': 'This document is in the trash',
    'err.network': 'The Saúde server is not answering',
  },
  {
    'err.readImage': 'Não foi possível ler a imagem',
    'err.unsupportedFile': 'Arquivo não suportado: {name}',
    'err.busy': 'Já está sendo processado',
    'err.tooLarge': 'Arquivo maior que 25 MB',
    'err.emptyFile': 'O arquivo está vazio',
    'err.notZip': 'Não é um arquivo de backup válido (zip)',
    'err.noData': 'O backup não tem data.json',
    'err.badJson': 'O data.json do backup não é um JSON válido',
    'err.notSaude': 'Não é um backup do Saúde',
    'err.noProposal': 'Nenhuma proposta aguardando',
    'err.notFound': 'Não encontrado — talvez tenha sido excluído',
    'err.trash': 'Este documento está na lixeira',
    'err.network': 'O servidor do Saúde não está respondendo',
  },
);

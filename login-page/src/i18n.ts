// The login page in English or Portuguese. Nobody is signed in yet, so the choice is this
// browser's: the EN | PT switch under the card (remembered here), else the browser's language.
export type Lang = 'en' | 'pt';
export const LANG_KEY = 'orbit-lang';

const en = {
  foot: 'The Polianskyi family dashboard',
  loading: 'Loading…',
  noConnTitle: 'Cannot reach the login service',
  noConnLead: 'The login service did not answer. Try again in a moment.',
  retry: 'Try again',
  opening: 'Opening Orbit…',
  signingOut: 'Signing out…',
  signOutFailed: 'Could not sign out right now. Try again.',
  somethingWrong: 'Something went wrong while signing in. Try again.',
  unauthorized: 'The account <strong>{account}</strong> has no access to Orbit. Sign in with another account.',
  signedOut: 'You signed out.',
  oops: 'Oops',
  backToLogin: 'Back to sign in',
  title: 'Sign in',
  lead: "The household's finances, investments, health and goals, in one place.",
  signInWith: 'Sign in with {provider}',
  orPassword: 'or with username and password',
  username: 'Username',
  password: 'Password',
  submit: 'Sign in',
  noMethod: 'No sign-in method is configured.',
  googleFailed: 'Could not open the Google sign-in. Try again.',
  fillBoth: 'Enter your username and password.',
  wrong: 'Wrong username or password.',
  locked: 'Too many attempts in a row. Wait a few minutes and try again.',
  failed: 'Could not sign in right now. Try again in a moment.',
  docTitle: 'Sign in · Orbit',
  language: 'Language',
};

const pt: Record<keyof typeof en, string> = {
  foot: 'Painel pessoal da família Polianskyi',
  loading: 'Carregando…',
  noConnTitle: 'Sem conexão com o login',
  noConnLead: 'O serviço de login não respondeu. Tente de novo em instantes.',
  retry: 'Tentar de novo',
  opening: 'Abrindo o Orbit…',
  signingOut: 'Saindo…',
  signOutFailed: 'Não foi possível sair agora. Tente de novo.',
  somethingWrong: 'Algo deu errado ao entrar. Tente de novo.',
  unauthorized: 'A conta <strong>{account}</strong> não tem acesso ao Orbit. Entre com outra conta.',
  signedOut: 'Você saiu da sua conta.',
  oops: 'Ops',
  backToLogin: 'Voltar ao login',
  title: 'Entrar',
  lead: 'Finanças, investimentos, saúde e metas da casa, num lugar só.',
  signInWith: 'Entrar com {provider}',
  orPassword: 'ou com usuário e senha',
  username: 'Usuário',
  password: 'Senha',
  submit: 'Entrar',
  noMethod: 'Nenhuma forma de login está configurada.',
  googleFailed: 'Não foi possível abrir o login do Google. Tente de novo.',
  fillBoth: 'Preencha usuário e senha.',
  wrong: 'Usuário ou senha incorretos.',
  locked: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
  failed: 'Não foi possível entrar agora. Tente de novo em instantes.',
  docTitle: 'Entrar · Orbit',
  language: 'Idioma',
};

export const DICTS = { en, pt };
export type Key = keyof typeof en;

function initial(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'en' || saved === 'pt') return saved;
  } catch {
    /* no storage */
  }
  const nav = typeof navigator !== 'undefined' ? navigator.language || '' : '';
  return nav.toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

let current: Lang = initial();

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  current = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* no storage */
  }
}

export function t(key: Key, vars?: Record<string, string>): string {
  const text = DICTS[current][key];
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m) : text;
}

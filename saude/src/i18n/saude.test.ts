// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { setLang } from './lang';
import { t, tl } from './index';
import { buildSummary } from '../utils/summary';
import { errorText } from '../store/toastStore';
import { formatDay } from '../utils/dates';

afterEach(() => void setLang('en'));

it('plural alerts follow the language', () => {
  void setLang('en');
  expect(t('alert.expired', { count: 1 })).toBe('1 expired');
  expect(t('cab.boxes', { count: 2 })).toBe('2 boxes');
  void setLang('pt');
  expect(t('alert.expiring', { count: 1 })).toBe('1 vence em breve');
  expect(t('alert.expiring', { count: 3 })).toBe('3 vencem em breve');
});

it('Gemini text is shown in the UI language, falling back to PT', () => {
  const text = { pt: 'febre', en: 'fever', uk: 'жар' };
  void setLang('en');
  expect(tl(text)).toBe('fever');
  void setLang('pt');
  expect(tl(text)).toBe('febre');
  expect(tl({ pt: 'só pt', en: '', uk: '' }, 'en')).toBe('só pt');
});

it('the hub summary names an untitled follow-up in the UI language', () => {
  const data = {
    medicines: [], packages: [], doseLog: [], people: [{ id: 'p1', name: 'A' }],
    documents: [{ id: 'd1', personId: 'p1', type: 'lab', followUpOn: '2099-01-01' }],
    settings: { expiringWithinDays: 60 },
  } as unknown as Parameters<typeof buildSummary>[0];
  void setLang('pt');
  expect(buildSummary(data, new Date('2026-12-17')).nextFollowUp?.title).toBe('Exame');
  void setLang('en');
  expect(buildSummary(data, new Date('2026-12-17')).nextFollowUp?.title).toBe('Lab');
});

it('known server errors are shown in the UI language; unknown ones as they came', () => {
  void setLang('pt');
  expect(errorText(new Error('Not a Saúde backup'))).toBe('Não é um backup do Saúde');
  expect(errorText(new Error('Medicine not found'))).toBe('Não encontrado — talvez tenha sido excluído');
  expect(errorText(new Error('Gemini quota exceeded'))).toBe('Gemini quota exceeded');
  void setLang('en');
  expect(errorText(new Error('Already being processed'))).toBe('Already being processed');
});

it('dates follow the language', () => {
  void setLang('pt');
  expect(formatDay('2026-03-05')).toBe('05/03/2026');
  void setLang('en');
  expect(formatDay('2026-03-05')).toBe('03/05/2026');
});

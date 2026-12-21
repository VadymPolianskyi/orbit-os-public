import { describe, it, expect, afterEach } from 'vitest';
import { ageLabel, kindLabel, priorityLabel } from './shoppingUi';
import { setLang } from '../../i18n/lang';

// Stored values ('urgent', 'avulso') stay as they are; only what is shown follows the language.
describe('shopping labels follow the language', () => {
  afterEach(() => setLang('pt'));

  it('priority, entry kind and age in English', () => {
    setLang('en');
    expect(priorityLabel('urgent')).toBe('Urgent');
    expect(priorityLabel('want')).toBe('Want');
    expect(kindLabel('avulso')).toBe('One-off');
    expect(ageLabel(0)).toBe('today');
    expect(ageLabel(12)).toBe('12 days ago');
  });

  it('priority, entry kind and age in Portuguese', () => {
    setLang('pt');
    expect(priorityLabel('urgent')).toBe('Urgente');
    expect(priorityLabel('need')).toBe('Precisa');
    expect(kindLabel('cartao')).toBe('Cartão');
    expect(ageLabel(1)).toBe('ontem');
    expect(ageLabel(12)).toBe('há 12 dias');
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { eventLinkLabel } from './eventDisplay';
import { setLang } from '../i18n/lang';

describe('eventLinkLabel', () => {
  afterEach(() => void setLang('en'));

  it('says "Buscar no Google" when the link is only a search', () => {
    void setLang('pt');
    expect(eventLinkLabel({ url: 'https://www.google.com/search?q=Show' })).toBe('Buscar no Google');
    expect(eventLinkLabel({ url: 'https://www.sympla.com.br/evento/show/123' })).toBe('Ver evento');
  });

  it('says it in English too', () => {
    void setLang('en');
    expect(eventLinkLabel({ url: 'https://www.google.com/search?q=Show' })).toBe('Search on Google');
    expect(eventLinkLabel({ url: 'https://www.sympla.com.br/evento/show/123' })).toBe('View event');
  });
});

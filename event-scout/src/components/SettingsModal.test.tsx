// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsModal } from './SettingsModal';
import { cleanup, flush, render } from '../test/render';
import { setLang } from '../i18n/lang';

// These tests assert the Portuguese UI text.
beforeAll(() => void setLang('pt'));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SettingsModal', () => {
  // Regression: a failed GET /api/settings left the modal on "Carregando..."
  // forever (and raised an unhandled rejection).
  it('shows an error instead of loading forever when settings fail to load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const { container } = await render(<SettingsModal onClose={() => {}} />);
    await flush();
    expect(container.textContent).not.toContain('Carregando...');
    expect(container.textContent).toContain('Não foi possível carregar as configurações');
  });

  it('shows where the active key comes from', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        geminiApiKeySet: true,
        geminiApiKeySource: 'env',
        geminiApiKeyPreview: '••••abcd',
        geminiProjectId: null,
        searchEngine: 'both',
        openaiConfigured: false,
        preferences: { likes: '', dislikes: '' },
      }),
    })));
    const { container } = await render(<SettingsModal onClose={() => {}} />);
    await flush();
    expect(container.textContent).toContain('••••abcd');
    expect(container.textContent).toContain('server/.env');
    expect(container.textContent).toContain('O ChatGPT ainda não está configurado');
    // Removing only clears the in-app key, which an .env key overrides anyway.
    expect(Array.from(container.querySelectorAll('button')).some((b) => b.textContent === 'Remover')).toBe(false);
  });
});

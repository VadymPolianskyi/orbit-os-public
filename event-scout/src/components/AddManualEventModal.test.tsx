// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import { AddManualEventModal } from './AddManualEventModal';
import { byText, cleanup, click, render, typeInto } from '../test/render';
import { setLang } from '../i18n/lang';

// These tests assert the Portuguese UI text.
beforeAll(() => void setLang('pt'));

afterEach(cleanup);

async function fillAndSubmit(container: HTMLElement) {
  const [title, url] = Array.from(container.querySelectorAll('input'));
  await typeInto(title, 'Feira de artesanato');
  await typeInto(url, 'instagram.com/p/123');
  await click(byText(container, 'button', 'Adicionar'));
}

describe('AddManualEventModal', () => {
  // Regression: a rejected add (e.g. the server's 400 for a URL without
  // http/https) was an unhandled rejection — the modal just sat there with no
  // feedback and the user's input looked accepted.
  it('shows the server error when adding fails and keeps the modal open', async () => {
    const onAdd = vi.fn(async () => { throw new Error('title e url (http/https) são obrigatórios'); });
    const onClose = vi.fn();
    const { container } = await render(<AddManualEventModal onAdd={onAdd} onClose={onClose} />);
    await fillAndSubmit(container);
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('title e url (http/https) são obrigatórios');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('passes the trimmed input to onAdd', async () => {
    const onAdd = vi.fn(async () => {});
    const { container } = await render(
      <AddManualEventModal defaultCity={{ id: 1, nome: 'Florianópolis', uf: 'SC' }} onAdd={onAdd} onClose={() => {}} />
    );
    await fillAndSubmit(container);
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Feira de artesanato', url: 'instagram.com/p/123', city: 'Florianópolis', uf: 'SC', kind: 'event', category: 'other', startDate: null })
    );
  });
});

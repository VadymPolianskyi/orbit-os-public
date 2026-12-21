// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; });

function render(node: React.ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(node));
}
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;

describe('ConfirmDialog', () => {
  it('is an accessible modal dialog that focuses Cancelar and confirms on Excluir', () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog title="Excluir?" message="Perde tudo" onConfirm={onConfirm} onCancel={() => {}} />);
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)!.textContent).toBe('Excluir?');
    expect(document.activeElement).toBe(button('Cancelar'));
    act(() => button('Excluir').click());
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('Escape cancels only the dialog, not the Modal it was opened from', () => {
    const onCancel = vi.fn();
    const onModalClose = vi.fn();
    render(
      <Modal title="Salário" onClose={onModalClose}>
        <ConfirmDialog title="Excluir?" message="x" onConfirm={() => {}} onCancel={onCancel} />
      </Modal>
    );
    act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onModalClose).not.toHaveBeenCalled();
  });
});

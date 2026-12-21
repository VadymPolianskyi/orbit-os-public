// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ConfirmDialog } from './ConfirmDialog';

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function render() {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(createElement(ConfirmDialog, {
      title: 'Delete photo?',
      message: "This can't be undone.",
      onConfirm,
      onCancel,
    }));
  });
  const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
  const button = (label: string) =>
    [...dialog.querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement;
  return { onConfirm, onCancel, dialog, button };
}

describe('ConfirmDialog', () => {
  it('is an accessible modal dialog labelled by its title and message', () => {
    const { dialog } = render();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)!.textContent).toBe('Delete photo?');
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)!.textContent).toBe("This can't be undone.");
  });

  it('focuses Cancel so Enter never confirms by accident', () => {
    const { button } = render();
    expect(document.activeElement).toBe(button('Cancel'));
  });

  it('Escape cancels', () => {
    const { onCancel, onConfirm } = render();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('buttons confirm and cancel', () => {
    const { onCancel, onConfirm, button } = render();
    act(() => button('Delete').click());
    expect(onConfirm).toHaveBeenCalledOnce();
    act(() => button('Cancel').click());
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('clicking the backdrop cancels, clicking inside does not', () => {
    const { onCancel, dialog } = render();
    act(() => dialog.click());
    expect(onCancel).not.toHaveBeenCalled();
    act(() => (dialog.parentElement as HTMLElement).click());
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

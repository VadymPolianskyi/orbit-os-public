// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { downloadBlob } from './downloadBlob';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('downloadBlob', () => {
  it('clicks an attached anchor and revokes the URL only later', () => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    let attachedOnClick = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      attachedOnClick = document.body.contains(this);
      expect(this.download).toBe('f.json');
      expect(this.href).toBe('blob:x');
    });

    downloadBlob(new Blob(['{}']), 'f.json');
    expect(click).toHaveBeenCalledOnce();
    expect(attachedOnClick).toBe(true);
    expect(document.body.querySelector('a')).toBeNull();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });
});

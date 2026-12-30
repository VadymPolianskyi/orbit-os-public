import { describe, expect, it } from 'vitest';
import { linkToOpen, opensSafely } from './attachmentOpen';

describe('linkToOpen', () => {
  it('opens web addresses, with or without the scheme', () => {
    expect(linkToOpen('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(linkToOpen(' example.com/a ')).toBe('https://example.com/a');
    expect(linkToOpen('example.com:8080/a')).toBe('https://example.com:8080/a');
  });

  it('never opens a script or a local file', () => {
    for (const url of ['javascript:alert(1)', 'JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x', 'file:///etc/passwd', 'blob:https://x/1', '', undefined]) {
      expect(linkToOpen(url), String(url)).toBeNull();
    }
  });
});

describe('opensSafely', () => {
  it('shows pictures and PDFs, and saves anything that can run scripts', () => {
    expect(['image/png', 'application/pdf', 'text/plain; charset=utf-8', 'video/mp4'].every(opensSafely)).toBe(true);
    expect(['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/xml', ''].some(opensSafely)).toBe(false);
  });
});

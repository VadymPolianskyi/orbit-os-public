import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* The page scrolls under the menu bar. A page's own sticky header with the same z-index comes
   later in the document, so it would be drawn over the bar and hide the menu button. */

const src = join(import.meta.dirname, '..', '..');
const zOf = (classes: string) => Number(/(?:^| )z-\[?(\d+)\]?/.exec(classes)?.[1] ?? 0);

function classLists(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const path = join(dir, f.name);
    if (f.isDirectory()) return f.name === 'layout' ? [] : classLists(path);
    return f.name.endsWith('.tsx') ? [...readFileSync(path, 'utf8').matchAll(/["'`]([^"'`\n]*\bsticky\b[^"'`\n]*)["'`]/g)].map((m) => m[1]) : [];
  });
}

describe('menu bar', () => {
  it('is drawn above every sticky header of the pages', () => {
    const bar = /<header className="([^"]*sticky[^"]*)"/.exec(readFileSync(join(import.meta.dirname, 'Sidebar.tsx'), 'utf8'))![1];
    const highest = Math.max(0, ...classLists(src).map(zOf));
    expect(zOf(bar)).toBeGreaterThan(highest);
  });
});

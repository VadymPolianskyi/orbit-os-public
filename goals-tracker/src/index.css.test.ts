import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');
const keyframes = (name: string) => css.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? '';

// Roadmap nodes and bubbles are centred on their point with an inline
// translate(-50%, -50%). An animation with `fill-mode: both` keeps its last
// keyframe's `transform` and REPLACES the inline one — a keyframe without the
// translate shifts the node by half its size, off the line that connects it.
describe('animations on centred nodes keep the centring translate', () => {
  it.each(['roadmap-node-in', 'bubble-split', 'bubble-pop'])('%s', (name) => {
    const body = keyframes(name);
    expect(body).not.toBe('');
    const transforms = body.match(/transform:[^;]+;/g) ?? [];
    expect(transforms.length).toBeGreaterThan(0);
    for (const t of transforms) expect(t).toContain('translate(');
  });
});

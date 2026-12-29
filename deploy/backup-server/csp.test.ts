// The Content-Security-Policy in deploy/Caddyfile names inline scripts by hash and outside APIs by
// host. Nothing fails while developing when one is missing (Vite sends no policy); on
// orbitos.live the browser would block it. So the source is compared with the policy here.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '../..');
const caddyfile = readFileSync(join(ROOT, 'deploy/Caddyfile'), 'utf8');
const APPS = { hub: 'hub', finance: 'finance-tracker', investments: 'investment-tracker', fitness: 'fitness-tracker', goals: 'goals-tracker', saude: 'saude', events: 'event-scout' };

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.|syncTestKit/.test(f))
    .map((f) => join(dir, f));
}

describe('Content-Security-Policy', () => {
  for (const [site, dir] of Object.entries(APPS)) {
    it(`${site}: every inline script in index.html is allowed by its hash`, () => {
      const html = readFileSync(join(ROOT, dir, 'index.html'), 'utf8');
      const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
      expect(scripts.length).toBeGreaterThan(0);
      for (const s of scripts) expect(caddyfile).toContain(`'sha256-${createHash('sha256').update(s).digest('base64')}'`);
      expect(html).not.toMatch(/\son\w+=/);
    });

    it(`${site}: every outside API it fetches is in connect-src`, () => {
      const connect = new RegExp(`import spa ${site} "([^"]*)"`).exec(caddyfile)?.[1].split(' ') ?? [];
      expect(connect).toContain("'self'");
      const missing = new Set<string>();
      for (const file of sourceFiles(join(ROOT, dir, 'src'))) {
        const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        if (!/\b(fetch|getJson|getText)\(/.test(code)) continue;
        for (const [, origin] of code.matchAll(/['"`](https:\/\/[a-z0-9.-]+)/g)) if (!connect.includes(origin)) missing.add(`${origin} (${file.slice(ROOT.length + 1)})`);
      }
      expect([...missing]).toEqual([]);
    });
  }
});

// The two languages stay complete, and no UI text bypasses t().
// SHARED FILE: identical in every app (src/i18n/i18n.test.ts).
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { DICT_PARTS } from './index';
import { ALLOW } from './allowlist';
import { findHardcodedText } from './hardcodedText';
import { interpolate, makeT, defineDict, setLang, getLang } from './lang';

const SRC = path.resolve(__dirname, '..');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'test' || entry.name === '__tests__' || full === path.join(SRC, 'i18n')) continue;
      sourceFiles(full, out);
    } else if (/\.(tsx?|ts)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') && !/[Tt]estKit/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('dictionaries', () => {
  const parts = Object.entries(DICT_PARTS) as [string, { en: Record<string, string>; pt: Record<string, string> }][];

  it('give every English key a Portuguese text and the other way round', () => {
    for (const [name, d] of parts) {
      expect(Object.keys(d.pt).sort(), name).toEqual(Object.keys(d.en).sort());
    }
  });

  it('have no empty text, and the same {placeholders} in both languages', () => {
    for (const [name, d] of parts) {
      for (const key of Object.keys(d.en)) {
        expect(d.en[key].trim(), `${name}: en ${key}`).not.toBe('');
        expect(d.pt[key]?.trim(), `${name}: pt ${key}`).not.toBe('');
        expect(placeholders(d.pt[key]), `${name}: ${key}`).toEqual(placeholders(d.en[key]));
      }
    }
  });

  it('never define the same key in two areas (one would silently win)', () => {
    const owner = new Map<string, string>();
    const dupes: string[] = [];
    for (const [name, d] of parts) {
      for (const key of Object.keys(d.en)) {
        if (owner.has(key)) dupes.push(`${key} in ${owner.get(key)} and ${name}`);
        owner.set(key, name);
      }
    }
    expect(dupes).toEqual([]);
  });
});

describe('t()', () => {
  const dict = defineDict(
    { hello: 'Hello {name}', item_one: '{count} item', item_other: '{count} items' },
    { hello: 'Olá {name}', item_one: '{count} item', item_other: '{count} itens' },
  );
  const t = makeT(dict);

  it('follows the current language, fills placeholders and picks plurals', async () => {
    const before = getLang();
    await setLang('pt');
    expect(t('hello', { name: 'Joyce' })).toBe('Olá Joyce');
    expect(t('item', { count: 2 })).toBe('2 itens');
    await setLang('en');
    expect(t('hello', { name: 'Vadym' })).toBe('Hello Vadym');
    expect(t('item', { count: 1 })).toBe('1 item');
    await setLang(before);
  });

  it('leaves an unknown placeholder visible', () => {
    expect(interpolate('{a} and {b}', { a: 1 })).toBe('1 and {b}');
  });
});

describe('source', () => {
  it('has no UI text outside the dictionaries', () => {
    const allow = new Set(ALLOW);
    const findings = sourceFiles(SRC).flatMap((file) =>
      findHardcodedText(fs.readFileSync(file, 'utf8'), path.relative(SRC, file), allow),
    );
    const report = findings.map((f) => `${f.file}:${f.line}  [${f.why}]  ${f.text}`);
    expect(report).toEqual([]);
  });
});

// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AddedByBadge } from './AddedByBadge';
import { AddedByFilter } from './AddedByFilter';
import { setMe } from '../../sync/people';
import { filterByAddedBy } from '../../utils/addedBy';
import { setLang } from '../../i18n/lang';

// Asserts the Portuguese UI text.
beforeAll(() => { void setLang('pt'); });

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PEOPLE = [
  { id: 'vadym', name: 'Vadym Polianskyi' },
  { id: 'joyce', name: 'Joyce Example' },
];

let root: Root;
let container: HTMLDivElement;
async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(node));
}
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  setMe(null);
});

describe('AddedByBadge', () => {
  it('shows the initials and full name of who added it', async () => {
    setMe({ id: 'vadym', name: 'Vadym Polianskyi', people: PEOPLE });
    await render(<AddedByBadge personId="joyce" />);
    const badge = container.querySelector('[data-testid="added-by"]')!;
    expect(badge.textContent).toBe('JE');
    expect(badge.getAttribute('title')).toBe('Adicionado por Joyce Example');
  });

  it('renders nothing for a generated entry with no author', async () => {
    await render(<AddedByBadge />);
    expect(container.innerHTML).toBe('');
  });

  it('updates once the names arrive from the server', async () => {
    await render(<AddedByBadge personId="joyce" />);
    expect(container.textContent).toBe('J');
    await act(async () => setMe({ id: 'joyce', name: 'Joyce Example', people: PEOPLE }));
    expect(container.textContent).toBe('JE');
  });
});

describe('AddedByFilter', () => {
  const entries = [
    { id: 'a', addedBy: 'vadym' },
    { id: 'b', addedBy: 'joyce' },
    { id: 'c', addedBy: 'vadym' },
    { id: 'd' },
  ];

  // On a 375px phone the chips sat on one line inside an overflow-hidden card and were cut off
  // (orbitos.live, Gastos avulsos). jsdom has no layout, so this pins the classes that let it wrap.
  it('wraps onto more lines instead of running off a narrow card', async () => {
    setMe({ id: 'vadym', name: 'Vadym Polianskyi', people: PEOPLE });
    await render(<AddedByFilter entries={entries} value={null} onChange={() => {}} />);
    const group = container.querySelector('[role="group"]')!;
    expect(group.className).toContain('flex-wrap');
    for (const b of group.querySelectorAll('button')) expect(b.className).toContain('whitespace-nowrap');
  });

  function Harness() {
    const [who, setWho] = useState<string | null>(null);
    const shown = filterByAddedBy(entries, who);
    return (
      <div>
        <AddedByFilter entries={entries} value={who} onChange={setWho} />
        <output>{shown.map((e) => e.id).join(',')}</output>
      </div>
    );
  }
  const click = async (label: string) => {
    const btn = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!;
    await act(async () => btn.click());
  };
  const shown = () => container.querySelector('output')!.textContent;

  it('filters the list to one person and back to everybody', async () => {
    setMe({ id: 'vadym', name: 'Vadym Polianskyi', people: PEOPLE });
    await render(<Harness />);
    expect(shown()).toBe('a,b,c,d');
    await click('Joyce');
    expect(shown()).toBe('b');
    await click('Vadym');
    expect(shown()).toBe('a,c');
    await click('Vadym'); // clicking the active one clears it
    expect(shown()).toBe('a,b,c,d');
    await click('Joyce');
    await click('Todos');
    expect(shown()).toBe('a,b,c,d');
  });

  it('is hidden while there is only one person to choose', async () => {
    await render(<AddedByFilter entries={[{ addedBy: 'vadym' }]} value={null} onChange={() => {}} />);
    expect(container.innerHTML).toBe('');
  });
});

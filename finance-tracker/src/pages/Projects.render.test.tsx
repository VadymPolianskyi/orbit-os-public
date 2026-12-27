// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Projects } from './Projects';
import { ProjectDetail } from './ProjectDetail';
import { ProjectStagePage } from './ProjectStagePage';
import { useProjectStore } from '../store/projectStore';
import { useFinancialStore } from '../store/financialStore';
import { FINANCE_SYNC_KEYS } from '../sync/appSync';
import { ALL_PERSISTED_STORES } from '../store/backup';
import { setLang } from '../i18n';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
let host: HTMLDivElement;
const store = () => useProjectStore.getState();
const project = () => store().projects[0];

function open(path: string) {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  act(() => root!.render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/projects" element={<Projects />} />
        <Route path="/projects/:projectId" element={<ProjectDetail />} />
        <Route path="/projects/:projectId/stage/:stageId" element={<ProjectStagePage />} />
      </Routes>
    </MemoryRouter>
  ));
}
const button = (name: string) => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') ?? x.textContent)?.trim() === name);
  if (!b) throw new Error(`no button "${name}"`);
  return b;
};
const click = (name: string) => act(() => button(name).click());
function type(label: string, value: string) {
  const el = [...document.querySelectorAll<HTMLInputElement>('input,textarea')].find((x) => x.getAttribute('aria-label') === label || x.closest('label')?.textContent?.startsWith(label))!;
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return el;
}
const submit = (el: HTMLElement) => act(() => el.closest('form')!.requestSubmit());

beforeEach(() => {
  setLang('en');
  localStorage.clear();
  store().importData([]);
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

function seed() {
  const id = store().addProject({ name: 'House', color: '#2563eb', createdAt: '2026-12-01' });
  const stageId = store().addStage(id, { name: 'Foundation', start: '2099-01', end: '2099-03' });
  return { id, stageId };
}

describe('Big plans', () => {
  it('its store is synced and backed up', () => {
    expect(FINANCE_SYNC_KEYS).toContain('finance-projects');
    expect(ALL_PERSISTED_STORES).toContain(useProjectStore);
    expect(FINANCE_SYNC_KEYS).toHaveLength(ALL_PERSISTED_STORES.length);
  });

  it('creates a house plan with its stages and opens it', () => {
    open('/projects');
    click('New plan');
    const name = type('Name', 'Our house');
    const template = [...document.querySelectorAll('select')].find((s) => s.closest('label')?.textContent?.startsWith('Start with'))!;
    act(() => { template.value = 'house'; template.dispatchEvent(new Event('change', { bubbles: true })); });
    submit(name);
    expect(project().stages).toHaveLength(10);
    expect(host.querySelector('h1')?.textContent).toBe('Our house');
    expect(host.textContent).toContain('Foundation');
  });

  it('adds a cost, logs a payment, and leaves the budget alone', () => {
    const { id, stageId } = seed();
    const before = useFinancialStore.getState().entries;
    open(`/projects/${id}/stage/${stageId}`);
    click('Add cost');
    type('Estimate', '1500,50');
    type('Or a new source', 'Savings');
    submit(type('What', 'Concrete'));
    const [cost] = project().stages[0].costs;
    expect(cost).toMatchObject({ name: 'Concrete', estimate: 150050, sourceId: project().sources[0].id });
    click('Log payment');
    submit(type('Amount paid', '500'));
    expect(project().stages[0].costs[0].payments).toMatchObject([{ amount: 50000, sourceId: cost.sourceId }]);
    expect(useFinancialStore.getState().entries).toBe(before);
  });

  it('ticks a checklist item and refuses an unsafe link', () => {
    const { id, stageId } = seed();
    store().editContent(id, stageId, () => ({ lists: [{ id: 'l', name: 'To do', kind: 'check', items: [{ id: 'i', text: 'Permit' }] }] }));
    open(`/projects/${id}/stage/${stageId}`);
    act(() => host.querySelector<HTMLElement>('[role=checkbox]')!.click());
    expect(project().stages[0].lists[0].items[0].done).toBe(true);
    submit(type('Web address', 'javascript:alert(1)'));
    expect(project().stages[0].links).toEqual([]);
    submit(type('Web address', 'example.com/tiles'));
    expect(project().stages[0].links[0]).toMatchObject({ url: 'https://example.com/tiles', title: 'example.com' });
  });

  it('uploads a file to the server and keeps only its row; a failure is shown', async () => {
    const { id, stageId } = seed();
    const answer = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ id: 'abc', mime: 'application/pdf', size: 4 }), { status: 201 })).mockRejectedValueOnce(new TypeError('offline'));
    vi.stubGlobal('fetch', answer);
    open(`/projects/${id}/stage/${stageId}`);
    const picker = host.querySelector<HTMLInputElement>('input[type=file]')!;
    const pick = async (name: string) => {
      Object.defineProperty(picker, 'files', { configurable: true, value: [new File(['%PDF'], name, { type: 'application/pdf' })] });
      await act(async () => { picker.dispatchEvent(new Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 0)); });
    };
    await pick('quote.pdf');
    expect(answer.mock.calls[0][0]).toBe('/__sync/files/finance');
    expect(project().stages[0].files).toMatchObject([{ id: 'abc', name: 'quote.pdf', mime: 'application/pdf' }]);
    await pick('second.pdf');
    expect(host.querySelector('[role=alert]')?.textContent).toContain('No connection');
    expect(project().stages[0].files).toHaveLength(1);
  });

  it('an unknown plan or stage goes back instead of a blank page', () => {
    const { id } = seed();
    open(`/projects/${id}/stage/nope`);
    expect(host.querySelector('h1')?.textContent).toBe('House');
  });

  it('offers the house drawing, links the parts and shows them by year', () => {
    const { id, stageId } = seed();
    open(`/projects/${id}`);
    expect(document.body.textContent).not.toContain('See the house going up');
    act(() => {
      store().addStage(id, { name: 'Structure and walls', start: '2099-04', end: '2099-08' });
      store().addStage(id, { name: 'Roof', start: '2100-01', end: '2100-02' });
    });
    click('Set up the drawing');
    click('Save');
    expect(project().house).toContainEqual({ id: 'foundation', stageId });
    const roof = () => document.querySelector('[data-part="roof"]')!.getAttribute('data-state');
    expect(roof()).toBe('ready'); // opens on the finished house
    click('2099');
    expect(roof()).toBe('none');
    expect(document.querySelector('[data-part="walls"]')!.getAttribute('data-state')).toBe('ready');
    click('Parts');
    click('Remove the drawing');
    expect(project().house).toBeUndefined();
  });
});

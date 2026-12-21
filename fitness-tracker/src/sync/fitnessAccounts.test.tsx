// @vitest-environment jsdom
// Fitness is per person: you open your own data, the switch shows the other person's
// view only, and the Apple Health queue + Saúde body profile belong to one person.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createSyncClient } from './syncClient';
import { FakeSyncServer, MemoryStorage, makeListStore } from './syncTestKit';
import { fitnessSync, isOwnDataOf, switchView, VIEW_KEY, viewedPerson, WORKOUT_SYNC_PERSON, BODY_PROFILE_PERSON } from './appSync';
import { ReadOnlyBanner } from './ReadOnlyBanner';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import type { SyncStatus } from './syncClient';
import { setLang } from '../i18n/lang';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PEOPLE = [
  { id: 'vadym', name: 'Vadym Polianskyi' },
  { id: 'joyce', name: 'Joyce Example' },
];
const status = (over: Partial<SyncStatus>): SyncStatus => ({
  state: 'synced',
  me: { id: 'vadym', name: 'Vadym Polianskyi', people: PEOPLE },
  scope: 'vadym',
  readOnly: false,
  lastSyncedAt: null,
  blocked: null,
  updatedBy: null,
  ...over,
});

describe('who gets what', () => {
  it('Apple Health workouts and the Saúde body profile belong to Vadym', () => {
    expect(WORKOUT_SYNC_PERSON).toBe('vadym');
    expect(BODY_PROFILE_PERSON).toBe('vadym');
  });

  it('isOwnDataOf: only that person, on their own editable data', () => {
    expect(isOwnDataOf(status({}), 'vadym')).toBe(true);
    // Joyce on her own data
    expect(isOwnDataOf(status({ me: { id: 'joyce', name: 'Joyce', people: PEOPLE }, scope: 'joyce' }), 'vadym')).toBe(false);
    // Joyce viewing Vadym's data: still not "his app" — must not import his workouts
    expect(isOwnDataOf(status({ me: { id: 'joyce', name: 'Joyce', people: PEOPLE }, scope: 'vadym', readOnly: true }), 'vadym')).toBe(false);
    // Vadym viewing Joyce
    expect(isOwnDataOf(status({ scope: 'joyce', readOnly: true }), 'vadym')).toBe(false);
    // Vadym offline on his last-known data
    expect(isOwnDataOf(status({ state: 'offline', me: null, scope: 'vadym' }), 'vadym')).toBe(true);
  });
});

describe('the view switch', () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    setLang('pt');
    storage = new MemoryStorage();
  });

  it('remembers the viewed person per tab, and clears it to go back to my own', async () => {
    const reload = vi.fn();
    const client = { flush: vi.fn(async () => {}), getStatus: () => status({}) };
    expect(await switchView('joyce', { client, storage, reload })).toBe(true);
    expect(storage.getItem(VIEW_KEY)).toBe('joyce');
    expect(viewedPerson(storage)).toBe('joyce');
    expect(client.flush).toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);

    const viewing = { flush: vi.fn(async () => {}), getStatus: () => status({ scope: 'joyce', readOnly: true }) };
    expect(await switchView(null, { client: viewing, storage, reload })).toBe(true);
    expect(storage.getItem(VIEW_KEY)).toBeNull();
    expect(viewing.flush).not.toHaveBeenCalled(); // nothing of mine to save while viewing
  });

  it('picking myself is the same as going back', async () => {
    storage.setItem(VIEW_KEY, 'joyce');
    await switchView('vadym', { client: { flush: async () => {}, getStatus: () => status({ scope: 'joyce', readOnly: true }) }, storage, reload: () => {} });
    expect(storage.getItem(VIEW_KEY)).toBeNull();
  });

  it('refuses to switch while my changes cannot be saved (they would be overwritten)', async () => {
    const reload = vi.fn();
    const client = { flush: vi.fn(async () => {}), getStatus: () => status({ state: 'offline' }) };
    expect(await switchView('joyce', { client, storage, reload })).toBe(false);
    expect(storage.getItem(VIEW_KEY)).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('end to end: Joyce views Vadym, comes back, and both documents are untouched', async () => {
    const server = new FakeSyncServer();
    const ver = (ids: string[]) => ({ 'fitness-food': { state: { items: ids.map((id) => ({ id })) }, version: 1 } }) as never;
    server.seed('fitness', 'vadym', ver(['v-breakfast']));
    server.seed('fitness', 'joyce', ver(['j-breakfast']), 'joyce');
    const local = new MemoryStorage();
    const session = new MemoryStorage();
    const open = () =>
      createSyncClient({ app: 'fitness', kind: 'person', keys: ['fitness-food'], storage: local, viewScope: viewedPerson(session), fetchImpl: server.fetchFor('joyce') });

    let client = open();
    await client.boot();
    let store = makeListStore(local, 'fitness-food');
    client.attach([store]);
    expect(store.getState().items.map((i) => i.id)).toEqual(['j-breakfast']);

    await switchView('vadym', { client, storage: session, reload: () => {} });
    client = open();
    expect(await client.boot()).toMatchObject({ scope: 'vadym', readOnly: true });
    store = makeListStore(local, 'fitness-food');
    client.attach([store]);
    expect(store.getState().items.map((i) => i.id)).toEqual(['v-breakfast']);

    await switchView(null, { client, storage: session, reload: () => {} });
    client = open();
    expect(await client.boot()).toMatchObject({ scope: 'joyce', readOnly: false });
    store = makeListStore(local, 'fitness-food');
    client.attach([store]);
    expect(store.getState().items.map((i) => i.id)).toEqual(['j-breakfast']);
    expect(server.requests.filter((r) => r.method === 'PUT')).toHaveLength(0);
  });
});

describe('read-only screens', () => {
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
    vi.restoreAllMocks();
  });
  const viewingVadym = () =>
    vi.spyOn(fitnessSync, 'getStatus').mockReturnValue(status({ me: { id: 'joyce', name: 'Joyce Example', people: PEOPLE }, scope: 'vadym', readOnly: true }));

  it('the banner says whose data it is and blocks every form', async () => {
    viewingVadym();
    const saved = vi.fn();
    await render(
      <div>
        <ReadOnlyBanner />
        <form onSubmit={(e) => { e.preventDefault(); saved(); }}>
          <button type="submit">Save</button>
        </form>
      </div>,
    );
    expect(container.textContent).toContain('Vendo os dados de Vadym — somente leitura');
    expect(container.textContent).toContain('Voltar para os meus');
    await act(async () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(saved).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Nada foi salvo');
  });

  it('on my own data there is no banner and forms work', async () => {
    vi.spyOn(fitnessSync, 'getStatus').mockReturnValue(status({}));
    const saved = vi.fn();
    await render(
      <div>
        <ReadOnlyBanner />
        <form onSubmit={(e) => { e.preventDefault(); saved(); }}>
          <button type="submit">Save</button>
        </form>
      </div>,
    );
    expect(container.querySelector('[data-testid="readonly-banner"]')).toBeNull();
    await act(async () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('delete confirmations are disabled while viewing', async () => {
    viewingVadym();
    const onConfirm = vi.fn();
    await render(<ConfirmDialog title="Delete?" message="x" onConfirm={onConfirm} onCancel={() => {}} />);
    const del = [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Delete')!;
    expect(del.disabled).toBe(true);
    await act(async () => del.click());
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

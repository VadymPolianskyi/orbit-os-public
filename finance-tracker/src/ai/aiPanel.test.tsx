// @vitest-environment jsdom
// SHARED FILE: identical in every app that has src/ai/.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiPanel } from './AiPanel';
import { AiError, fetchStatus } from './aiClient';

const STATUS = { configured: true, model: 'm', budgetUsd: 3, spentUsd: 0.01, callsToday: 1, dailyLimit: 40 };
const ANSWER = { result: { summary: 'All good.', points: [{ kind: 'tip', title: 'Do this', text: 'Because.' }] }, at: '2026-12-01T12:00:00Z', costUsd: 0.001 };

let root: Root;
let host: HTMLDivElement;
let fetchMock: ReturnType<typeof vi.fn>;
let run: { status: number; body: unknown };
let status: object;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  run = { status: 200, body: { answer: ANSWER, cached: false } };
  status = STATUS;
  fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/status')) return new Response(JSON.stringify(status));
    if (url.includes('/last/')) return new Response(JSON.stringify({ answer: null }));
    return new Response(JSON.stringify(run.body), { status: run.status });
  });
  vi.stubGlobal('fetch', fetchMock);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const paidCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/run'));
const facts = vi.fn(() => ({ a: 1 }));
async function mount() {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <AiPanel title="T" hint="H" sends="S" reviews={[{ task: 'finance.review', label: 'Review', facts }]} ask={{ task: 'finance.ask', facts, suggestions: ['Why?'] }} />
      </MemoryRouter>,
    );
  });
}
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!;
const click = (label: string) => act(async () => button(label).click());

describe('AiPanel', () => {
  it('spends nothing when the page opens', async () => {
    await mount();
    expect(paidCalls()).toHaveLength(0);
    expect(facts).not.toHaveBeenCalled();
  });

  it('shows the answer after a click', async () => {
    await mount();
    await click('Review');
    expect(host.textContent).toContain('All good.');
    expect(host.textContent).toContain('Do this');
  });

  it('sends the earlier turns with a follow-up question', async () => {
    await mount();
    await click('Why?');
    const input = host.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'And then?');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => host.querySelector('form')!.requestSubmit());
    const body = JSON.parse(paidCalls()[1][1].body);
    expect(body.question).toBe('And then?');
    expect(body.history[0]).toEqual({ role: 'user', text: 'Why?' });
    expect(body.history[1].text).toContain('All good.');
  });

  it('says why it failed and lets the person try again', async () => {
    await mount();
    run = { status: 402, body: { error: 'BUDGET' } };
    await click('Review');
    expect(host.querySelector('[role=alert]')?.textContent).toBeTruthy();
    expect(button('Review').disabled).toBe(false);
  });

  it('is switched off while the server has no key', async () => {
    status = { ...STATUS, configured: false };
    await mount();
    expect(button('Review').disabled).toBe(true);
  });
});

describe('aiClient', () => {
  it('calls a page that is not ours (login, proxy error) offline', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 502 }));
    await expect(fetchStatus()).rejects.toEqual(new AiError('OFFLINE'));
  });
});

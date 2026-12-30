import { describe, expect, it, vi } from 'vitest';
import { createServerFiles } from './serverFiles';

const answer = (status: number, body: unknown, type = 'application/json') =>
  vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': type } }));
const files = (fetchImpl: ReturnType<typeof answer>, devUser?: string) =>
  createServerFiles('goals', { fetchImpl: fetchImpl as unknown as typeof fetch, devUser });
const blob = new Blob(['hello'], { type: 'text/plain' });

describe('serverFiles', () => {
  it('uploads the bytes and returns what the server stored', async () => {
    const f = answer(201, { id: 'x1', mime: 'application/octet-stream', size: 5 });
    expect(await files(f).upload(blob)).toEqual({ id: 'x1', mime: 'application/octet-stream', size: 5 });
    expect(f.mock.calls[0]).toMatchObject(['/__sync/files/goals', { method: 'POST', body: blob }]);
  });

  it('is not saved unless the server has every byte', async () => {
    await expect(files(answer(201, { id: 'x1', mime: 'a/b', size: 4 })).upload(blob)).rejects.toMatchObject({ problem: 'failed' });
    await expect(files(answer(200, '<html></html>', 'text/html')).upload(blob)).rejects.toMatchObject({ problem: 'failed' });
  });

  it('tells apart a wrong type, too big, and no connection', async () => {
    await expect(files(answer(415, {})).upload(blob)).rejects.toMatchObject({ problem: 'type' });
    await expect(files(answer(413, {})).upload(blob)).rejects.toMatchObject({ problem: 'size' });
    const down = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(files(down as never).upload(blob)).rejects.toMatchObject({ problem: 'offline' });
  });

  it('a missing file is not the same as a server that could not be asked', async () => {
    expect(await files(answer(404, {})).read('x')).toBeUndefined();
    await expect(files(answer(500, {})).read('x')).rejects.toMatchObject({ problem: 'failed' });
    await expect(files(answer(200, '<html></html>', 'text/html')).read('x')).rejects.toMatchObject({ problem: 'failed' });
  });

  it('acts as the other person only when a dev tab asks', () => {
    expect(files(answer(200, {})).url('a/b')).toBe('/__sync/files/goals/a%2Fb');
    expect(files(answer(200, {}), 'joyce').url('x')).toBe('/__sync/files/goals/x?as=joyce');
  });
});

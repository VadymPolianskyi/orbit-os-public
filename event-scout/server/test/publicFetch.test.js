import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { fetchPublic, isPublicAddress } = require('../images/publicFetch.js');
const { fetchPagePreview } = require('../images/ogImage.js');

let server;
let port;
let hits = 0;
beforeAll(async () => {
  server = http.createServer((req, res) => {
    hits++;
    if (req.url === '/secret') return res.end('<title>secret</title>');
    if (req.url === '/to-private') return res.writeHead(302, { location: `http://127.0.0.1:${port}/secret` }).end();
    if (req.url === '/loop') return res.writeHead(302, { location: '/loop' }).end();
    if (req.url === '/gzip') return res.writeHead(200, { 'content-encoding': 'gzip' }).end(zlib.gzipSync('<title>Olá</title>'));
    if (req.url === '/endless') {
      const chunk = Buffer.alloc(64 * 1024, 'a');
      const more = () => { while (!res.destroyed && res.write(chunk)); };
      res.on('drain', more);
      return more();
    }
    res.writeHead(404).end('gone');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
afterAll(() => { server.closeAllConnections(); server.close(); });

// Lets one made-up public name reach the test server; everything else about the fetch is real.
const lookup = (host, options, cb) => (options.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4));
const page = (p, opts) => fetchPublic(`http://site.example:${port}${p}`, { lookup, ...opts });

describe('fetchPublic', () => {
  it('knows private addresses from public ones', () => {
    for (const ip of ['127.0.0.1', '10.0.0.1', '172.30.0.10', '192.168.1.1', '169.254.169.254', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', 'x']) expect(isPublicAddress(ip), ip).toBe(false);
    for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) expect(isPublicAddress(ip), ip).toBe(true);
  });

  it('never connects to a private address: literal, by name, or in another notation', async () => {
    const before = hits;
    for (const host of ['127.0.0.1', 'localhost', '2130706433', '0x7f.1', '[::1]', '[::ffff:127.0.0.1]']) {
      await expect(fetchPublic(`http://${host}:${port}/secret`), host).rejects.toThrow();
    }
    expect(await fetchPagePreview(`http://localhost:${port}/secret`)).toBeUndefined();
    expect(hits).toBe(before);
  });

  it('checks every redirect again, and stops a loop', async () => {
    await expect(page('/to-private')).rejects.toThrow('not a public address');
    await expect(page('/loop')).rejects.toThrow('too many redirects');
  });

  it('refuses other schemes and credentials', async () => {
    for (const url of ['file:///etc/passwd', 'ftp://site.example/', 'http://a:b@site.example/']) await expect(fetchPublic(url), url).rejects.toThrow();
  });

  it('reads a page, compressed or not, and reports its status and address', async () => {
    const res = await page('/gzip');
    expect([res.ok, res.status, res.url, await res.text()]).toEqual([true, 200, `http://site.example:${port}/gzip`, '<title>Olá</title>']);
    expect(await page('/nope')).toMatchObject({ ok: false, status: 404 });
  });

  it('cuts a page that never ends', async () => {
    const res = await page('/endless', { maxBytes: 100_000 });
    expect((await res.text()).length).toBe(100_000);
  });
});

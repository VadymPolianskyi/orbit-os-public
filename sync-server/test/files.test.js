import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { createApp } = require('../server.js');
const { parsePeople } = require('../people.js');
const { createFileStore, TRASH_DAYS } = require('../fileStore.js');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
let dataDir;
let app;
const as = (req, login) => req.set('Remote-User', login);
const upload = (body, type = 'image/png', to = 'finance') =>
  as(request(app).post(`/__sync/files/${to}`), 'vadym').set('Content-Type', type).send(body);

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-files-'));
  app = createApp({ dataDir, people: parsePeople('vadym|Vadym P|vadym;joyce|Joyce P|joyce') });
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));

describe('files', () => {
  it('stores a picture and serves the same bytes to the other person', async () => {
    const up = await upload(PNG);
    expect(up.status).toBe(201);
    expect(up.body).toMatchObject({ mime: 'image/png', size: PNG.length });
    const got = await as(request(app).get(`/__sync/files/finance/${up.body.id}`), 'joyce').buffer(true);
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toBe('image/png');
    expect(got.headers['x-content-type-options']).toBe('nosniff');
    expect(got.headers['cache-control']).toContain('immutable');
    expect(Buffer.compare(got.body, PNG)).toBe(0);
  });

  it('goes by the bytes, not the claimed type: HTML and SVG are refused', async () => {
    expect((await upload('<html><script>alert(1)</script></html>', 'image/png')).status).toBe(415);
    expect((await upload('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'image/svg+xml')).status).toBe(415);
    expect((await upload('{"a":1,"padding":"xxxxxxxxxxxx"}', 'application/json')).status).toBe(415);
  });

  it('refuses strangers, apps without files, unsafe ids and oversized bodies', async () => {
    expect((await request(app).post('/__sync/files/finance').set('Content-Type', 'image/png').send(PNG)).status).toBe(403);
    expect((await upload(PNG, 'image/png', 'investment')).status).toBe(404);
    expect((await upload(PNG, 'image/png', 'constructor')).status).toBe(404);
    expect((await as(request(app).get('/__sync/files/finance/..%2F..%2Fdocs'), 'vadym')).status).toBe(404);
    expect((await upload(Buffer.concat([PNG, Buffer.alloc(15 * 1024 * 1024)]))).status).toBe(413);
  });

  it('a deleted file is still served from the trash', async () => {
    const { id } = (await upload(PNG)).body;
    expect((await as(request(app).delete(`/__sync/files/finance/${id}`), 'joyce')).body).toEqual({ deleted: true });
    expect((await as(request(app).get(`/__sync/files/finance/${id}`), 'vadym')).status).toBe(200);
  });

  it('purges old trash only when the document no longer mentions the file', () => {
    let time = Date.now();
    const files = createFileStore(dataDir, { now: () => time });
    const [kept, gone, recent] = [files.add('finance', PNG), files.add('finance', PNG), files.add('finance', PNG)];
    files.trash('finance', kept.id);
    files.trash('finance', gone.id);
    time += (TRASH_DAYS + 1) * 86_400_000;
    files.trash('finance', recent.id);
    files.purge('finance', (id) => id === kept.id);
    expect(files.find('finance', kept.id).file).not.toContain('.trash');
    expect(files.find('finance', gone.id)).toBeNull();
    expect(files.find('finance', recent.id)).not.toBeNull();
  });
});

describe('one person\'s files', () => {
  const get = (where, login) => as(request(app).get(`/__sync/files/${where}`), login).buffer(true);

  it.each(['fitness', 'goals'])('%s: only their owner can open or delete them', async (name) => {
    const { id } = (await upload(PNG, 'image/png', name)).body;
    const mine = await get(`${name}/${id}`, 'vadym');
    expect(mine.status).toBe(200);
    expect(Buffer.compare(mine.body, PNG)).toBe(0);
    expect(mine.headers['cache-control']).toBe('private, no-cache');

    expect((await get(`${name}/${id}`, 'joyce')).status).toBe(404);
    expect((await get(`${name}/${id}?as=vadym`, 'joyce')).status).toBe(404);
    expect((await get(`${name}/vadym%2F${id}`, 'joyce')).status).toBe(404);
    expect((await as(request(app).delete(`/__sync/files/${name}/${id}`), 'joyce')).body).toEqual({ deleted: false });
    expect((await get(`${name}/${id}`, 'vadym')).status).toBe(200);
  });

  it('are kept in a folder of their own', async () => {
    const { id } = (await upload(PNG, 'image/png', 'fitness')).body;
    expect(fs.existsSync(path.join(dataDir, 'files', 'fitness', 'vadym', `${id}.png`))).toBe(true);
  });

  it('come back from the trash when that person\'s document still names them', async () => {
    const { id } = (await upload(PNG, 'image/png', 'goals')).body;
    await as(request(app).put('/__sync/docs/goals/vadym'), 'vadym').send({ baseRev: 0, data: { g: { fileId: id } } });
    await as(request(app).delete(`/__sync/files/goals/${id}`), 'vadym');
    const trashed = path.join(dataDir, 'files', 'goals', 'vadym', '.trash', `${id}.png`);
    const old = new Date(Date.now() - (TRASH_DAYS + 1) * 86_400_000);
    fs.utimesSync(trashed, old, old);
    await upload(PNG, 'image/png', 'goals');
    expect(fs.existsSync(trashed)).toBe(false);
    expect((await get(`goals/${id}`, 'vadym')).status).toBe(200);
  });

  it('Goals takes any file, and one that is no picture or PDF is only ever downloaded', async () => {
    const html = '<html><script>alert(1)</script></html>';
    const up = await upload(html, 'text/html', 'goals');
    expect(up.body).toMatchObject({ mime: 'application/octet-stream', size: html.length });
    const got = await get(`goals/${up.body.id}`, 'vadym');
    expect(got.headers['content-type']).toBe('application/octet-stream');
    expect(got.headers['content-disposition']).toBe('attachment');
    expect(got.headers['x-content-type-options']).toBe('nosniff');
    expect((await upload(html, 'text/html', 'fitness')).status).toBe(415);
    expect((await upload('', 'text/plain', 'goals')).status).toBe(415);
  });

  it('?as= names a person only in local development', async () => {
    app = createApp({ dataDir, people: parsePeople('vadym|Vadym P|vadym;joyce|Joyce P|joyce'), devUser: 'vadym' });
    const { id } = (await request(app).post('/__sync/files/fitness').set('X-Orbit-Dev-User', 'joyce').set('Content-Type', 'image/png').send(PNG)).body;
    expect((await request(app).get(`/__sync/files/fitness/${id}`)).status).toBe(404);
    expect((await request(app).get(`/__sync/files/fitness/${id}?as=joyce`)).status).toBe(200);
  });
});

describe('a tab from before a store existed', () => {
  const put = (baseRev, data) => as(request(app).put('/__sync/docs/finance/shared'), 'vadym').send({ baseRev, data });
  const read = async () => (await as(request(app).get('/__sync/docs/finance/shared'), 'vadym')).body;

  it('cannot delete the store it does not know by saving without its key', async () => {
    await put(0, { 'finance-entries': { n: 1 }, 'finance-projects': { state: { projects: [{ id: 'house' }] } } });
    const res = await put(1, { 'finance-entries': { n: 2 } });
    expect(res.body.rev).toBe(2);
    expect((await read()).data).toEqual({ 'finance-entries': { n: 2 }, 'finance-projects': { state: { projects: [{ id: 'house' }] } } });
  });

  it('a save that changes nothing makes no revision', async () => {
    await put(0, { a: { n: 1 }, b: { n: 1 } });
    expect((await put(1, { a: { n: 1 } })).body.rev).toBe(1);
    expect((await read()).rev).toBe(1);
  });
});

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
    expect((await upload(PNG, 'image/png', 'goals')).status).toBe(404);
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

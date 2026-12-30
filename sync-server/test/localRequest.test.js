import { describe, it, expect } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { createApp } = require('../server.js');
const { parsePeople } = require('../people.js');
const { isLocalHost } = require('../localRequest.js');

describe('development sign-in (DEV_USER)', () => {
  const app = createApp({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-sync-')), people: parsePeople('vadym|Vadym Example|vadym'), devUser: 'vadym' });
  const me = (headers) => request(app).get('/__sync/me').set(headers);

  it('serves the apps on this machine', async () => {
    for (const headers of [{}, { Host: 'localhost:5174' }, { Host: '192.168.0.10:5174' }, { Host: 'localhost:5174', Origin: 'http://localhost:5174' }]) {
      expect((await me(headers)).status).toBe(200);
    }
  });

  it('refuses a website that re-points its own name at 127.0.0.1, or posts from elsewhere', async () => {
    for (const headers of [{ Host: 'rebind.evil.example:8749' }, { Origin: 'https://evil.example' }, { Origin: 'null' }, { Host: 'localhost.evil.example' }]) {
      expect((await me(headers)).status, JSON.stringify(headers)).toBe(403);
    }
  });

  it('reads host names, ports and IPv6', () => {
    expect(['localhost', 'app.localhost:1', '[::1]:5174', '10.0.0.2'].every(isLocalHost)).toBe(true);
    expect(['evil.example', '', 'localhost@evil.example', '127.0.0.1.evil.example'].some(isLocalHost)).toBe(false);
  });

  it('is the same file in every server', () => {
    const root = path.join(import.meta.dirname, '../..');
    const own = fs.readFileSync(path.join(root, 'sync-server/localRequest.js'), 'utf8');
    for (const dir of ['ai-server', 'mcp-server', 'drive-backup', 'saude/server', 'event-scout/server', 'fitness-tracker/server']) {
      expect(fs.readFileSync(path.join(root, dir, 'localRequest.js'), 'utf8'), dir).toBe(own);
    }
  });
});

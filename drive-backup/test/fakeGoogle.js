// A stand-in Google for the tests and `npm run dev:fake`: sign-in, tokens and the Drive calls
// google.js makes, with each "Drive folder" a real folder on disk that rclone writes into.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SCOPE, FOLDER } = require('../google');

function startFakeGoogle({ dir, email = 'owner@example.com' }) {
  const id = () => crypto.randomBytes(8).toString('hex');
  // `mine` = created by Orbit or picked for it; the rest is invisible to it, as with drive.file.
  const folders = new Map([['holiday-photos', { name: 'Holiday photos', mine: false }], ['family-docs', { name: 'Family documents', mine: false }]]);
  const state = { folders, scope: SCOPE, revoked: new Set(), refreshCalls: 0, lastAuth: null, full: false };
  const codes = new Set();
  const refresh = new Set();
  const dirOf = (f) => {
    fs.mkdirSync(path.join(dir, f), { recursive: true });
    return path.join(dir, f);
  };
  const show = ([fid, f]) => ({ id: fid, name: f.name, mimeType: f.type || FOLDER, trashed: Boolean(f.trashed), webViewLink: `https://drive.google.com/drive/folders/${fid}` });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let body = '';
    for await (const c of req) body += c;
    const json = (status, v) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(v));

    if (url.pathname === '/o/oauth2/v2/auth') {
      const q = url.searchParams;
      state.lastAuth = Object.fromEntries(q);
      const back = (extra) => `${q.get('redirect_uri')}?${new URLSearchParams({ state: q.get('state'), ...extra })}`;
      const code = id();
      codes.add(code);
      const picks = [...folders].map(([fid, f]) => `<p><a href="${back({ code, scope: SCOPE, picked_file_ids: fid })}">Pick “${f.name}”</a></p>`).join('');
      const allow = q.get('trigger_onepick') ? picks : `<p><a href="${back({ code, scope: SCOPE })}">Allow</a></p>`;
      return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<h1>Pretend Google</h1><p>${email}</p>${allow}<p><a href="${back({ error: 'access_denied' })}">Deny</a></p>`);
    }
    if (url.pathname === '/token') {
      const p = new URLSearchParams(body);
      if (p.get('grant_type') === 'authorization_code') {
        if (!codes.delete(p.get('code'))) return json(400, { error: 'invalid_grant' });
        const token = id();
        refresh.add(token);
        return json(200, { access_token: `at-${token}`, refresh_token: token, expires_in: 3600, scope: state.scope });
      }
      state.refreshCalls++;
      const token = p.get('refresh_token');
      if (!refresh.has(token)) return json(400, { error: 'invalid_grant' });
      return json(200, { access_token: `at-${token}`, expires_in: 3600, scope: state.scope });
    }
    if (url.pathname === '/revoke') {
      const token = new URLSearchParams(body).get('token');
      refresh.delete(token);
      state.revoked.add(token);
      return json(200, {});
    }

    if (!refresh.has((req.headers.authorization || '').replace('Bearer at-', ''))) return json(401, { error: { message: 'Invalid Credentials' } });
    if (url.pathname === '/drive/v3/about') return json(200, { user: { emailAddress: email, displayName: 'Vadym Example' }, storageQuota: { limit: '16106127360', usage: '5368709120' } });
    if (url.pathname === '/drive/v3/files' && req.method === 'GET') return json(200, { files: [...folders].filter(([, f]) => f.mine && !f.trashed).map(show) });
    if (url.pathname === '/drive/v3/files' && req.method === 'POST') {
      const meta = JSON.parse(body);
      if (meta.mimeType === FOLDER) {
        const fid = `folder-${id()}`;
        folders.set(fid, { name: meta.name, mine: true });
        return json(200, show([fid, folders.get(fid)]));
      }
      const parent = folders.get(meta.parents?.[0]);
      if (!parent?.mine || parent.readOnly) return json(404, { error: { message: 'File not found' } });
      return json(200, { id: `file-${id()}` });
    }
    const fid = decodeURIComponent(url.pathname.replace('/drive/v3/files/', ''));
    if (req.method === 'DELETE') return res.writeHead(204).end();
    const f = folders.get(fid);
    // Picking is what opens it. The real one marks it at the pick; asking by id is close enough.
    if (!f) return json(404, { error: { message: 'File not found' } });
    f.mine = true;
    return json(200, show([fid, f]));
  });

  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const base = `http://127.0.0.1:${server.address().port}`;
      resolve({
        ...state,
        state,
        base,
        dirOf,
        forget: () => refresh.clear(), // what Google does after 7 days in "Testing"
        close: () => server.close(),
        options: {
          clientId: 'test-client',
          clientSecret: 'test-secret',
          googleBases: { authBase: base, tokenBase: base, apiBase: base },
          remoteEnv: (folder) => ({ RCLONE_CONFIG_GDRIVE_TYPE: 'alias', RCLONE_CONFIG_GDRIVE_REMOTE: dirOf(folder.id) }),
        },
      });
    })
  );
}

module.exports = { startFakeGoogle };

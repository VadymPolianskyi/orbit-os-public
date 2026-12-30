// Google sign-in for Drive and the few Drive calls we make ourselves (rclone does the uploads).
// Only the drive.file permission: Orbit sees the files it created and the folder the person
// picks in Google's own window, nothing else in their Drive.
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'application/vnd.google-apps.folder';
const FOLDER_FIELDS = 'id,name,mimeType,trashed,webViewLink';

class DriveError extends Error {
  constructor(code, detail = '') {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

function createGoogle({ clientId, clientSecret, redirectUri, authBase = 'https://accounts.google.com', tokenBase = 'https://oauth2.googleapis.com', apiBase = 'https://www.googleapis.com', fetchImpl = fetch, now = Date.now }) {
  let access = null; // { token, until, refresh }

  async function call(url, init = {}) {
    let res;
    try {
      res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(30000) });
    } catch (err) {
      throw new DriveError('OFFLINE', err.message);
    }
    const text = await res.text();
    let body = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      // an HTML error page
    }
    return { ok: res.ok, status: res.status, body };
  }

  const tokenCall = (params) => call(`${tokenBase}/token`, { method: 'POST', body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }) });

  function authUrl({ state, pick }) {
    const q = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: SCOPE,
      access_type: 'offline', // a refresh token, so backups run on their own
      prompt: 'consent',
      state,
    });
    // Google's file window inside the sign-in: what the person picks is opened to Orbit.
    if (pick) for (const k of ['trigger_onepick', 'allow_folder_selection']) q.set(k, 'true');
    if (pick) q.set('mimetypes', FOLDER);
    return `${authBase}/o/oauth2/v2/auth?${q}`;
  }

  async function exchange(code) {
    const r = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
    if (!r.ok) throw new DriveError('SIGN_IN_FAILED', r.body.error || String(r.status));
    // Google lets people untick permissions.
    if (!String(r.body.scope || '').split(' ').includes(SCOPE)) throw new DriveError('NO_PERMISSION');
    if (!r.body.refresh_token) throw new DriveError('SIGN_IN_FAILED', 'no refresh token');
    access = { token: r.body.access_token, until: now() + (r.body.expires_in - 300) * 1000, refresh: r.body.refresh_token };
    return { refreshToken: r.body.refresh_token };
  }

  async function accessToken(tokens) {
    if (!tokens) throw new DriveError('NOT_CONNECTED');
    if (access && access.refresh === tokens.refreshToken && access.until > now()) return access;
    const r = await tokenCall({ grant_type: 'refresh_token', refresh_token: tokens.refreshToken });
    if (r.body.error === 'invalid_grant') throw new DriveError('RECONNECT');
    if (!r.ok) throw new DriveError('GOOGLE', r.body.error || String(r.status));
    access = { token: r.body.access_token, until: now() + (r.body.expires_in - 300) * 1000, refresh: tokens.refreshToken };
    return access;
  }

  async function api(tokens, pathAndQuery, init = {}) {
    const { token } = await accessToken(tokens);
    const r = await call(`${apiBase}${pathAndQuery}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (r.ok) return r.body;
    if (r.status === 401) {
      access = null;
      throw new DriveError('RECONNECT');
    }
    if (r.status === 404) throw new DriveError('NOT_FOUND');
    const reason = r.body.error?.errors?.[0]?.reason || r.body.error?.message || String(r.status);
    if (reason === 'storageQuotaExceeded') throw new DriveError('DRIVE_FULL');
    if (r.status === 403) throw new DriveError('FORBIDDEN', reason);
    throw new DriveError('GOOGLE', reason);
  }

  const id = encodeURIComponent;
  const json = (v) => ({ method: 'POST', body: JSON.stringify(v) });
  const tidy = (f) => ({ id: f.id, name: f.name, link: /^https:\/\//.test(f.webViewLink || '') ? f.webViewLink : null });

  async function folder(tokens, folderId) {
    let f;
    try {
      f = await api(tokens, `/drive/v3/files/${id(folderId)}?fields=${FOLDER_FIELDS}&supportsAllDrives=true`);
    } catch (err) {
      throw err.code === 'NOT_FOUND' ? new DriveError('FOLDER_GONE') : err;
    }
    if (f.mimeType !== FOLDER) throw new DriveError('NOT_A_FOLDER');
    // Drive happily writes into a folder that is in the bin, and empties it 30 days later.
    if (f.trashed) throw new DriveError('FOLDER_GONE');
    return tidy(f);
  }

  return {
    authUrl,
    exchange,
    accessToken,
    folder,
    async about(tokens) {
      const a = await api(tokens, '/drive/v3/about?fields=user(emailAddress,displayName),storageQuota(limit,usage)');
      const n = (v) => (v === undefined ? null : Number(v));
      return { email: a.user?.emailAddress || '', name: a.user?.displayName || '', limit: n(a.storageQuota?.limit), usage: n(a.storageQuota?.usage) };
    },
    async folders(tokens) {
      const q = `mimeType='${FOLDER}' and trashed=false`;
      const r = await api(tokens, `/drive/v3/files?q=${id(q)}&fields=files(${FOLDER_FIELDS})&pageSize=100&orderBy=name`);
      return (r.files || []).map(tidy);
    },
    async createFolder(tokens, name) {
      return tidy(await api(tokens, `/drive/v3/files?fields=${FOLDER_FIELDS}`, json({ name, mimeType: FOLDER })));
    },
    /** Can we really write there? Creates an empty file in the folder and deletes it. */
    async probe(tokens, folderId) {
      try {
        const f = await api(tokens, '/drive/v3/files?fields=id&supportsAllDrives=true', json({ name: 'orbit-check', parents: [folderId] }));
        await api(tokens, `/drive/v3/files/${id(f.id)}?supportsAllDrives=true`, { method: 'DELETE' });
      } catch (err) {
        throw err.code === 'NOT_FOUND' || err.code === 'FORBIDDEN' ? new DriveError('CANNOT_WRITE') : err;
      }
    },
    /** Best effort: the connection is forgotten here either way. */
    async revoke(tokens) {
      access = null;
      await call(`${tokenBase}/revoke`, { method: 'POST', body: new URLSearchParams({ token: tokens.refreshToken }) }).catch(() => {});
    },
  };
}

module.exports = { createGoogle, DriveError, SCOPE, FOLDER };

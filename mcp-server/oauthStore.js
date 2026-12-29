// Everything the OAuth server has to remember, in one JSON file (DATA_DIR/oauth.json),
// written atomically (temp file + rename) like sync-server's documents.
//
// Registered clients (ChatGPT registers itself, RFC 7591), pending consents, one-time
// authorization codes and tokens. Codes and tokens are kept only as SHA-256 hashes, so the
// file alone can't be used to call the MCP endpoint.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const hash = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

const MAX_CLIENTS = 200;
const CLIENT_GRACE_MS = 24 * 60 * 60 * 1000;

function createOAuthStore(dataDir, { now = () => Date.now(), maxClients = MAX_CLIENTS } = {}) {
  const file = path.join(dataDir, 'oauth.json');
  let state = { clients: {}, pending: {}, codes: {}, access: {}, refresh: {} };
  try {
    state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    // first run
  }

  function save() {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  // Drops everything expired, so the file doesn't grow forever.
  function prune() {
    const t = now();
    for (const kind of ['pending', 'codes', 'access', 'refresh']) {
      for (const [k, v] of Object.entries(state[kind])) if (v.expiresAt <= t) delete state[kind][k];
    }
  }

  // Anyone may register a client, so the list is capped. Over the cap, the oldest ones that
  // hold no live token or sign-in make room; one registered in the last day is never dropped.
  function makeRoomForClient() {
    const all = Object.values(state.clients);
    if (all.length < maxClients) return true;
    prune();
    const used = new Set(['pending', 'codes', 'access', 'refresh'].flatMap((kind) => Object.values(state[kind]).map((v) => v.clientId)));
    const idle = all
      .filter((c) => !used.has(c.client_id) && (c.client_id_issued_at || 0) * 1000 <= now() - CLIENT_GRACE_MS)
      .sort((a, b) => (a.client_id_issued_at || 0) - (b.client_id_issued_at || 0));
    for (const c of idle.slice(0, all.length - maxClients + 1)) delete state.clients[c.client_id];
    return Object.keys(state.clients).length < maxClients;
  }

  function put(kind, key, value, ttlMs) {
    prune();
    state[kind][key] = { ...value, expiresAt: now() + ttlMs };
    save();
  }

  function get(kind, key) {
    const v = Object.hasOwn(state[kind], key) ? state[kind][key] : null; // never "constructor" & co.
    if (!v || v.expiresAt <= now()) return null;
    return v;
  }

  function take(kind, key) {
    const v = get(kind, key);
    if (Object.hasOwn(state[kind], key)) {
      delete state[kind][key];
      save();
    }
    return v;
  }

  return {
    getClient: (id) => (Object.hasOwn(state.clients, id) ? state.clients[id] : undefined),
    /** Returns null when the list is full. */
    saveClient(client) {
      if (!makeRoomForClient()) return null;
      state.clients[client.client_id] = client;
      save();
      return client;
    },
    putPending: (id, value, ttl) => put('pending', id, value, ttl),
    getPending: (id) => get('pending', id),
    takePending: (id) => take('pending', id),
    putCode: (code, value, ttl) => put('codes', hash(code), value, ttl),
    getCode: (code) => get('codes', hash(code)),
    takeCode: (code) => take('codes', hash(code)),
    putAccess: (token, value, ttl) => put('access', hash(token), value, ttl),
    getAccess: (token) => get('access', hash(token)),
    putRefresh: (token, value, ttl) => put('refresh', hash(token), value, ttl),
    takeRefresh: (token) => take('refresh', hash(token)),
    getRefresh: (token) => get('refresh', hash(token)),
    /** Revokes every token of one grant (an access token and its refresh token share it). */
    revokeGrant(grantId) {
      let changed = false;
      for (const kind of ['access', 'refresh']) {
        for (const [k, v] of Object.entries(state[kind])) {
          if (v.grantId === grantId) {
            delete state[kind][k];
            changed = true;
          }
        }
      }
      if (changed) save();
    },
  };
}

module.exports = { createOAuthStore, randomToken, hash };

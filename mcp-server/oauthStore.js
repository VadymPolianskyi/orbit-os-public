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

function createOAuthStore(dataDir, { now = () => Date.now() } = {}) {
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

  function put(kind, key, value, ttlMs) {
    prune();
    state[kind][key] = { ...value, expiresAt: now() + ttlMs };
    save();
  }

  function get(kind, key) {
    const v = state[kind][key];
    if (!v || v.expiresAt <= now()) return null;
    return v;
  }

  function take(kind, key) {
    const v = get(kind, key);
    if (state[kind][key]) {
      delete state[kind][key];
      save();
    }
    return v;
  }

  return {
    getClient: (id) => state.clients[id],
    saveClient(client) {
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

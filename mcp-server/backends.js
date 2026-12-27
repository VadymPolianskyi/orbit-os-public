// How the MCP server reaches the household's data. It owns none of it:
//   sync-server  Finança, Investments (shared), Fitness, Goals (per person). Asked AS the
//                signed-in person (Remote-User), so sync-server's own rules decide what they
//                may read and write; it trusts this server's address (TRUSTED_PROXIES).
//                Writes go through its rev check and shrink guard, never `force`.
//   saude-api    GET /api/state (Saúde is common to the household, like in the app).
//   events-api   its own API: events, saved events, manual events, taste profile, cities.
const { createMarket } = require('./market');

class BackendError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function createBackends({ syncUrl, saudeUrl, eventsUrl, fetchImpl = fetch }) {
  async function call(url, { method = 'GET', person, body } = {}) {
    const headers = { Accept: 'application/json' };
    if (person) headers['Remote-User'] = person;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetchImpl(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      // not JSON
    }
    return { status: res.status, json };
  }

  async function readDoc(person, app, scope) {
    const { status, json } = await call(`${syncUrl}/__sync/docs/${app}/${scope}`, { person });
    if (status === 404 && json && json.rev === 0) return { rev: 0, data: {} };
    if (status !== 200) throw new BackendError(json?.error || `sync-server answered ${status}`, status);
    return { rev: json.rev, data: json.data || {}, updatedAt: json.updatedAt };
  }

  /**
   * Reads the document, applies `change(data)` (which edits it in place and returns a
   * result) and saves it with the rev it read. Someone saving in between (409 stale) just
   * means reading again and re-applying, so a change is never lost and never overwrites.
   */
  async function updateDoc(person, app, scope, change, { attempts = 4 } = {}) {
    for (let i = 0; i < attempts; i++) {
      const doc = await readDoc(person, app, scope);
      const data = structuredClone(doc.data);
      const result = change(data);
      const { status, json } = await call(`${syncUrl}/__sync/docs/${app}/${scope}`, {
        method: 'PUT',
        person,
        body: { baseRev: doc.rev, data },
      });
      if (status === 200) return { ...result, rev: json.rev };
      if (status === 409 && json?.error === 'stale') continue;
      throw new BackendError(json?.error || `sync-server answered ${status}`, status);
    }
    throw new BackendError('the document kept changing; try again', 409);
  }

  const filesUrl = (app, id) => `${syncUrl}/__sync/files/${app}${id ? `/${encodeURIComponent(id)}` : ''}`;
  /** Stores a picture or PDF next to the app's document → { id, mime, size }. */
  async function addFile(person, app, body) {
    const res = await fetchImpl(filesUrl(app), { method: 'POST', headers: { 'Remote-User': person, 'Content-Type': 'application/octet-stream' }, body });
    const json = await res.json().catch(() => null);
    if (res.status !== 201) throw new BackendError(json?.error || `sync-server answered ${res.status}`, res.status);
    return json;
  }
  async function readFile(person, app, id) {
    const res = await fetchImpl(filesUrl(app, id), { headers: { 'Remote-User': person } });
    if (!res.ok) throw new BackendError(res.status === 404 ? 'the file is gone' : `sync-server answered ${res.status}`, res.status);
    return { body: Buffer.from(await res.arrayBuffer()), mime: res.headers.get('content-type') };
  }
  const deleteFile = (person, app, id) => call(filesUrl(app, id), { method: 'DELETE', person });

  async function getJson(base, path, what) {
    if (!base) throw new BackendError(`${what} is not configured on this server`, 503);
    const { status, json } = await call(`${base}${path}`);
    if (status !== 200) throw new BackendError(`${what} answered ${status}`, status);
    return json;
  }

  /** One request to an app's own API; its refusal becomes the tool's answer. */
  async function send(base, what, method, path, body) {
    if (!base) throw new BackendError(`${what} is not configured on this server`, 503);
    const { status, json } = await call(`${base}${path}`, { method, body });
    if (status >= 200 && status < 300) return json ?? { ok: true };
    throw new BackendError(json?.error || `${what} answered ${status}`, status === 404 || status === 400 ? 400 : status);
  }

  /** Public market data (Banco Central, Yahoo): no person, a timeout, JSON only. */
  async function external(url, { headers } = {}) {
    const res = await fetchImpl(url, { headers: { Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new BackendError(`${new URL(url).host} answered ${res.status}`, 502);
    return res.json();
  }

  return {
    market: createMarket({ fetchJson: external }),
    me: async (person) => {
      const { status, json } = await call(`${syncUrl}/__sync/me`, { person });
      if (status !== 200) throw new BackendError(json?.error || `sync-server answered ${status}`, status);
      return json;
    },
    readDoc,
    updateDoc,
    addFile,
    readFile,
    deleteFile,
    saudeState: () => getJson(saudeUrl, '/api/state', 'Saúde'),
    /** A change through Saúde's own API (it validates and keeps its backups and guards). */
    saude: (method, path, body) => send(saudeUrl, 'Saúde', method, path, body),
    /** Reads and changes through Event Scout's own API. Never its paid Gemini research. */
    eventsApi: (method, path, body) => send(eventsUrl, 'Event Scout', method, path, body),
    events: () => getJson(eventsUrl, '/api/events', 'Event Scout'),
    myEvents: () => getJson(eventsUrl, '/api/my-events', 'Event Scout'),
  };
}

module.exports = { createBackends, BackendError };

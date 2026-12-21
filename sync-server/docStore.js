// File-backed documents: DATA_DIR/docs/<app>/<scope>.json, plus the last revisions of each
// in DATA_DIR/history/<app>/<scope>/<rev>.json.
//
// Every operation is synchronous on purpose: Node runs one request handler at a time, so a
// synchronous read-check-write can't interleave with another save of the same document.
const fs = require('fs');
const path = require('path');

const SAFE = /^[a-z0-9-]{1,40}$/;

function createDocStore(dataDir, { historyKeep = 30 } = {}) {
  const docsDir = path.join(dataDir, 'docs');
  const historyDir = path.join(dataDir, 'history');

  function check(app, scope) {
    if (!SAFE.test(app) || !SAFE.test(scope)) throw new Error(`unsafe document name ${app}/${scope}`);
  }
  const docPath = (app, scope) => path.join(docsDir, app, `${scope}.json`);

  function read(app, scope) {
    check(app, scope);
    const file = docPath(app, scope);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  // Temp file + rename: a crash mid-write leaves the old document, never half of a new one.
  function writeAtomic(file, text) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  }

  function keepHistory(app, scope, doc) {
    const dir = path.join(historyDir, app, scope);
    writeAtomic(path.join(dir, `${String(doc.rev).padStart(8, '0')}.json`), JSON.stringify(doc));
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    for (const old of files.slice(0, Math.max(0, files.length - historyKeep))) {
      fs.rmSync(path.join(dir, old), { force: true });
    }
  }

  function write(app, scope, data, updatedBy) {
    check(app, scope);
    const current = read(app, scope);
    const doc = {
      rev: (current?.rev ?? 0) + 1,
      updatedAt: new Date().toISOString(),
      updatedBy,
      data,
    };
    writeAtomic(docPath(app, scope), JSON.stringify(doc));
    keepHistory(app, scope, doc);
    return doc;
  }

  function history(app, scope) {
    check(app, scope);
    const dir = path.join(historyDir, app, scope);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => Number(f.slice(0, -5)));
  }

  function readRev(app, scope, rev) {
    check(app, scope);
    if (!Number.isInteger(rev) || rev < 1) return null;
    const file = path.join(historyDir, app, scope, `${String(rev).padStart(8, '0')}.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  return { read, readRev, write, history };
}

module.exports = { createDocStore };

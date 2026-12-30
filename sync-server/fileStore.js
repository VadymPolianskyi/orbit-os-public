// Files attached to an app's document: DATA_DIR/files/<owner>/<id>.<ext>. The document itself
// only holds a small row per file (id, name, type), so it stays small.
//
// <owner> is whose document it is: "finance" (shared), or "fitness/vadym" (one person's).
//
// Deleting moves the file to files/<app>/.trash for TRASH_DAYS. It is still served from there
// (the other person may be offline with an edit that brings its row back), and when its time is
// up it is only purged if the document no longer mentions it.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 15 * 1024 * 1024;
const TRASH_DAYS = 30;
const ID = /^[a-f0-9]{32}$/;
const MIME_BY_EXT = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', bin: 'application/octet-stream' };

/** What the bytes really are, whatever the sender claims. Never SVG or HTML: those can run scripts. */
function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (/^GIF8[79]a/.test(buf.toString('latin1', 0, 6))) return 'gif';
  if (buf.toString('latin1', 0, 5) === '%PDF-') return 'pdf';
  return null;
}

function createFileStore(dataDir, { now = () => Date.now() } = {}) {
  const dirOf = (app) => path.join(dataDir, 'files', ...app.split('/'));
  const trashOf = (app) => path.join(dirOf(app), '.trash');

  function locate(dir, id) {
    for (const [ext, mime] of Object.entries(MIME_BY_EXT)) {
      const file = path.join(dir, `${id}.${ext}`);
      if (fs.existsSync(file)) return { file, mime };
    }
    return null;
  }

  /** `anyType`: keep what isn't a picture or PDF too, as plain bytes that are only ever downloaded. */
  function add(app, buf, { anyType = false } = {}) {
    const ext = sniff(buf) || (anyType && buf.length > 0 ? 'bin' : null);
    if (!ext) return null;
    const id = crypto.randomBytes(16).toString('hex');
    const file = path.join(dirOf(app), `${id}.${ext}`);
    fs.mkdirSync(dirOf(app), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, file);
    return { id, mime: MIME_BY_EXT[ext], size: buf.length };
  }

  function find(app, id) {
    if (!ID.test(id)) return null;
    return locate(dirOf(app), id) || locate(trashOf(app), id);
  }

  function trash(app, id) {
    if (!ID.test(id)) return false;
    const found = locate(dirOf(app), id);
    if (!found) return false;
    fs.mkdirSync(trashOf(app), { recursive: true });
    const to = path.join(trashOf(app), path.basename(found.file));
    fs.renameSync(found.file, to);
    const at = new Date(now());
    fs.utimesSync(to, at, at); // its time in the trash counts from now
    return true;
  }

  /** `mentions(id)`: does the document still use this file? Then it comes back instead. */
  function purge(app, mentions) {
    if (!fs.existsSync(trashOf(app))) return;
    for (const name of fs.readdirSync(trashOf(app))) {
      const file = path.join(trashOf(app), name);
      if (now() - fs.statSync(file).mtimeMs < TRASH_DAYS * 86_400_000) continue;
      if (mentions(name.split('.')[0])) fs.renameSync(file, path.join(dirOf(app), name));
      else fs.rmSync(file, { force: true });
    }
  }

  return { add, find, trash, purge };
}

module.exports = { createFileStore, sniff, MAX_BYTES, TRASH_DAYS };

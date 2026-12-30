// One job at a time: a backup (pack → upload → check → remove old ones) or a test restore
// (download → decrypt → compare). `job` is what the settings page shows while it runs.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pipeline } = require('stream/promises');
const { Transform, Writable } = require('stream');
const { DriveError } = require('./google');
const { nameFor, timeOf, toRemove } = require('./retention');
const { nextRun } = require('./schedule');

// Never in a backup: this service's own folder (it holds the key) and Caddy's certificates.
const NEVER = ['drive-backup', 'caddy'];
// What may be left out to make backups smaller; everything else always goes in.
const OPTIONAL = ['backups', 'events'];
const RETRY_MINUTES = [10, 30, 120];

function folderSize(dir) {
  let bytes = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    try {
      if (e.isDirectory()) bytes += folderSize(p);
      else if (e.isFile()) bytes += fs.statSync(p).size;
    } catch {
      // removed meanwhile, or not ours to read: packing reports the second kind
    }
  }
  return bytes;
}

/** The data's top-level folders: [{ id, bytes, optional }]. */
function listParts(sourceDir) {
  return fs
    .readdirSync(sourceDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !NEVER.includes(e.name))
    .map((e) => ({ id: e.name, bytes: folderSize(path.join(sourceDir, e.name)), optional: OPTIONAL.includes(e.name) }));
}

function createRunner({ sourceDir, workDir, store, google, googleApp, rclone, now = Date.now, tarBin = 'tar', log = console }) {
  let job = null;
  let abort = null;
  fs.mkdirSync(workDir, { recursive: true });
  // Left by a run that was cut off (a restart): unencrypted data nobody needs any more.
  for (const f of fs.readdirSync(workDir)) if (timeOf(f.replace(/^restore-/, '')) !== null) fs.rmSync(path.join(workDir, f));

  const phase = (name, total = null) => Object.assign(job, { phase: name, done: 0, total, speed: null, eta: null });
  const onStats = (s) => Object.assign(job, { done: s.bytes ?? 0, total: s.totalBytes || job.total, speed: s.speed ?? null, eta: s.eta ?? null });
  const counter = (hash) =>
    new Transform({
      transform(chunk, _enc, cb) {
        if (hash) hash.update(chunk);
        else job.done += chunk.length;
        cb(null, chunk);
      },
    });

  /** tar with its exit code: 1 is "a file changed while being read", which is fine here (every
      app replaces its files whole); 2 is a file it could not read, which is not. */
  function tar(args) {
    const child = spawn(tarBin, args, { stdio: ['ignore', 'pipe', 'pipe'], signal: abort.signal });
    let err = '';
    child.stderr.on('data', (d) => (err = (err + d).slice(-2000)));
    const done = new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => (code === 0 || code === 1 ? resolve() : reject(new DriveError('PACK', err))));
    });
    done.catch(() => {}); // awaited later, together with the pipe
    return { child, done };
  }

  async function pack(file) {
    const { exclude } = store.get().settings;
    const parts = listParts(sourceDir).filter((p) => !(p.optional && exclude.includes(p.id)));
    if (!parts.length) throw new DriveError('PACK', 'no data folders');
    const total = parts.reduce((n, p) => n + p.bytes, 0);
    phase('packing', total);
    const disk = fs.statfsSync(workDir);
    if (disk.bavail * disk.bsize < total + 200e6) throw new DriveError('SERVER_FULL');
    const hash = crypto.createHash('sha256');
    const { child, done } = tar(['-C', sourceDir, '-cf', '-', ...parts.map((p) => p.id)]);
    await pipeline(child.stdout, counter(), zlib.createGzip(), counter(hash), fs.createWriteStream(file, { mode: 0o600 }));
    await done;
    return { bytes: fs.statSync(file).size, sha256: hash.digest('hex') };
  }

  /** The connection as rclone needs it. Fails early when Google or the folder is gone. */
  async function connect() {
    const { tokens, folder, key } = store.get();
    if (!tokens || !folder || !key) throw new DriveError('NOT_CONNECTED');
    const access = await google.accessToken(tokens);
    await google.folder(tokens, folder.id);
    return rclone.env({ key, access, folder, google: googleApp });
  }

  async function backup(entry) {
    const env = await connect();
    const name = nameFor(new Date(entry.startedAt));
    const file = path.join(workDir, name);
    entry.name = name;
    try {
      Object.assign(entry, await pack(file));
      const opts = { env, signal: abort.signal, onStats };
      phase('uploading', entry.bytes);
      await rclone.upload(file, name, opts);
      phase('checking');
      await rclone.check(workDir, name, { env, signal: abort.signal }).catch((err) => {
        throw err.code === 'UPLOAD' ? new DriveError('CHECK', err.message) : err;
      });
      phase('cleaning');
      try {
        const names = (await rclone.list({ env })).map((f) => f.name);
        // Without the new file in the list, the list can't be trusted: remove nothing.
        const old = names.includes(name) ? toRemove(names, store.get().settings, now()) : [];
        for (const n of old) await rclone.remove(n, { env });
        entry.removed = old.length;
      } catch (err) {
        entry.warning = 'CLEANUP'; // the backup itself is safe
        log.error('drive-backup: could not remove old backups:', err.message);
      }
    } finally {
      fs.rmSync(file, { force: true });
    }
  }

  async function verify(entry, name) {
    const env = await connect();
    const file = path.join(workDir, `restore-${name}`);
    entry.name = name;
    try {
      phase('downloading');
      const disk = fs.statfsSync(workDir);
      const size = (await rclone.list({ env })).find((f) => f.name === name)?.bytes;
      if (size === undefined) throw new DriveError('NO_SUCH_BACKUP');
      if (disk.bavail * disk.bsize < size + 200e6) throw new DriveError('SERVER_FULL');
      job.total = size;
      await rclone.download(name, file, { env, signal: abort.signal, onStats });
      phase('opening', size);
      const hash = crypto.createHash('sha256');
      const known = store.get().history.find((h) => h.name === name && h.sha256)?.sha256;
      await pipeline(fs.createReadStream(file), counter(), counter(hash), new Writable({ write: (_c, _e, cb) => cb() }));
      // Reads the whole archive, the way a restore would.
      const { child, done } = tar(['-tzf', file]);
      let files = 0;
      let rest = '';
      child.stdout.on('data', (d) => {
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        files += lines.filter((l) => l && !l.endsWith('/')).length;
      });
      await done.catch((err) => {
        throw err.code === 'PACK' ? new DriveError('DAMAGED', err.message) : err;
      });
      if (files === 0 || (known && known !== hash.digest('hex'))) throw new DriveError('DAMAGED');
      store.save({ verified: { ...store.get().verified, [name]: { at: now(), files } } });
      entry.files = files;
    } finally {
      fs.rmSync(file, { force: true });
    }
  }

  /** Starts a job and returns it at once, or null when one is running. */
  function start(kind, trigger, name) {
    if (job) return null;
    abort = new AbortController();
    job = { kind, trigger, startedAt: now(), phase: 'starting', done: 0, total: null, speed: null, eta: null };
    const entry = { kind, trigger, startedAt: job.startedAt };
    if (kind === 'backup') store.save({ scheduleFrom: job.startedAt });
    const finished = (kind === 'backup' ? backup(entry) : verify(entry, name))
      .then(
        () => ({ status: 'ok' }),
        (err) => {
          const code = abort.signal.aborted ? 'CANCELLED' : err.code && err instanceof DriveError ? err.code : 'FAILED';
          if (code !== 'CANCELLED') log.error(`drive-backup: ${kind} failed:`, err.message);
          return code === 'CANCELLED' ? { status: 'cancelled' } : { status: 'failed', error: code };
        }
      )
      .then((result) => {
        Object.assign(entry, result, { endedAt: now() });
        const patch = {};
        if (kind === 'backup') patch.retry = entry.status === 'failed' ? retryAfter(entry.error) : null;
        store.addHistory(entry, patch);
      })
      .catch((err) => log.error('drive-backup: could not save the result:', err.message))
      .finally(() => {
        job = null;
      });
    return finished;
  }

  /** A failed run is tried again three times; reconnecting or a new folder is up to the person. */
  function retryAfter(error) {
    const count = store.get().retry?.count ?? 0;
    if (count >= RETRY_MINUTES.length || ['RECONNECT', 'FOLDER_GONE', 'NOT_CONNECTED', 'DRIVE_FULL'].includes(error)) return null;
    return { count: count + 1, at: now() + RETRY_MINUTES[count] * 60000 };
  }

  function nextAt() {
    const { tokens, folder, settings, scheduleFrom, retry } = store.get();
    if (!tokens || !folder || settings.mode === 'off') return null;
    const due = nextRun(settings, scheduleFrom ?? now());
    return retry ? Math.min(retry.at, due) : due;
  }

  return {
    job: () => job,
    start,
    cancel: () => Boolean(job) && (abort.abort(), true),
    nextAt,
    /** Called every half minute. */
    tick() {
      const at = nextAt();
      return at !== null && at <= now() && !job ? start('backup', 'schedule') : null;
    },
    list: async () => rclone.list({ env: await connect() }),
    parts: () => listParts(sourceDir),
  };
}

module.exports = { createRunner, listParts, NEVER, OPTIONAL };

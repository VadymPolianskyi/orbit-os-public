// rclone does the encrypting (its "crypt" format: NaCl secretbox, opened again with any copy of
// rclone and the two keys) and the uploads. Its settings go in through the environment: nothing
// secret on the command line, nothing written to a config file.
const { spawn } = require('child_process');
const { DriveError } = require('./google');

function createRclone({ bin = 'rclone', remoteEnv }) {
  /** Runs rclone. `onStats` gets its progress about once a second. Resolves with stdout. */
  function run(args, { env = {}, input, signal, onStats } = {}) {
    return new Promise((resolve, reject) => {
      const child = spawn(bin, ['--config', '', '--use-json-log', '--stats', '1s', '--stats-log-level', 'NOTICE', ...args], {
        env: { PATH: process.env.PATH, HOME: process.env.HOME || '/tmp', ...env },
        signal,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let out = '';
      let rest = '';
      const log = [];
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => {
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        for (const line of lines) {
          let entry;
          try {
            entry = JSON.parse(line);
          } catch {
            entry = { msg: line };
          }
          if (entry.stats) onStats?.(entry.stats);
          else if (entry.msg) log.push(entry.msg);
        }
      });
      child.on('error', (err) => reject(err.name === 'AbortError' ? new DriveError('CANCELLED') : new DriveError('RCLONE', err.message)));
      child.on('close', (code) => {
        if (signal?.aborted) return reject(new DriveError('CANCELLED'));
        if (code === 0) return resolve(out);
        const text = [...log, rest].join('\n');
        reject(new DriveError(reasonFor(text), text.slice(-800)));
      });
      child.stdin.on('error', () => {}); // it may exit before reading
      child.stdin.end(input ?? '');
    });
  }

  async function env({ key, access, folder, google }) {
    const [p1, p2] = await Promise.all([key.password, key.salt].map((v) => run(['obscure', '-'], { input: v })));
    return {
      ...(remoteEnv
        ? remoteEnv(folder)
        : {
            RCLONE_CONFIG_GDRIVE_TYPE: 'drive',
            RCLONE_CONFIG_GDRIVE_SCOPE: 'drive.file',
            RCLONE_CONFIG_GDRIVE_CLIENT_ID: google.clientId,
            RCLONE_CONFIG_GDRIVE_CLIENT_SECRET: google.clientSecret,
            RCLONE_CONFIG_GDRIVE_TOKEN: JSON.stringify({ access_token: access.token, token_type: 'Bearer', refresh_token: access.refresh, expiry: new Date(access.until).toISOString() }),
            RCLONE_CONFIG_GDRIVE_ROOT_FOLDER_ID: folder.id,
          }),
      RCLONE_CONFIG_SAFE_TYPE: 'crypt',
      RCLONE_CONFIG_SAFE_REMOTE: 'gdrive:',
      // Names stay readable (they are only dates), so the folder makes sense in Drive.
      RCLONE_CONFIG_SAFE_FILENAME_ENCRYPTION: 'off',
      RCLONE_CONFIG_SAFE_DIRECTORY_NAME_ENCRYPTION: 'false',
      RCLONE_CONFIG_SAFE_PASSWORD: p1.trim(),
      RCLONE_CONFIG_SAFE_PASSWORD2: p2.trim(),
    };
  }

  return {
    env,
    upload: (file, name, opts) => run(['copyto', file, `safe:${name}`], opts),
    download: (name, file, opts) => run(['copyto', `safe:${name}`, file], opts),
    /** Compares the uploaded file with the local one by checksum, without downloading it. */
    check: (dir, name, opts) => run(['cryptcheck', dir, 'safe:', '--one-way', '--include', `/${name}`], opts),
    remove: (name, opts) => run(['deletefile', `safe:${name}`], opts),
    async list(opts) {
      const files = JSON.parse((await run(['lsjson', 'safe:', '--files-only', '--no-mimetype'], opts)) || '[]');
      return files.map((f) => ({ name: f.Name, bytes: f.Size }));
    },
  };
}

function reasonFor(text) {
  if (/storageQuotaExceeded/i.test(text)) return 'DRIVE_FULL';
  if (/invalid_grant|invalid_token|invalidCredentials/i.test(text)) return 'RECONNECT';
  if (/directory not found|File not found/i.test(text)) return 'FOLDER_GONE';
  if (/no such host|dial tcp|i\/o timeout|connection (refused|reset)/i.test(text)) return 'OFFLINE';
  return 'UPLOAD';
}

module.exports = { createRclone, reasonFor };

import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

// deploy/offsite-backup.sh with a stand-in rclone that only writes down how it was called.
function run(remotes: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-offsite-'));
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'snapshots'));
  writeFileSync(join(dir, 'snapshots', 'data-2026-12-29.tar.gz'), 'x');
  writeFileSync(join(dir, 'rclone.conf'), '');
  writeFileSync(
    join(dir, 'bin', 'rclone'),
    `#!/bin/sh\necho "$*" >> "${dir}/calls"\n[ "$3" = listremotes ] && printf '%s\\n' ${remotes.join(' ')}\nexit 0\n`,
  );
  chmodSync(join(dir, 'bin', 'rclone'), 0o755);
  execFileSync('bash', [resolve(__dirname, '../offsite-backup.sh')], {
    env: {
      ...process.env,
      PATH: `${dir}/bin:${process.env.PATH}`,
      CONF: join(dir, 'rclone.conf'),
      SNAPSHOTS: join(dir, 'snapshots'),
      LOG: join(dir, 'log'),
    },
  });
  const calls = readFileSync(join(dir, 'calls'), 'utf8').split('\n');
  return { upload: calls.find((c) => c.includes(' copy ')) ?? '', log: readFileSync(join(dir, 'log'), 'utf8') };
}

it('uploads through the encrypted remote once it exists', () => {
  const { upload, log } = run(['gdrive:', 'gdrive-crypt:']);
  expect(upload).toMatch(/data-2026-12-29\.tar\.gz gdrive-crypt:$/);
  expect(log).not.toContain('UNENCRYPTED');
});

it('still makes a copy with only the plain remote, and says it is unencrypted', () => {
  const { upload, log } = run(['gdrive:']);
  expect(upload).toMatch(/ gdrive:orbit-backups$/);
  expect(log).toContain('UNENCRYPTED');
});

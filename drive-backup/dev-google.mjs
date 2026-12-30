// `npm run dev:fake`: the service on :8753 with a pretend Google and made-up data, to try the
// hub's settings page without a Google account. Everything lives in ./data-fake (gitignored).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createApp, configFromEnv } = require('./server.js');
const { startFakeGoogle } = require('./test/fakeGoogle.js');

const root = process.env.FAKE_DIR || path.join(import.meta.dirname, 'data-fake');
for (const [part, mb] of Object.entries({ sync: 30, saude: 5, events: 40, backups: 80, mcp: 1 })) {
  const file = path.join(root, 'source', part, 'data.bin');
  if (fs.existsSync(file)) continue;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, crypto.randomBytes(mb * 1e6));
}
const google = await startFakeGoogle({ dir: path.join(root, 'drive') });
const app = createApp({ ...configFromEnv({ ...process.env, DEV_USER: 'vadym' }), stateDir: path.join(root, 'state'), sourceDir: path.join(root, 'source'), workDir: path.join(root, 'work'), ...google.options });
setInterval(() => app.locals.runner.tick(), 5000);
app.listen(Number(process.env.PORT) || 8753, '127.0.0.1', () => console.log('Drive backup with a pretend Google on :8753'));

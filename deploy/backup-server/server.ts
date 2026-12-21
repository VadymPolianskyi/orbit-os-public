// Disk backups for the two apps whose data lives only in the browser.
//
// Locally, finance-tracker and investment-tracker get these endpoints from their
// Vite dev-server plugins. A production build is static files, so here the very
// same middleware runs in a tiny Node server that Caddy routes to:
//
//   finance.<domain>/__backups*      → finance-tracker/server/backupPlugin.ts
//   investments.<domain>/__backup*   → investment-tracker/vite-backup/plugin.ts
//
// Caddy's login gate protects both; each middleware keeps its own origin checks.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createBackupMiddleware as financeBackups } from '../../finance-tracker/server/backupPlugin.ts';
import { createBackupMiddleware as investmentBackups } from '../../investment-tracker/vite-backup/plugin.ts';

export interface BackupServerOptions {
  financeDir: string;
  investmentDir: string;
  /** Public hostname of the finance app, e.g. finance.orbitos.live. */
  financeHost: string;
}

const FINANCE_PREFIX = '/__backups';

export function createHandler(opts: BackupServerOptions) {
  const finance = financeBackups(opts.financeDir, [opts.financeHost.toLowerCase()]);
  const investment = investmentBackups(opts.investmentDir);

  return (req: IncomingMessage, res: ServerResponse): void => {
    const notFound = () => {
      res.statusCode = 404;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ error: 'not found' }));
    };
    const path = (req.url ?? '/').split('?')[0];

    if (path === '/health') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    if (path === FINANCE_PREFIX || path.startsWith(`${FINANCE_PREFIX}/`)) {
      // The finance middleware expects the URL relative to its mount point.
      req.url = req.url!.slice(FINANCE_PREFIX.length) || '/';
      if (req.url.startsWith('?')) req.url = `/${req.url}`;
      void finance(req, res, notFound);
      return;
    }
    void investment(req, res, notFound);
  };
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}`);
    process.exit(1);
  }
  return value;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const opts: BackupServerOptions = {
    financeDir: required('FINANCA_BACKUP_DIR'),
    investmentDir: required('BACKUP_DIR'),
    financeHost: required('FINANCE_HOST'),
  };
  const port = Number(process.env.PORT ?? 8750);
  createServer(createHandler(opts)).listen(port, '0.0.0.0', () => {
    console.log(`Backup server on :${port}`);
    console.log(`  finance     → ${opts.financeDir} (host ${opts.financeHost})`);
    console.log(`  investments → ${opts.investmentDir}`);
  });
}

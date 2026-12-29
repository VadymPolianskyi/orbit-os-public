// Orbit MCP server: lets ChatGPT (or any MCP client) read and change the household's data,
// as the person who connected it.
//
//   /.well-known/oauth-authorization-server   OAuth metadata (SDK)
//   /.well-known/oauth-protected-resource/mcp  which server issues tokens for /mcp (SDK)
//   POST /register                             dynamic client registration (SDK)
//   GET  /authorize                            behind tinyauth in Caddy → consent page
//   POST /oauth/consent                        the consent page's answer (behind tinyauth too)
//   POST /token, /revoke                       (SDK)
//   POST /upload/<ticket>                      a file for a big plan; the ticket is the permission
//   POST /mcp                                  Streamable HTTP, stateless, Bearer token
//
// It stores only OAuth state (DATA_DIR/oauth.json); the data stays with sync-server,
// saude-api and events-api (backends.js).
const path = require('path');
const express = require('express');
const { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } = require('@modelcontextprotocol/sdk/server/auth/router.js');
const { requireBearerAuth } = require('@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { parsePeople, findPerson } = require('./people');
const { createOAuthStore } = require('./oauthStore');
const { createProvider, SCOPES } = require('./provider');
const { createBackends } = require('./backends');
const { buildServer, today } = require('./tools');
const { renderConsent } = require('./consent');
const { parseHosts } = require('./redirectPolicy');
const { isLocalRequest } = require('./localRequest');
const { createTickets } = require('./uploadTickets');
const { addFiles } = require('./financeProjects');
const { MAX_BYTES } = require('./fetchFile');
const { InputError } = require('./lib');

const normalizeIp = (ip) => String(ip || '').replace(/^::ffff:/, '');

function createApp({
  publicUrl,
  dataDir,
  people,
  trustedProxies = ['127.0.0.1', '::1'],
  devUser = null,
  redirectHosts,
  backends,
}) {
  if (!people.length) throw new Error('no people configured (ORBIT_PEOPLE)');
  if (devUser && !people.some((p) => p.id === devUser)) throw new Error(`DEV_USER "${devUser}" is not in ORBIT_PEOPLE`);
  const base = new URL(publicUrl);
  const mcpUrl = new URL('/mcp', base);
  const trusted = new Set(trustedProxies.map(normalizeIp));

  // Same rule as sync-server: Remote-User / Remote-Email only from Caddy (after tinyauth),
  // DEV_USER only for requests from this machine with no proxy in front.
  function identify(req) {
    const ip = normalizeIp(req.socket.remoteAddress);
    if (!trusted.has(ip)) return null;
    const person = findPerson(people, req.get('remote-user'), req.get('remote-email'));
    if (person) return person;
    if (devUser && isLocalRequest(req)) {
      return findPerson(people, req.get('x-orbit-dev-user')) || people.find((p) => p.id === devUser);
    }
    return null;
  }

  const store = createOAuthStore(dataDir);
  const provider = createProvider({ store, identify, renderConsent, redirectHosts });

  const app = express();
  app.disable('x-powered-by');
  // The SDK's rate limiters key on the client address; behind Caddy that's X-Forwarded-For.
  app.set('trust proxy', [...trusted]);

  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: base,
      resourceServerUrl: mcpUrl,
      scopesSupported: SCOPES,
      resourceName: 'Orbit',
    })
  );

  app.post('/oauth/consent', express.urlencoded({ extended: false, limit: '10kb' }), (req, res) => {
    const person = identify(req);
    if (!person) return res.status(403).type('text').send('Sign in to Orbit first.');
    const to = provider.decide({
      pendingId: String(req.body.pending || ''),
      person,
      approve: req.body.decision === 'allow',
      allowWrite: req.body.write === 'on',
    });
    if (!to) return res.status(400).type('text').send('This request expired. Start connecting again from ChatGPT.');
    res.set('Cache-Control', 'no-store').redirect(302, to);
  });

  const bearer = requireBearerAuth({
    verifier: provider,
    requiredScopes: ['read'],
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl),
  });

  // Files for a big plan from a client that can't hand them to a tool (finance_project_upload_link).
  const tickets = createTickets();
  const uploads = { create: (info) => new URL(`/upload/${tickets.create(info)}`, base).href };
  const checkTicket = (req, res, next) =>
    tickets.valid(req.params.ticket) ? next() : res.status(403).json({ error: 'this upload address is not valid anymore; ask for a new one' });
  app.post('/upload/:ticket', checkTicket, express.raw({ type: () => true, limit: MAX_BYTES }), async (req, res) => {
    const ticket = tickets.use(req.params.ticket);
    if (!ticket) return res.status(403).json({ error: 'this upload address is not valid anymore; ask for a new one' });
    const q = (key, max) => (typeof req.query[key] === 'string' && req.query[key].trim() ? req.query[key].trim().slice(0, max) : undefined);
    try {
      if (!Buffer.isBuffer(req.body) || !req.body.length) throw new InputError('send the file as the request body');
      const saved = await backends.addFile(ticket.personId, 'finance', req.body);
      const file = { ...saved, name: q('name', 200) || 'image', caption: q('caption', 500) };
      const result = await backends.updateDoc(ticket.personId, 'finance', 'shared', (data) => addFiles(data, ticket, [file], { date: today(), by: ticket.personId }));
      res.status(201).json(result);
    } catch (err) {
      const known = err instanceof InputError ? 400 : err.status;
      if (!known) console.error('[mcp] upload', err);
      res.status(known || 500).json({ error: known ? err.message : 'server error' });
    }
  });

  // Room for a few small files as base64 (finance_project_attach_files); only after the token check.
  app.post('/mcp', bearer, express.json({ limit: '12mb' }), async (req, res) => {
    const person = people.find((p) => p.id === req.auth.extra?.person);
    if (!person) return res.status(403).json({ error: 'this token belongs to nobody in ORBIT_PEOPLE anymore' });
    const server = buildServer({ backends, person, scopes: req.auth.scopes, people, uploads });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      transport.close();
      server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('[mcp]', err);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'server error' }, id: null });
    }
  });
  // Stateless: no server-to-client stream and no sessions to end.
  app.all('/mcp', bearer, (req, res) => res.status(405).set('Allow', 'POST').json({ error: 'method not allowed' }));

  app.get('/health', (req, res) => res.json({ ok: true }));
  app.use((err, req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error('[mcp]', err);
    res.status(status).json({ error: status >= 500 ? 'server error' : err.message });
  });
  return app;
}

function configFromEnv(env = process.env) {
  const port = Number(env.PORT) || 8751;
  const people = parsePeople(env.ORBIT_PEOPLE || 'vadym|Vadym Polianskyi|vadym|en;joyce|Joyce Example|joyce|pt');
  return {
    port,
    host: env.HOST || '127.0.0.1',
    publicUrl: env.PUBLIC_URL || `http://localhost:${port}`,
    dataDir: env.DATA_DIR || path.join(__dirname, 'data'),
    people,
    trustedProxies: (env.TRUSTED_PROXIES || '127.0.0.1,::1').split(',').map((s) => s.trim()).filter(Boolean),
    devUser: env.DEV_USER || null,
    redirectHosts: parseHosts(env.OAUTH_REDIRECT_HOSTS),
    backends: createBackends({
      syncUrl: env.SYNC_URL || 'http://127.0.0.1:8749',
      saudeUrl: env.SAUDE_URL || 'http://127.0.0.1:8748',
      eventsUrl: env.EVENTS_URL || 'http://127.0.0.1:8745',
    }),
  };
}

if (require.main === module) {
  const config = configFromEnv();
  const app = createApp(config);
  app.listen(config.port, config.host, () => {
    console.log(`[mcp] listening on http://${config.host}:${config.port}, public URL ${config.publicUrl}/mcp` + (config.devUser ? `, dev user ${config.devUser}` : ''));
  });
}

module.exports = { createApp, configFromEnv };

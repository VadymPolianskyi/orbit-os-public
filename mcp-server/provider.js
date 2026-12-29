// The OAuth 2.1 authorization server ChatGPT (or any MCP client) signs in with.
//
// The SDK's mcpAuthRouter does the protocol work (metadata, dynamic client registration,
// PKCE checks, the /token grant types); this provider supplies storage and the one step
// that is Orbit's own: who is signing in. /authorize sits behind tinyauth in Caddy, so the
// person arrives as Remote-User / Remote-Email (believed only from TRUSTED_PROXIES), exactly
// like sync-server. They then see a consent page and decide whether ChatGPT may also make
// changes (scope `write`) or only read (`read`).
const { randomToken } = require('./oauthStore');
const { isAllowedRedirect } = require('./redirectPolicy');
const { InvalidClientMetadataError, InvalidGrantError, InvalidTokenError, TemporarilyUnavailableError } = require('@modelcontextprotocol/sdk/server/auth/errors.js');

const CODE_TTL = 5 * 60 * 1000;
const PENDING_TTL = 10 * 60 * 1000;
const ACCESS_TTL = 60 * 60 * 1000;
const REFRESH_TTL = 60 * 24 * 60 * 60 * 1000; // 60 days; rotated on every use

const SCOPES = ['read', 'write'];

function createProvider({ store, identify, renderConsent, redirectHosts }) {
  function issueTokens({ clientId, person, scopes, grantId, resource }) {
    const access = randomToken();
    const refresh = randomToken();
    const grant = { clientId, person, scopes, grantId, resource };
    store.putAccess(access, grant, ACCESS_TTL);
    store.putRefresh(refresh, grant, REFRESH_TTL);
    return {
      access_token: access,
      token_type: 'bearer',
      expires_in: ACCESS_TTL / 1000,
      refresh_token: refresh,
      scope: scopes.join(' '),
    };
  }

  return {
    clientsStore: {
      getClient: (id) => store.getClient(id),
      registerClient: (client) => {
        if (!client.redirect_uris?.length || !client.redirect_uris.every((u) => isAllowedRedirect(u, redirectHosts))) {
          throw new InvalidClientMetadataError('redirect_uris: this app is not on the list of clients Orbit accepts (OAUTH_REDIRECT_HOSTS)');
        }
        const saved = store.saveClient({
          ...client,
          client_id: `orbit-${randomToken(12)}`,
          client_id_issued_at: Math.floor(Date.now() / 1000),
        });
        if (!saved) throw new TemporarilyUnavailableError('too many registered clients');
        return saved;
      },
    },

    // Called by the SDK's /authorize handler once client, redirect_uri and PKCE params
    // are valid. Shows the consent page; the decision comes back to POST /oauth/consent.
    async authorize(client, params, res) {
      const person = identify(res.req);
      if (!person) {
        res.status(403).type('text').send('Sign in to Orbit first.');
        return;
      }
      // Checked again here: a client registered before the rule existed must not get through.
      if (!isAllowedRedirect(params.redirectUri, redirectHosts)) {
        res.status(400).type('text').send('This app is not allowed to connect to Orbit.');
        return;
      }
      const pendingId = randomToken();
      store.putPending(
        pendingId,
        {
          clientId: client.client_id,
          person: person.id,
          redirectUri: params.redirectUri,
          codeChallenge: params.codeChallenge,
          state: params.state,
          resource: params.resource?.href,
        },
        PENDING_TTL
      );
      res
        .status(200)
        .set({
          'Cache-Control': 'no-store',
          // The page has no scripts, so none may run. No form-action: browsers apply it to the
          // redirects after the form too, which go on to the client's own sites.
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
        })
        .type('html')
        .send(renderConsent({
          pendingId,
          person,
          clientName: (client.client_name || 'An MCP client').slice(0, 80),
          destination: new URL(params.redirectUri).host,
        }));
    },

    /** The consent form's answer: returns where to send the browser. */
    decide({ pendingId, person, approve, allowWrite }) {
      const pending = store.getPending(pendingId);
      if (!pending || pending.person !== person.id) return null;
      store.takePending(pendingId);
      const url = new URL(pending.redirectUri);
      if (pending.state !== undefined) url.searchParams.set('state', pending.state);
      if (!approve) {
        url.searchParams.set('error', 'access_denied');
        return url.href;
      }
      const code = randomToken();
      store.putCode(
        code,
        {
          clientId: pending.clientId,
          person: pending.person,
          redirectUri: pending.redirectUri,
          codeChallenge: pending.codeChallenge,
          resource: pending.resource,
          // The person's choice on the consent page decides, not the scopes the client
          // asked for: ChatGPT asks for whatever its app settings hold (often just
          // "read") and offers no way to change them after the app is created.
          scopes: allowWrite ? ['read', 'write'] : ['read'],
        },
        CODE_TTL
      );
      url.searchParams.set('code', code);
      return url.href;
    },

    async challengeForAuthorizationCode(client, code) {
      const c = store.getCode(code);
      if (!c || c.clientId !== client.client_id) throw new InvalidGrantError('invalid authorization code');
      return c.codeChallenge;
    },

    async exchangeAuthorizationCode(client, code, _verifier, redirectUri) {
      const c = store.takeCode(code); // one use only
      if (!c || c.clientId !== client.client_id) throw new InvalidGrantError('invalid authorization code');
      if (redirectUri && redirectUri !== c.redirectUri) throw new InvalidGrantError('redirect_uri mismatch');
      return issueTokens({
        clientId: c.clientId,
        person: c.person,
        scopes: c.scopes,
        grantId: randomToken(12),
        resource: c.resource,
      });
    },

    async exchangeRefreshToken(client, refreshToken) {
      const r = store.takeRefresh(refreshToken); // rotated: the old one stops working
      if (!r || r.clientId !== client.client_id) throw new InvalidGrantError('invalid refresh token');
      // Keeps what the person granted: a client re-sending its configured "read" on
      // every refresh would otherwise drop write access an hour after consent.
      return issueTokens({ ...r, clientId: r.clientId, scopes: r.scopes });
    },

    async verifyAccessToken(token) {
      const a = store.getAccess(token);
      if (!a) throw new InvalidTokenError('invalid or expired token');
      return {
        token,
        clientId: a.clientId,
        scopes: a.scopes,
        expiresAt: Math.floor(a.expiresAt / 1000),
        resource: a.resource ? new URL(a.resource) : undefined,
        extra: { person: a.person },
      };
    },

    async revokeToken(client, { token }) {
      const t = store.getAccess(token) || store.getRefresh(token);
      if (t && t.clientId === client.client_id) store.revokeGrant(t.grantId);
    },
  };
}

module.exports = { createProvider, SCOPES, ACCESS_TTL };

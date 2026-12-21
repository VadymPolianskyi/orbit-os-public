/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';

// The built page is served by Caddy on auth.<domain>: index.html for the login paths, the
// assets under /orbit-login/ (deploy/Caddyfile). Everything else there is tinyauth.
//
// `npm run dev` has no tinyauth, so a small stand-in answers the four API calls the page
// makes: user "vadym", password "orbit". For looking at the page only.
function fakeTinyauth(): Plugin {
  let signedIn = false;
  return {
    name: 'fake-tinyauth',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api', (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        };
        const url = req.url ?? '';
        if (url.startsWith('/context/app')) {
          return send(200, {
            ui: { title: 'Orbit OS' },
            app: { cookieDomain: 'localhost', appUrl: 'http://localhost:5181' },
            auth: { providers: [{ id: 'google', name: 'Google', oauth: true }, { id: 'local', name: 'Local', oauth: false }] },
          });
        }
        if (url.startsWith('/context/user')) return send(200, { auth: { authenticated: signedIn, username: signedIn ? 'vadym' : '' } });
        if (url.startsWith('/user/logout')) { signedIn = false; return send(200, { status: 200 }); }
        if (url.startsWith('/user/login')) {
          let raw = '';
          req.on('data', (c: Buffer) => (raw += c));
          req.on('end', () => {
            const { username, password } = JSON.parse(raw || '{}');
            signedIn = username === 'vadym' && password === 'orbit';
            send(signedIn ? 200 : 401, { status: signedIn ? 200 : 401 });
          });
          return;
        }
        if (url.startsWith('/oauth/url/')) {
          signedIn = true;
          const q = new URL(url, 'http://x').searchParams;
          return send(200, { url: `/continue?${new URLSearchParams({ redirect_uri: q.get('redirect_uri') ?? '' })}` });
        }
        send(404, { status: 404 });
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/orbit-login/' : '/',
  plugins: [fakeTinyauth()],
  server: { port: 5181, strictPort: true },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}));

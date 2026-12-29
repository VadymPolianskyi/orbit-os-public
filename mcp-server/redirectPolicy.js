// Where a sign-in may send its authorization code. Client registration is open to the whole
// internet (ChatGPT registers itself), and a client picks its own name, so without this anyone
// could register "ChatGPT" with their own address, send the household a link, and receive
// access to everything after one click on Allow. Only known MCP clients are accepted, plus
// apps on the person's own computer (loopback), whose code never leaves the machine.
const DEFAULT_HOSTS = ['chatgpt.com', 'chat.openai.com', 'claude.ai', 'claude.com'];
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

function parseHosts(spec) {
  const hosts = String(spec || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  return hosts.length ? hosts : DEFAULT_HOSTS;
}

/** Exact host names over https on the standard port (never subdomains), or loopback. */
function isAllowedRedirect(uri, hosts = DEFAULT_HOSTS) {
  let url;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (LOOPBACK.has(url.hostname)) return url.protocol === 'http:' || url.protocol === 'https:';
  return url.protocol === 'https:' && !url.port && hosts.includes(url.hostname);
}

module.exports = { isAllowedRedirect, parseHosts, DEFAULT_HOSTS };

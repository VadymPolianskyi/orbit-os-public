// Opens a web page whose address came from an AI search, so nobody here chose it: a page the
// model read can plant any address. Without a check this server would fetch it from inside the
// Docker network, where Saúde's and the other apps' APIs answer without a login, or from the
// host's cloud metadata address. Only public internet addresses are allowed, checked by the
// socket's own lookup (so a name can't resolve to something else a moment later) and again at
// every redirect; the page is cut at maxBytes. Same rules as mcp-server/fetchFile.js.
const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');
const zlib = require('zlib');

const MAX_REDIRECTS = 5;

const blocked = new net.BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(ip, bits, 'ipv4');
// Only global unicast IPv6 (2000::/3) is public; tunnels into IPv4 (6to4, Teredo) are not needed.
const publicV6 = new net.BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
blocked.addSubnet('2001::', 32, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6');
blocked.addSubnet('2001:db8::', 32, 'ipv6');

function isPublicAddress(ip) {
  const family = net.isIP(ip);
  if (family === 4) return !blocked.check(ip, 'ipv4');
  if (family === 6) return publicV6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
  return false;
}

/** dns.lookup that fails when any answer is private: used by the socket itself. */
function publicLookup(host, options, cb) {
  dns.lookup(host, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) return cb(new Error('not a public address'));
    if (options.all) return cb(null, addresses);
    cb(null, addresses[0].address, addresses[0].family);
  });
}

function checkUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('only http(s) addresses');
  if (url.username || url.password) throw new Error('no credentials in addresses');
  // A literal IP address never reaches the lookup above.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !isPublicAddress(host)) throw new Error('not a public address');
  return url;
}

const DECODERS = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress };

function once(url, { signal, headers, maxBytes, lookup }) {
  return new Promise((resolve, reject) => {
    const { get } = url.protocol === 'https:' ? https : http;
    const req = get(url, { lookup, signal, headers: { ...headers, 'accept-encoding': 'gzip, deflate, br' } }, (res) => {
      const { statusCode: status, headers: h } = res;
      if (status >= 300 && status < 400 && h.location) {
        res.destroy();
        return resolve({ redirect: h.location });
      }
      const decoder = DECODERS[String(h['content-encoding'] || '').toLowerCase()]?.();
      const body = decoder ? res.pipe(decoder) : res;
      const chunks = [];
      let size = 0;
      const finish = () => {
        res.destroy();
        decoder?.destroy();
        resolve({ status, body: Buffer.concat(chunks).subarray(0, maxBytes).toString('utf8') });
      };
      body.on('data', (c) => {
        chunks.push(c);
        size += c.length;
        if (size >= maxBytes) finish(); // the title and og:image are at the top: enough
      });
      body.on('end', finish);
      body.on('error', reject);
      if (decoder) res.on('error', reject);
    });
    req.on('error', reject);
  });
}

/** Like fetch(url), for untrusted addresses: { ok, status, url, text() }. Throws when refused. */
async function fetchPublic(raw, { signal, headers = {}, maxBytes = 600_000, lookup = publicLookup } = {}) {
  let url = checkUrl(raw);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const { redirect, status, body } = await once(url, { signal, headers, maxBytes, lookup });
    if (!redirect) return { ok: status >= 200 && status < 300, status, url: url.href, text: async () => body };
    url = checkUrl(new URL(redirect, url).href);
  }
  throw new Error('too many redirects');
}

module.exports = { fetchPublic, isPublicAddress, checkUrl };

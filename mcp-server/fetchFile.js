// Downloads a picture or PDF from an address the model gave (ChatGPT's temporary download_url,
// or any public link). The address is untrusted: only https, only public internet addresses
// (checked at connection time, so a name that resolves to our Docker network is refused), few
// redirects, a size limit and a deadline. Nothing about the person or this server is sent.
const dns = require('dns');
const https = require('https');
const net = require('net');
const { InputError } = require('./lib');

const MAX_BYTES = 15 * 1024 * 1024;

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

/** dns.lookup that fails when any answer is private: used by the socket itself, so no re-resolving. */
function publicLookup(host, options, cb) {
  dns.lookup(host, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) return cb(new InputError('that address is not on the public internet'));
    if (options.all) return cb(null, addresses);
    cb(null, addresses[0].address, addresses[0].family);
  });
}

function checkUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new InputError('that is not a web address');
  }
  if (url.protocol !== 'https:' || url.username || url.password) throw new InputError('only plain https:// addresses');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && !isPublicAddress(host)) throw new InputError('that address is not on the public internet');
  return url;
}

function once(url, signal) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup: publicLookup, signal, headers: { Accept: 'image/*,application/pdf', 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      const { statusCode, headers } = res;
      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        res.destroy();
        return resolve({ redirect: headers.location });
      }
      if (statusCode !== 200) {
        res.destroy();
        return reject(new InputError(`the file's address answered ${statusCode}`));
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_BYTES) {
          res.destroy();
          reject(new InputError('the file is over 15 MB'));
        } else chunks.push(c);
      });
      res.on('end', () => resolve({ body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

async function fetchFile(raw) {
  let url = checkUrl(raw);
  const signal = AbortSignal.timeout(20_000);
  try {
    for (let i = 0; i < 4; i++) {
      const { body, redirect } = await once(url, signal);
      if (body) return body;
      url = checkUrl(new URL(redirect, url).href);
    }
  } catch (err) {
    if (err instanceof InputError) throw err;
    throw new InputError(err.name === 'AbortError' || err.name === 'TimeoutError' ? 'the file took too long to download' : 'could not download the file');
  }
  throw new InputError('too many redirects');
}

module.exports = { fetchFile, isPublicAddress, checkUrl, MAX_BYTES };

// SHARED FILE: identical in every Express server that runs without a login in development
// (sync-server, ai-server, mcp-server, drive-backup, saude/server, event-scout/server, fitness-tracker/server).
//
// "It came from this machine" is not enough to trust a request: any website open in the
// browser can reach 127.0.0.1. By DNS rebinding (its own host name re-pointed at 127.0.0.1) it
// can even read the answers. Such a request still names the website in Host, or in Origin, so
// both must name this machine. An IP address in Host is fine: rebinding needs a name.
const net = require('net');

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const fromLoopback = (req) => LOOPBACK.has(req.socket.remoteAddress || '');

/** host[:port] → is it localhost, *.localhost or a plain IP address? */
function isLocalHost(hostHeader) {
  let host;
  try {
    host = new URL(`http://${hostHeader}`).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  return host === 'localhost' || host.endsWith('.localhost') || net.isIP(host) !== 0;
}

function isLocalOrigin(origin) {
  if (origin === undefined) return true; // same-origin GETs and non-browser tools send none
  try {
    return isLocalHost(new URL(origin).host);
  } catch {
    return false; // "null" and anything else unreadable
  }
}

/** From this machine, and addressed to it by a page (if any) that is on it too. */
const isLocalRequest = (req) => fromLoopback(req) && isLocalHost(req.headers.host || '') && isLocalOrigin(req.headers.origin);

/** Express middleware: refuses a rebinding page. Requests from a proxy or the LAN pass untouched. */
function refuseRebinding(req, res, next) {
  if (fromLoopback(req) && !isLocalHost(req.headers.host || '')) return res.status(403).json({ error: 'host not allowed' });
  next();
}

module.exports = { isLocalRequest, isLocalHost, refuseRebinding };

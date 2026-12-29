// Open Graph image of a page — the same picture any link-preview card shows.
const publicFetch = require('./publicFetch');

const TIMEOUT_MS = 4000;
const MAX_HTML_BYTES = 600_000;

function safeUrl(u) {
  if (typeof u !== 'string' || !u.trim()) return null;
  try {
    const parsed = new URL(u);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

function extractOgImage(html) {
  const match =
    html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["']/i);
  return match ? match[1].replace(/&amp;/g, '&') : null;
}

// Ticket platforms and venue sites often set og:image to their own logo or a
// generic placeholder — that's worse than no image (every card looks alike),
// so those are rejected and the next image source gets a chance.
function isLikelyPlaceholder(url) {
  return /(logo|favicon|placeholder|default[-_]?(image|og|share)?|og[-_]default|share[-_]default|brand|sprite|avatar|icon)[^/]*\.(png|jpe?g|webp|svg|gif)|\.svg(\?|$)/i.test(url);
}

// Named accents too: "p&aacute;gina n&atilde;o encontrada" must read as text
// for the not-found check (see sources/linkCheck.js).
const NAMED = { aacute: 'á', agrave: 'à', acirc: 'â', atilde: 'ã', eacute: 'é', ecirc: 'ê', iacute: 'í', oacute: 'ó', ocirc: 'ô', otilde: 'õ', uacute: 'ú', ccedil: 'ç' };

function decodeEntities(text) {
  return text
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&([a-z]+);/gi, (m, name) => NAMED[name.toLowerCase()] ?? m)
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function metaContent(html, names) {
  const n = names.join('|');
  const match =
    html.match(new RegExp(`<meta[^>]+(?:property|name)=["'](?:${n})["'][^>]+content=["']([^"']*)["']`, 'i')) ||
    html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["'](?:${n})["']`, 'i'));
  return match ? decodeEntities(match[1]).trim() : null;
}

// What the page says it is: og:title and <title> (both, joined — one is often
// just the site name), plus its canonical URL (og:url or <link rel=canonical>).
function extractPageInfo(html) {
  const og = metaContent(html, ['og:title', 'twitter:title']);
  const tag = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = [og, tag ? decodeEntities(tag[1]).trim() : null].filter(Boolean).join(' | ') || null;
  const canonical =
    metaContent(html, ['og:url']) ||
    (html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) || [])[1] ||
    null;
  return { title, canonical };
}

// One fetch → { status, image, title, canonical, finalUrl }, or undefined when
// the page can't be reached at all (timeout, DNS, TLS). An error status still
// returns { status, finalUrl } so the caller can tell a dead link (404/410)
// from a site that only blocks bots (403/429). image is already resolved,
// http(s)-only and placeholder-filtered.
async function fetchPagePreview(pageUrl, { timeoutMs = TIMEOUT_MS } = {}) {
  const url = safeUrl(pageUrl);
  if (!url) return undefined;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await publicFetch.fetchPublic(url, {
      signal: controller.signal,
      maxBytes: MAX_HTML_BYTES,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; EventScout/1.0; link preview)', accept: 'text/html' },
    });
    if (!res.ok) return { status: res.status, finalUrl: res.url || url, image: undefined, title: null, canonical: null };
    const html = (await res.text()).slice(0, MAX_HTML_BYTES);
    const finalUrl = res.url || url;
    const { title, canonical } = extractPageInfo(html);
    let image;
    const raw = extractOgImage(html);
    if (raw) {
      // Relative og:image paths exist in the wild — resolve against the page.
      try {
        const absolute = safeUrl(new URL(raw, finalUrl).href);
        image = absolute && !isLikelyPlaceholder(absolute) ? absolute : undefined;
      } catch {
        image = undefined;
      }
    }
    return { status: res.status, image, title, canonical, finalUrl };
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchOgImage(pageUrl, opts) {
  return (await fetchPagePreview(pageUrl, opts))?.image;
}

module.exports = { extractOgImage, extractPageInfo, fetchPagePreview, fetchOgImage, isLikelyPlaceholder, safeUrl };

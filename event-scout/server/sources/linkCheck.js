// Is an event's link still a real page? Gemini cites pages that are gone (the
// event page was removed, the news article moved) or never existed (a guessed
// slug). Those load as 404/410, as a 200 "Página não encontrada" page, or by
// redirecting to the site's /404 or home page. Each of these means "dead".
//
// When the page can't be judged — a timeout, a bot wall (403, 429, Cloudflare),
// a server error — the link is kept: it may well work in the user's browser.

const DEAD_STATUS = new Set([404, 410]);

const NOT_FOUND_TITLE =
  /(^|[^\w])404([^\w]|$)|not[\s_-]?found|p[áa]gina n[ãa]o (foi )?encontrada|n[ãa]o encontramos|evento n[ãa]o encontrado|p[áa]gina inexistente|conte[úu]do n[ãa]o (est[áa] )?dispon[íi]vel|evento indispon[íi]vel/i;

const NOT_FOUND_PATH = /^\/(404|not[-_]?found|erro[-_]?404|pagina[-_]nao[-_]encontrada)(\.html?)?$/i;

function pathOf(u) {
  try {
    return new URL(u).pathname.replace(/\/+$/, '').toLowerCase();
  } catch {
    return null;
  }
}

// preview: what ogImage.fetchPagePreview returned (undefined = unreachable).
function isDeadPage(url, preview) {
  if (!preview) return false;
  if (DEAD_STATUS.has(preview.status)) return true;
  if (preview.status && (preview.status < 200 || preview.status >= 300)) return false;
  if (preview.title && NOT_FOUND_TITLE.test(preview.title)) return true;
  const asked = pathOf(url);
  const landed = pathOf(preview.finalUrl);
  if (landed && NOT_FOUND_PATH.test(landed)) return true;
  // Asked for a specific page, got sent to the home page: the page is gone.
  if (asked && landed === '') return true;
  return false;
}

module.exports = { isDeadPage, pathOf, NOT_FOUND_TITLE };

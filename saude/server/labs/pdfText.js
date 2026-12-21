'use strict';
// Text layer of a PDF as lines, in the order the PDF draws them (which, for lab reports, keeps
// a test's name, value and reference range together). Pure JS, so it runs the same in Docker.
// A scanned PDF has no text layer: this returns (almost) no lines and the caller falls back.

let pdfjsPromise;
function pdfjs() {
  pdfjsPromise ??= import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

/** Same characters for the same thing: µ (micro) for μ (mu), plain spaces, no soft hyphens. */
function cleanLine(s) {
  return s
    .replace(/μ/g, 'µ')
    .replace(/[   ]/g, ' ')
    .replace(/­/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** @returns {Promise<string[][]>} lines per page */
async function pdfLines(buffer, { maxPages = 40 } = {}) {
  const { getDocument } = await pdfjs();
  const doc = await getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  try {
    const pages = [];
    for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
      const page = await doc.getPage(p);
      const { items } = await page.getTextContent();
      const lines = [];
      let line = '';
      for (const it of items) {
        if (typeof it.str !== 'string') continue;
        line += it.str;
        if (it.hasEOL) {
          lines.push(line);
          line = '';
        }
      }
      if (line) lines.push(line);
      pages.push(lines.map(cleanLine).filter(Boolean));
      page.cleanup();
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

module.exports = { pdfLines, cleanLine };

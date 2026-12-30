// What may be opened from a goal's attachments. Links also arrive from backups, sync and ChatGPT,
// and a file can be anything that was attached.

/** The web address to open, or null: only http(s) ("example.com" becomes https). */
export function linkToOpen(url: string | undefined): string | null {
  const raw = (url ?? '').trim();
  if (!raw) return null;
  for (const candidate of [raw, `https://${raw}`]) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
      if (!/^[\w.-]+:\d/.test(raw)) return null; // a scheme such as javascript:, not "host:8080"
    } catch {
      // no scheme: try again as https
    }
  }
  return null;
}

/** Types the browser only displays. HTML, SVG and XML can run scripts as this site. */
export function opensSafely(mimeType: string): boolean {
  const type = mimeType.toLowerCase().split(';')[0].trim();
  return type === 'application/pdf' || type === 'text/plain' || (/^(image|audio|video)\//.test(type) && type !== 'image/svg+xml');
}

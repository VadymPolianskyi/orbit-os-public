/**
 * Triggers a browser download of `blob` as `filename`.
 *
 * The anchor is attached to the document for the click (Firefox ignores clicks
 * on detached anchors), and the object URL is revoked only after a delay —
 * revoking it synchronously right after `click()` can cancel the download in
 * Safari/Firefox, which start fetching the URL asynchronously.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

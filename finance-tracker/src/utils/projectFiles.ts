// Pictures and PDFs of the big plans: kept by sync-server (/__sync/files/finance), never in
// browser storage or in the synced document.
import { t } from '../i18n';

const BASE = '/__sync/files/finance';
export const ACCEPTED_FILES = 'image/*,application/pdf';
const MAX_SIDE = 2400;
const MAX_BYTES = 15 * 1024 * 1024;

export const fileUrl = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

export interface UploadedFile {
  id: string;
  mime: string;
  size: number;
  name: string;
}

/** Phone photos are made smaller; HEIC and other formats the server refuses become JPEG. */
async function prepare(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(t('proj.file.unreadable', { name: file.name })));
      i.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const kept = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type);
    if (kept && scale === 1 && file.size < 3 * 1024 * 1024) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#fff'; // JPEG has no transparency
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob) throw new Error(t('proj.file.unreadable', { name: file.name }));
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadFile(file: File): Promise<UploadedFile> {
  const body = await prepare(file);
  if (body.size > MAX_BYTES) throw new Error(t('proj.file.tooBig', { name: file.name }));
  let res: Response;
  try {
    res = await fetch(BASE, { method: 'POST', body, headers: { 'Content-Type': body.type || 'application/octet-stream' } });
  } catch {
    throw new Error(t('proj.file.offline'));
  }
  if (res.status === 415) throw new Error(t('proj.file.wrongType', { name: file.name }));
  const saved = (await res.json().catch(() => null)) as UploadedFile | null;
  if (res.status !== 201 || !saved?.id) throw new Error(t('proj.file.failed', { name: file.name }));
  return { ...saved, name: file.name };
}

/** Moves files to the server's trash (30 days). Failing is harmless: nothing shows them anymore. */
export function trashFiles(ids: string[]): void {
  for (const id of ids) void fetch(fileUrl(id), { method: 'DELETE' }).catch(() => undefined);
}

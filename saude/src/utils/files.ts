// Browser-side file prep. Photos are downscaled to ≤ 1024 px JPEG before upload,
// so the AI prompt stays small (token budget) and storage stays light.
import { t } from '../i18n';

export interface UploadFile {
  name: string;
  mime: string;
  base64: string;
}

export function readAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export async function downscaleImage(file: File, max = 1024, quality = 0.85): Promise<UploadFile> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(t('err.readImage')));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', quality));
    return { name: file.name.replace(/\.\w+$/, '') + '.jpg', mime: 'image/jpeg', base64: await readAsBase64(blob) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Documents: PDFs as they are; photos of paper downscaled less aggressively (text must stay legible). */
export async function prepareDocumentFile(file: File): Promise<UploadFile> {
  if (file.type === 'application/pdf') return { name: file.name, mime: file.type, base64: await readAsBase64(file) };
  if (file.type.startsWith('image/')) return downscaleImage(file, 2000, 0.9);
  throw new Error(t('err.unsupportedFile', { name: file.name }));
}

export function downloadUrl(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

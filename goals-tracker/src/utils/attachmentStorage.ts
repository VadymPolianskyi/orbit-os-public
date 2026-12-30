// The files attached to goals: kept on the sync server (sync/serverFiles.ts), where only their
// owner can open them, so they are on every device and in every backup. `Attachment.fileId` says
// which file it is there.
//
// Until 2026-12 they lived in one browser's IndexedDB (attachmentFiles.ts). An attachment with no
// `fileId` is still only there; moveAttachmentsToServer() uploads it when Goals opens in the
// browser that has it. The browser's original stays, until the attachment is deleted.
//
// With sync off (VITE_SYNC=off) everything stays in IndexedDB, as before.
import { devUserOverride, goalsSync, SYNC_ENABLED } from '../sync/appSync';
import { createServerFiles, FileError } from '../sync/serverFiles';
import { deleteAttachmentBlob, getAttachmentBlob, putAttachmentBlob } from './attachmentFiles';
import type { Attachment } from '../types';
import { t } from '../i18n';

export const attachmentServer = createServerFiles('goals', { devUser: devUserOverride() });

export function wording(err: unknown): Error {
  if (err instanceof FileError) return new Error(t(`roadmap.att.err.${err.problem}`));
  return err instanceof Error ? err : new Error(String(err));
}

/** Saves the bytes; what it returns goes into the attachment. */
export async function saveAttachmentFile(id: string, file: Blob): Promise<Pick<Attachment, 'fileId'>> {
  if (!SYNC_ENABLED) {
    await putAttachmentBlob(id, file);
    return {};
  }
  try {
    return { fileId: (await attachmentServer.upload(file)).id };
  } catch (err) {
    throw wording(err);
  }
}

/** undefined: neither the server nor this browser has it. Throws when the server can't be asked. */
export async function readAttachmentFile(a: Pick<Attachment, 'id' | 'fileId' | 'mimeType'>): Promise<Blob | undefined> {
  const here = () => getAttachmentBlob(a.id).catch(() => undefined);
  if (!a.fileId || !SYNC_ENABLED) return here();
  let blob: Blob | undefined;
  try {
    blob = await attachmentServer.read(a.fileId);
  } catch (err) {
    const original = await here(); // offline, in the browser that still has it
    if (original) return original;
    throw wording(err);
  }
  if (!blob) return here();
  // The server only names pictures and PDFs; anything else keeps the type it was attached with.
  return blob.type.startsWith('application/octet-stream') && a.mimeType ? new Blob([blob], { type: a.mimeType }) : blob;
}

/** Best effort: nothing shows the file any more, and the server keeps it 30 days in its trash. */
export async function removeAttachmentFile(a: Pick<Attachment, 'id' | 'fileId'>): Promise<void> {
  await Promise.all([
    deleteAttachmentBlob(a.id).catch(() => undefined),
    a.fileId && SYNC_ENABLED ? attachmentServer.trash(a.fileId).catch(() => undefined) : undefined,
  ]);
}

/** One at a time across tabs (the hub's frame and a tab of its own), so nothing is uploaded twice. */
function alone(work: () => Promise<void>): Promise<void> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  return locks ? locks.request('goals-attachments-move', work) : work();
}

export interface MoveDeps {
  goals: () => { id: string; attachments?: Attachment[] }[];
  setFileId: (goalId: string, attachmentId: string, fileId: string) => boolean;
}

/** Uploads the attachments that only this browser has. One that fails is tried again next time. */
export async function moveAttachmentsToServer({ goals, setFileId }: MoveDeps): Promise<number> {
  const waiting = () =>
    goals().flatMap((g) => (g.attachments ?? []).filter((a) => a.kind === 'file' && !a.fileId).map((a) => ({ goalId: g.id, a })));
  if (!SYNC_ENABLED || waiting().length === 0) return 0;
  let moved = 0;
  await alone(async () => {
    await goalsSync.poll(); // another tab may just have moved them
    const { readOnly, state } = goalsSync.getStatus();
    if (readOnly || (state !== 'synced' && state !== 'saving')) return;
    for (const { goalId, a } of waiting()) {
      try {
        const blob = await getAttachmentBlob(a.id);
        if (!blob) continue; // it's in some other browser
        const { id } = await attachmentServer.upload(blob);
        if (setFileId(goalId, a.id, id)) moved++;
        else void attachmentServer.trash(id).catch(() => undefined); // deleted meanwhile
      } catch (err) {
        console.warn('[goals] attachment not moved yet:', a.id, err);
      }
    }
    if (moved) await goalsSync.flush();
  });
  return moved;
}

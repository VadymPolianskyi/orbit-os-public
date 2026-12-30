import { useRef, useState } from 'react';
import { nanoid } from 'nanoid';
import { Link2, Paperclip, X } from 'lucide-react';
import { useGoalStore } from '../../store/goalStore';
import { SYNC_ENABLED } from '../../sync/appSync';
import { readAttachmentFile, removeAttachmentFile, saveAttachmentFile } from '../../utils/attachmentStorage';
import { linkToOpen, opensSafely } from '../../utils/attachmentOpen';
import type { Attachment } from '../../types';
import { t } from '../../i18n';

interface Props {
  goalId: string;
  attachments: Attachment[];
}

export function AttachmentList({ goalId, attachments }: Props) {
  const addAttachment = useGoalStore((s) => s.addAttachment);
  const removeAttachment = useGoalStore((s) => s.removeAttachment);
  const [linkDraft, setLinkDraft] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const say = (err: unknown) => setError(err instanceof Error ? err.message : String(err));

  function addLink() {
    const url = linkDraft.trim();
    if (!url) return;
    let name = url;
    try {
      name = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      // not a well-formed URL — fall back to the raw text as the display name
    }
    addAttachment(goalId, { id: nanoid(), kind: 'link', url, name, addedAt: new Date().toISOString() });
    setLinkDraft('');
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const id = nanoid();
    setError(null);
    setUploading(true);
    try {
      const saved = await saveAttachmentFile(id, file);
      addAttachment(goalId, {
        id,
        kind: 'file',
        name: file.name,
        mimeType: file.type,
        size: file.size,
        ...saved,
        addedAt: new Date().toISOString(),
      });
    } catch (err) {
      say(err);
    } finally {
      setUploading(false);
    }
  }

  async function handleRemove(a: Attachment) {
    removeAttachment(goalId, a.id);
    if (a.kind === 'file') await removeAttachmentFile(a);
  }

  async function handleOpen(a: Attachment) {
    if (a.kind === 'link') {
      const link = linkToOpen(a.url);
      if (link) window.open(link, '_blank', 'noopener,noreferrer');
      return;
    }
    setError(null);
    let blob: Blob | undefined;
    try {
      blob = await readAttachmentFile(a);
    } catch (err) {
      say(err);
      return;
    }
    if (!blob) {
      setError(t('roadmap.att.elsewhere', { name: a.name }));
      return;
    }
    const url = URL.createObjectURL(blob);
    if (opensSafely(blob.type)) window.open(url, '_blank', 'noopener,noreferrer');
    else {
      // A web page or SVG opened from here would run its scripts as Goals: save it instead.
      const save = document.createElement('a');
      save.href = url;
      save.download = a.name;
      save.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <div>
      <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide mb-1.5">{t('roadmap.att.title')}</h4>
      {attachments.length > 0 && (
        <ul className="space-y-1 mb-2">
          {attachments.map((a) => (
            <li key={a.id} className="flex items-center gap-2 text-sm group">
              {a.kind === 'link' ? (
                <Link2 size={13} className="text-slate-500 dark:text-slate-450 flex-shrink-0" />
              ) : (
                <Paperclip size={13} className="text-slate-500 dark:text-slate-450 flex-shrink-0" />
              )}
              <button onClick={() => handleOpen(a)} className="flex-1 min-w-0 text-left truncate text-violet-600 dark:text-violet-400 hover:underline">
                {a.name}
              </button>
              {SYNC_ENABLED && a.kind === 'file' && !a.fileId && (
                <span className="flex-shrink-0 text-xs text-amber-700 dark:text-amber-400">{t('roadmap.att.oneBrowser')}</span>
              )}
              <button
                onClick={() => handleRemove(a)}
                className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-300 dark:text-slate-600 hover:text-rose-500 transition-colors flex-shrink-0"
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-1.5">
        <input
          value={linkDraft}
          onChange={(e) => setLinkDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addLink()}
          placeholder={t('roadmap.att.linkPh')}
          className="flex-1 text-xs border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
        <button
          type="button"
          onClick={addLink}
          className="text-xs px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors"
        >
          {t('roadmap.att.add')}
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title={t('roadmap.att.upload')}
          disabled={uploading}
          className="flex-shrink-0 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 disabled:opacity-50 transition-colors"
        >
          <Paperclip size={14} />
        </button>
        <input ref={fileInputRef} type="file" onChange={handleFile} className="hidden" />
      </div>
      {uploading && <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{t('roadmap.att.uploading')}</p>}
      {error && <p role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}

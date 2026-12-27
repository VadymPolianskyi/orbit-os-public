import { useRef, useState } from 'react';
import { Check, ExternalLink, FileText, Image as ImageIcon, Link2, List, ListChecks, Loader2, Pencil, Plus, StickyNote, Trash2, X } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { AddButton, Card, Field, FormButtons } from './ui';
import { ghostBtn, iconBtn, input } from './kit';
import { useProjectStore } from '../../store/projectStore';
import { nanoid } from '../../store/nanoid';
import { currentPersonId, personName } from '../../sync/people';
import { ACCEPTED_FILES, fileUrl, trashFiles, uploadFile } from '../../utils/projectFiles';
import { getTodayISO } from '../../utils/dateUtils';
import type { ProjectContent, ProjectFile, ProjectList, ProjectNote } from '../../types/projects';
import { t, locale } from '../../i18n';

interface Props {
  projectId: string;
  /** Unset: the content of the plan itself. */
  stageId?: string;
  content: ProjectContent;
  coverFileId?: string;
}

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
/** A due date, with its year only when it isn't this one (the row is narrow on a phone). */
const dueLabel = (iso: string) =>
  iso.slice(0, 4) === getTodayISO().slice(0, 4) ? new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : dayLabel(iso);
const byLine = (x: { createdAt: string; addedBy?: string }) => [dayLabel(x.createdAt), x.addedBy && personName(x.addedBy)].filter(Boolean).join(' · ');

/** http(s) only: a link typed here ends up in an href. */
function toWebUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null;
  } catch {
    return null;
  }
}

function WithLinks({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s<>"]+)/).map((part, i) =>
        i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline break-all">{part}</a> : part
      )}
    </>
  );
}

export function ContentSections(props: Props) {
  return (
    <>
      <Lists {...props} />
      <Notes {...props} />
      <Files {...props} />
      <Links {...props} />
    </>
  );
}

const useEdit = ({ projectId, stageId }: Props) => {
  const editContent = useProjectStore((s) => s.editContent);
  return (fn: (c: ProjectContent) => Partial<ProjectContent>) => editContent(projectId, stageId, fn);
};

function Lists(props: Props) {
  const edit = useEdit(props);
  const [adding, setAdding] = useState<ProjectList['kind'] | null>(null);
  const [name, setName] = useState('');
  const { lists } = props.content;
  return (
    <Card title={t('proj.lists')} icon={<ListChecks size={16} />} action={
      <div className="flex flex-wrap justify-end gap-x-4">
        <AddButton onClick={() => { setName(''); setAdding('check'); }}><Plus size={13} />{t('proj.list.addCheck')}</AddButton>
        <AddButton onClick={() => { setName(''); setAdding('plain'); }}><Plus size={13} />{t('proj.list.addPlain')}</AddButton>
      </div>
    }>
      {lists.length === 0 && <Empty text={props.stageId ? t('proj.list.empty') : t('proj.list.emptyPlan')} />}
      <div className="space-y-5">{lists.map((l) => <OneList key={l.id} list={l} edit={edit} />)}</div>
      {adding && (
        <Modal title={adding === 'check' ? t('proj.list.addCheck') : t('proj.list.addPlain')} onClose={() => setAdding(null)} size="sm">
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            const row: ProjectList = { id: nanoid(), name: name.trim(), kind: adding, items: [] };
            edit((c) => ({ lists: [...c.lists, row] }));
            setAdding(null);
          }}>
            <Field label={t('proj.name')}><input className={input} value={name} onChange={(e) => setName(e.target.value)} autoFocus required /></Field>
            <FormButtons onCancel={() => setAdding(null)} disabled={!name.trim()} />
          </form>
        </Modal>
      )}
    </Card>
  );
}

function OneList({ list, edit }: { list: ProjectList; edit: ReturnType<typeof useEdit> }) {
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const today = getTodayISO();
  const change = (fn: (l: ProjectList) => ProjectList) => edit((c) => ({ lists: c.lists.map((l) => (l.id === list.id ? fn(l) : l)) }));
  const setItem = (id: string, patch: Partial<ProjectList['items'][number]>) =>
    change((l) => ({ ...l, items: l.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  const done = list.items.filter((i) => i.done).length;
  const check = list.kind === 'check';

  return (
    <div>
      <div className="flex items-center gap-2 mb-1 group">
        <h3 className="text-sm font-medium text-slate-800 dark:text-slate-100">{list.name}</h3>
        {check && list.items.length > 0 && <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{done}/{list.items.length}</span>}
        <button className={`${iconBtn} ml-auto`} aria-label={t('proj.list.delete', { name: list.name })} onClick={() => (list.items.length ? setConfirm(true) : edit((c) => ({ lists: c.lists.filter((l) => l.id !== list.id) })))}><Trash2 size={14} /></button>
      </div>
      <ul>
        {list.items.map((i) => (
          <li key={i.id} className="flex items-start gap-2 py-1 group">
            {check ? (
              <button role="checkbox" aria-checked={!!i.done} aria-label={i.text} onClick={() => setItem(i.id, { done: !i.done || undefined })}
                className={`mt-0.5 w-5 h-5 shrink-0 rounded-md border-2 flex items-center justify-center ${i.done ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                {i.done && <Check size={13} strokeWidth={3} />}
              </button>
            ) : <span className="mt-2 w-1.5 h-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500 mx-1.5" />}
            {editing === i.id ? (
              <ItemEditor text={i.text} due={i.due} withDue={check} onDone={(patch) => { if (patch) setItem(i.id, patch); setEditing(null); }} />
            ) : (
              <>
                <span className={`flex-1 min-w-0 text-sm break-words ${i.done ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-700 dark:text-slate-200'}`}><WithLinks text={i.text} /></span>
                {i.due && <span className={`text-xs whitespace-nowrap mt-0.5 ${!i.done && i.due < today ? 'text-red-600 dark:text-red-400 font-medium' : 'text-slate-500 dark:text-slate-400'}`}>{dueLabel(i.due)}</span>}
                <button className={iconBtn} aria-label={`${t('common.edit')}: ${i.text}`} onClick={() => setEditing(i.id)}><Pencil size={13} /></button>
                <button className={iconBtn} aria-label={`${t('common.delete')}: ${i.text}`} onClick={() => change((l) => ({ ...l, items: l.items.filter((x) => x.id !== i.id) }))}><X size={14} /></button>
              </>
            )}
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap gap-2 mt-1" onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        const row = { id: nanoid(), text: text.trim(), ...(due ? { due } : {}) };
        change((l) => ({ ...l, items: [...l.items, row] }));
        setText('');
        setDue('');
      }}>
        <input className={`${input} flex-1 min-w-40`} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('proj.list.itemPh')} aria-label={t('proj.list.itemPh')} />
        {check && <input type="date" className={`${input} !w-auto`} value={due} onChange={(e) => setDue(e.target.value)} aria-label={t('proj.list.due')} title={t('proj.list.due')} />}
        <button type="submit" className={ghostBtn} disabled={!text.trim()} aria-label={t('proj.list.add')}><Plus size={16} /></button>
      </form>
      {confirm && <ConfirmDialog title={t('proj.list.delete', { name: list.name })} message={t('proj.list.deleteMsg', { count: list.items.length })} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')}
        onCancel={() => setConfirm(false)} onConfirm={() => edit((c) => ({ lists: c.lists.filter((l) => l.id !== list.id) }))} />}
    </div>
  );
}

function ItemEditor({ text, due, withDue, onDone }: { text: string; due?: string; withDue: boolean; onDone: (patch?: { text: string; due?: string }) => void }) {
  const [value, setValue] = useState(text);
  const [day, setDay] = useState(due ?? '');
  return (
    <form className="flex-1 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onDone({ text: value.trim(), due: day || undefined }); }}
      onKeyDown={(e) => e.key === 'Escape' && onDone()}>
      <input className={`${input} flex-1 min-w-40`} value={value} onChange={(e) => setValue(e.target.value)} autoFocus aria-label={t('proj.list.itemPh')} />
      {withDue && <input type="date" className={`${input} !w-auto`} value={day} onChange={(e) => setDay(e.target.value)} aria-label={t('proj.list.due')} />}
      <button type="submit" className={ghostBtn}>{t('common.save')}</button>
    </form>
  );
}

function Notes(props: Props) {
  const edit = useEdit(props);
  const [form, setForm] = useState<Partial<ProjectNote> | null>(null);
  const [gone, setGone] = useState<ProjectNote | null>(null);
  const { notes } = props.content;
  return (
    <Card title={t('proj.notes')} icon={<StickyNote size={16} />} action={<AddButton onClick={() => setForm({})}><Plus size={13} />{t('proj.note.add')}</AddButton>}>
      {notes.length === 0 && <Empty text={t('proj.note.empty')} />}
      <div className="space-y-3">
        {[...notes].reverse().map((n) => (
          <article key={n.id} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                {n.title && <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100 break-words">{n.title}</h3>}
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{byLine(n)}</div>
              </div>
              <button className={iconBtn} aria-label={t('common.edit')} onClick={() => setForm(n)}><Pencil size={13} /></button>
              <button className={iconBtn} aria-label={t('common.delete')} onClick={() => setGone(n)}><Trash2 size={13} /></button>
            </div>
            <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words"><WithLinks text={n.text} /></p>
          </article>
        ))}
      </div>
      {form && (
        <Modal title={form.id ? t('proj.note.edit') : t('proj.note.add')} onClose={() => setForm(null)}>
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            const text = form.text?.trim();
            if (!text) return;
            const row: ProjectNote = {
              id: form.id ?? nanoid(), title: form.title?.trim() || undefined, text,
              createdAt: form.createdAt ?? getTodayISO(), addedBy: form.id ? form.addedBy : currentPersonId() ?? undefined,
            };
            edit((c) => ({ notes: form.id ? c.notes.map((n) => (n.id === form.id ? row : n)) : [...c.notes, row] }));
            setForm(null);
          }}>
            <Field label={t('proj.note.title')}><input className={input} value={form.title ?? ''} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
            <Field label={t('proj.note.text')}><textarea className={input} rows={8} value={form.text ?? ''} onChange={(e) => setForm({ ...form, text: e.target.value })} autoFocus required /></Field>
            <FormButtons onCancel={() => setForm(null)} disabled={!form.text?.trim()} />
          </form>
        </Modal>
      )}
      {gone && <ConfirmDialog title={t('proj.note.delete')} message={gone.title || gone.text.slice(0, 120)} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')}
        onCancel={() => setGone(null)} onConfirm={() => { edit((c) => ({ notes: c.notes.filter((n) => n.id !== gone.id) })); setGone(null); }} />}
    </Card>
  );
}

function Files(props: Props) {
  const edit = useEdit(props);
  const updateProject = useProjectStore((s) => s.updateProject);
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [open, setOpen] = useState<ProjectFile | null>(null);
  const [caption, setCaption] = useState('');
  const [confirm, setConfirm] = useState(false);
  const { files } = props.content;

  async function add(list: File[]) {
    if (!list.length) return;
    setErrors([]);
    setBusy((n) => n + list.length);
    for (const file of list) {
      try {
        const up = await uploadFile(file);
        const row: ProjectFile = { ...up, createdAt: getTodayISO(), addedBy: currentPersonId() ?? undefined };
        edit((c) => ({ files: [...c.files, row] }));
      } catch (err) {
        setErrors((e) => [...e, err instanceof Error ? err.message : String(err)]);
      } finally {
        setBusy((n) => n - 1);
      }
    }
  }

  function saveCaption() {
    if (!open) return;
    const text = caption.trim() || undefined;
    if (text !== open.caption) edit((c) => ({ files: c.files.map((f) => (f.id === open.id ? { ...f, caption: text } : f)) }));
  }
  const show = (f: ProjectFile) => { setOpen(f); setCaption(f.caption ?? ''); };
  const close = () => { saveCaption(); setOpen(null); };

  return (
    <Card title={t('proj.files')} icon={<ImageIcon size={16} />} action={<AddButton onClick={() => picker.current?.click()}><Plus size={13} />{t('proj.file.add')}</AddButton>}>
      <input ref={picker} type="file" accept={ACCEPTED_FILES} multiple hidden onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void add([...e.dataTransfer.files]); }}>
        {files.length === 0 && !busy && <Empty text={t('proj.file.empty')} />}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {files.map((f) => (
            <button key={f.id} onClick={() => show(f)} className="text-left rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-blue-500">
              {f.mime.startsWith('image/')
                ? <img src={fileUrl(f.id)} alt={f.caption || f.name} loading="lazy" className="w-full aspect-[4/3] object-cover bg-slate-100 dark:bg-slate-800" />
                : <span className="w-full aspect-[4/3] flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400"><FileText size={32} /></span>}
              <span className="block px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300 truncate">{f.caption || f.name}</span>
            </button>
          ))}
          {busy > 0 && <span role="status" className="aspect-[4/3] rounded-xl border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400"><Loader2 size={16} className="animate-spin" />{t('proj.file.uploading', { count: busy })}</span>}
        </div>
      </div>
      {errors.map((e, i) => <p key={i} role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">{e}</p>)}
      {open && (
        <Modal title={open.name} onClose={close} size="lg">
          <div className="space-y-4">
            {open.mime.startsWith('image/') && <img src={fileUrl(open.id)} alt={open.caption || open.name} className="w-full max-h-[60vh] object-contain rounded-lg bg-slate-100 dark:bg-slate-800" />}
            <Field label={t('proj.file.caption')}><input className={input} value={caption} onChange={(e) => setCaption(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && close()} /></Field>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400 mr-auto">{byLine(open)}</span>
              <a className={ghostBtn} href={fileUrl(open.id)} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />{t('proj.file.open')}</a>
              {open.mime.startsWith('image/') && (props.coverFileId === open.id
                ? <span className="text-xs text-emerald-600 dark:text-emerald-400 px-3">{t('proj.file.isCover')}</span>
                : <button className={ghostBtn} onClick={() => { updateProject(props.projectId, { coverFileId: open.id }); close(); }}><ImageIcon size={14} />{t('proj.file.makeCover')}</button>)}
              <button className={`${ghostBtn} !text-red-600 dark:!text-red-400`} onClick={() => setConfirm(true)}><Trash2 size={14} />{t('common.delete')}</button>
            </div>
          </div>
        </Modal>
      )}
      {open && confirm && <ConfirmDialog title={t('proj.file.delete')} message={open.caption || open.name} confirmLabel={t('common.delete')} cancelLabel={t('common.cancel')}
        onCancel={() => setConfirm(false)} onConfirm={() => {
          edit((c) => ({ files: c.files.filter((f) => f.id !== open.id) }));
          if (props.coverFileId === open.id) updateProject(props.projectId, { coverFileId: undefined });
          trashFiles([open.id]);
          setConfirm(false);
          setOpen(null);
        }} />}
    </Card>
  );
}

function Links(props: Props) {
  const edit = useEdit(props);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [bad, setBad] = useState(false);
  const { links } = props.content;
  return (
    <Card title={t('proj.links')} icon={<Link2 size={16} />}>
      <ul className="space-y-1 mb-3">
        {links.map((l) => (
          <li key={l.id} className="flex items-center gap-2">
            <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.url} className="flex-1 min-w-0 truncate text-sm text-blue-600 dark:text-blue-400 hover:underline">{l.title}</a>
            <button className={iconBtn} aria-label={`${t('common.delete')}: ${l.title}`} onClick={() => edit((c) => ({ links: c.links.filter((x) => x.id !== l.id) }))}><X size={14} /></button>
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => {
        e.preventDefault();
        const href = toWebUrl(url);
        setBad(!href);
        if (!href) return;
        const row = { id: nanoid(), url: href, title: title.trim() || new URL(href).hostname.replace(/^www\./, '') };
        edit((c) => ({ links: [...c.links, row] }));
        setUrl('');
        setTitle('');
      }}>
        <input className={`${input} flex-1 min-w-40`} inputMode="url" value={url} onChange={(e) => { setUrl(e.target.value); setBad(false); }} placeholder={t('proj.link.urlPh')} aria-label={t('proj.link.urlPh')} aria-invalid={bad} />
        <input className={`${input} flex-1 min-w-32`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('proj.link.titlePh')} aria-label={t('proj.link.titlePh')} />
        <button type="submit" className={ghostBtn} disabled={!url.trim()} aria-label={t('proj.link.add')}><Plus size={16} /></button>
      </form>
      {bad && <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">{t('proj.link.bad')}</p>}
    </Card>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400"><List size={14} className="shrink-0 opacity-50" />{text}</p>;
}

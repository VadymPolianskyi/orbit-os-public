import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus, Unlink } from 'lucide-react';
import { PathFormModal } from './PathFormModal';
import { useGoalStore } from '../../store/goalStore';
import { toast } from '../../store/toastStore';
import type { RoadmapGoal } from '../../hooks/useRoadmapData';
import { t } from '../../i18n';

interface Props {
  goal: RoadmapGoal;
  /** compact: small pill/chip for rows. button: a regular text button for the detail card. */
  variant: 'compact' | 'button';
  onPlaced?: (pathId: string) => void; // after the goal is put on (or moved to) a path
}

const MENU_ROOM = 260; // px the menu needs below its trigger before it opens upward instead

const TRIGGER = {
  addCompact:
    'flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-violet-50 dark:bg-violet-400/10 text-violet-600 dark:text-violet-400 hover:bg-violet-100 hover:dark:bg-violet-400/20 transition-colors',
  chip: 'flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700/50 text-slate-500 dark:text-slate-300 hover:bg-slate-200 hover:dark:bg-slate-700 transition-colors',
  button:
    'flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800 transition-colors',
};

/**
 * "Add to path" selector: pick which path a goal goes on (or move it to another,
 * take it off, or start a new path from here). Shows the current path once placed.
 */
export function PathMenu({ goal, variant, onPlaced }: Props) {
  const storePaths = useGoalStore((s) => s.paths);
  const placeOnPath = useGoalStore((s) => s.placeOnPath);
  const removeFromPath = useGoalStore((s) => s.removeFromPath);
  const paths = useMemo(() => [...storePaths].sort((a, b) => a.order - b.order), [storePaths]);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  // Where the menu goes, in viewport coordinates (it's position: fixed — see below).
  const [anchor, setAnchor] = useState<{ right: number; top?: number; bottom?: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!rootRef.current?.contains(t) && !menuRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const close = () => setOpen(false); // a fixed menu would float away from its trigger
    const onScroll = (e: Event) => !menuRef.current?.contains(e.target as Node) && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const current = paths.find((p) => p.id === goal.pathId);
  const label = current ? `${current.icon ? current.icon + ' ' : ''}${current.name}` : null;
  const triggerClass = variant === 'button' ? TRIGGER.button : current ? TRIGGER.chip : TRIGGER.addCompact;

  return (
    // The row this sits in may itself be clickable — keep clicks here to ourselves.
    <div ref={rootRef} className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        onClick={() => {
          const rect = rootRef.current?.getBoundingClientRect();
          if (rect) {
            // Flip upward when the menu wouldn't fit below the trigger (docks and rows near the bottom).
            const up = window.innerHeight - rect.bottom < MENU_ROOM;
            setAnchor({ right: window.innerWidth - rect.right, ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }) });
          }
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        className={triggerClass}
      >
        {current ? (variant === 'button' ? t('roadmap.path.label', { name: label ?? '' }) : label) : <><Plus size={11} /> {t('roadmap.path.add')}</>}
        <ChevronDown size={variant === 'button' ? 13 : 10} />
      </button>
      {open && anchor && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={anchor}
          className="fixed z-40 min-w-[12rem] max-h-[60vh] overflow-y-auto p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
        >
          {paths.map((p) => (
            <button
              key={p.id}
              role="menuitem"
              onClick={() => {
                if (p.id !== goal.pathId) {
                  placeOnPath(goal.id, p.id);
                  toast(t('roadmap.path.placed', { goal: goal.title, path: p.name }), { tone: 'success' });
                  onPlaced?.(p.id);
                }
                setOpen(false);
              }}
              className="flex items-center gap-2 w-full px-2.5 py-1.5 text-sm text-left rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 hover:dark:bg-slate-800"
            >
              <span className="w-4 text-center">{p.icon}</span>
              <span className="flex-1 truncate">{p.name}</span>
              {p.id === goal.pathId && <Check size={13} className="text-violet-500" />}
            </button>
          ))}
          {paths.length > 0 && <div className="my-1 border-t border-slate-100 dark:border-slate-800" />}
          {current && (
            <button
              role="menuitem"
              onClick={() => {
                removeFromPath(goal.id);
                setOpen(false);
              }}
              className="flex items-center gap-2 w-full px-2.5 py-1.5 text-sm text-left rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-50 hover:dark:bg-amber-400/10"
            >
              <Unlink size={13} className="w-4" /> {t('roadmap.path.remove')}
            </button>
          )}
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setCreating(true);
            }}
            className="flex items-center gap-2 w-full px-2.5 py-1.5 text-sm text-left rounded-lg text-violet-600 dark:text-violet-400 hover:bg-violet-50 hover:dark:bg-violet-400/10"
          >
            <Plus size={13} className="w-4" /> {t('roadmap.path.new')}
          </button>
        </div>,
        document.body
      )}
      {creating && <PathFormModal onClose={() => setCreating(false)} onSaved={(id) => {
            placeOnPath(goal.id, id);
            onPlaced?.(id);
          }}
        />}
    </div>
  );
}

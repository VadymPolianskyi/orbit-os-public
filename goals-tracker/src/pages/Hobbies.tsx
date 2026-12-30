import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, Compass, Heart, Kanban, LayoutGrid, LockOpen, Plus, Sparkles, Wallet } from 'lucide-react';
import { useHobbyStore } from '../store/hobbyStore';
import { toast } from '../store/toastStore';
import { todayKey } from '../utils/habitStats';
import { HOBBY_STATUSES, openBlockers } from '../utils/hobbies';
import { BalanceCard } from '../components/hobbies/BalanceCard';
import { HobbyCard } from '../components/hobbies/HobbyCard';
import { HobbyDetailsModal } from '../components/hobbies/HobbyDetailsModal';
import { HobbyFormModal } from '../components/hobbies/HobbyFormModal';
import { CostsView } from '../components/hobbies/CostsView';
import { PlanBoard } from '../components/hobbies/PlanBoard';
import { QuickAdd } from '../components/hobbies/QuickAdd';
import { WeekPlan } from '../components/hobbies/WeekPlan';
import { WhatNext } from '../components/hobbies/WhatNext';
import { Modal } from '../components/shared/Modal';
import { CARD, PRIMARY, SECONDARY } from '../components/hobbies/ui';
import type { Hobby } from '../types';
import { t } from '../i18n';

type View = 'mine' | 'plan' | 'week' | 'next' | 'costs';
const VIEWS = [
  ['mine', LayoutGrid],
  ['plan', Kanban],
  ['week', CalendarDays],
  ['next', Compass],
  ['costs', Wallet],
] as const;

type Dialog = { kind: 'add' } | { kind: 'several' } | { kind: 'details' | 'edit'; id: string } | null;

export function Hobbies() {
  const hobbies = useHobbyStore((s) => s.hobbies);
  const logSession = useHobbyStore((s) => s.logSession);
  const deleteSession = useHobbyStore((s) => s.deleteSession);
  const [view, setView] = useState<View>('mine');
  const [ownDialog, setOwnDialog] = useState<Dialog>(null);
  // The search palette and a goal's hobby badge open one hobby by its id, in the router's state.
  const navigate = useNavigate();
  const askedFor = (useLocation().state as { hobbyId?: string } | null)?.hobbyId;
  const dialog: Dialog = askedFor ? { kind: 'details', id: askedFor } : ownDialog;
  function setDialog(next: Dialog) {
    if (askedFor) navigate('/hobbies', { replace: true, state: null });
    setOwnDialog(next);
  }
  const [onlyTogether, setOnlyTogether] = useState(false);
  const [onlyReady, setOnlyReady] = useState(false);
  // Tapping hobbies in on the empty page must not swap the page away after the first tap.
  const [picking, setStarting] = useState(hobbies.length === 0);
  const starting = picking || hobbies.length === 0;

  const active = hobbies.filter((h) => h.status === 'active');
  const shown = hobbies.filter((h) => (!onlyTogether || h.together !== 'no') && (!onlyReady || openBlockers(h).length === 0));
  const selected = dialog && 'id' in dialog ? hobbies.find((h) => h.id === dialog.id) : undefined;

  const open = (h: Hobby) => setDialog({ kind: 'details', id: h.id });

  function did(h: Hobby) {
    const id = logSession(h.id, todayKey(), h.rhythm.minutes);
    toast(t('hobbies.logged', { name: h.name }), { tone: 'success', action: { label: t('shared.undo'), onClick: () => deleteSession(id) } });
  }

  const filter = (on: boolean) =>
    `flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
      on
        ? 'border-violet-500 bg-violet-50 dark:bg-violet-400/15 text-violet-700 dark:text-violet-300'
        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-300'
    }`;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="sr-only md:not-sr-only text-2xl font-bold text-slate-800 dark:text-slate-100">{t('hobbies.title')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{t('hobbies.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!starting && (
            <button onClick={() => setDialog({ kind: 'several' })} className={`${SECONDARY} px-3 py-2`}>
              <Sparkles size={14} /> {t('hobbies.addSeveral')}
            </button>
          )}
          <button onClick={() => setDialog({ kind: 'add' })} className={`${PRIMARY} px-3 py-2`}>
            <Plus size={14} /> {t('hobbies.add')}
          </button>
        </div>
      </div>

      {starting ? (
        <section className={`${CARD} p-5 sm:p-6 space-y-5`}>
          <div>
            <h2 className="font-semibold text-slate-800 dark:text-slate-100">{t('hobbies.emptyTitle')}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t('hobbies.emptyText')}</p>
          </div>
          <QuickAdd />
          {hobbies.length > 0 && (
            <button onClick={() => setStarting(false)} className={`${PRIMARY} w-full sm:w-auto px-6 py-2.5`}>
              {t('hobbies.quick.done')}
            </button>
          )}
        </section>
      ) : (
        <>
          <div role="group" aria-label={t('hobbies.title')} className="flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 sm:w-fit overflow-x-auto">
            {VIEWS.map(([value, Icon]) => (
              <button
                key={value}
                onClick={() => setView(value)}
                aria-pressed={view === value}
                className={`flex-auto sm:flex-none shrink-0 flex items-center justify-center gap-1.5 px-2 sm:px-4 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                  view === value ? 'bg-white dark:bg-slate-700 text-violet-700 dark:text-violet-300' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon size={14} className="hidden sm:block" /> {t(`hobbies.view.${value}`)}
              </button>
            ))}
          </div>

          {view === 'mine' && (
            <>
              <BalanceCard active={active} />
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setOnlyTogether(!onlyTogether)} aria-pressed={onlyTogether} className={filter(onlyTogether)}>
                  <Heart size={13} /> {t('hobbies.filterTogether')}
                </button>
                <button onClick={() => setOnlyReady(!onlyReady)} aria-pressed={onlyReady} className={filter(onlyReady)}>
                  <LockOpen size={13} /> {t('hobbies.filterReady')}
                </button>
              </div>
              {shown.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-300">{t('hobbies.noneMatch')}</p>}
              {([...HOBBY_STATUSES, 'later'] as const).map((status) => {
                const group = shown.filter((h) => (status === 'later' ? h.later : h.status === status && !h.later));
                if (group.length === 0) return null;
                return (
                  <section key={status}>
                    <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
                      {status === 'later' ? t('hobbies.stage.later') : t(`hobbies.status.${status}`)} <span className="font-normal text-slate-500 dark:text-slate-450">{group.length}</span>
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {group.map((h) => (
                        <HobbyCard key={h.id} hobby={h} onOpen={() => open(h)} onDid={() => did(h)} />
                      ))}
                    </div>
                  </section>
                );
              })}
            </>
          )}
          {view === 'next' && <WhatNext onOpen={open} />}
          {view === 'plan' && <PlanBoard onOpen={open} />}
          {view === 'week' && <WeekPlan />}
          {view === 'costs' && <CostsView onOpen={open} />}
        </>
      )}

      {dialog?.kind === 'add' && (
        <HobbyFormModal
          onClose={() => {
            setDialog(null);
            if (useHobbyStore.getState().hobbies.length > 0) setStarting(false);
          }}
        />
      )}
      {dialog?.kind === 'several' && (
        <Modal
          title={t('hobbies.quick.title')}
          onClose={() => setDialog(null)}
          footer={
            <button onClick={() => setDialog(null)} className={`${PRIMARY} w-full py-2.5`}>
              {t('hobbies.quick.done')}
            </button>
          }
        >
          <QuickAdd />
        </Modal>
      )}
      {dialog?.kind === 'details' && selected && (
        <HobbyDetailsModal
          hobby={selected}
          onClose={() => setDialog(null)}
          onEdit={() => setDialog({ kind: 'edit', id: selected.id })}
          onDid={() => did(selected)}
        />
      )}
      {dialog?.kind === 'edit' && selected && <HobbyFormModal hobby={selected} onClose={() => setDialog({ kind: 'details', id: selected.id })} />}
    </div>
  );
}

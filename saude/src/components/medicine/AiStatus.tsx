import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Sparkles, AlertTriangle, RotateCw, ClipboardCheck } from 'lucide-react';
import type { Medicine } from '../../types';
import { useT } from '../../i18n';
import { useCabinet } from '../../store/cabinetStore';
import { toastError } from '../../store/toastStore';
import { Chip } from '../shared/ui';
import { Confirm } from '../shared/Sheet';

/** Compact AI state chip for lists. */
export function AiChip({ med }: { med: Medicine }) {
  const { t } = useT();
  if (med.aiState === 'running') return <Chip tone="violet" icon={<Loader2 size={11} className="animate-spin" />}>{t(med.info ? 'det.refreshing' : 'st.running')}</Chip>;
  if (med.aiState === 'queued') return <Chip tone="violet" icon={<Sparkles size={11} />}>{t('st.queued')}</Chip>;
  if (med.proposal) return <Chip tone="amber" icon={<ClipboardCheck size={11} />}>{t('st.review')}</Chip>;
  if (med.status === 'needs-review') return <Chip tone="amber" icon={<ClipboardCheck size={11} />}>{t('st.review')}</Chip>;
  if (med.status === 'failed') return <Chip tone="red" icon={<AlertTriangle size={11} />}>{t('st.failed')}</Chip>;
  if (med.status === 'none') return <Chip>{t('st.none')}</Chip>;
  return null;
}

/**
 * "Get info" / "Retry" / "Refresh info". A refresh of existing info asks first
 * (it spends ~2 AI calls) and is disabled while a request is in flight.
 */
export function ClassifyButton({ med, className = '' }: { med: Medicine; className?: string }) {
  const { t } = useT();
  const mutate = useCabinet((s) => s.mutate);
  const [ask, setAsk] = useState(false);
  const busy = Boolean(med.aiState);
  const run = () => mutate('POST', `/medicines/${med.id}/classify`).catch(toastError);
  const label = busy ? t(med.aiState === 'running' ? 'det.refreshing' : 'st.queued') : med.info ? t('det.refresh') : med.status === 'failed' ? t('st.retry') : t('st.getInfo');
  return (
    <>
      <button
        disabled={busy}
        onClick={() => (med.info ? setAsk(true) : run())}
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border border-violet-200 dark:border-violet-500/30 text-violet-700 dark:text-violet-300 bg-violet-50/60 dark:bg-violet-500/10 hover:bg-violet-100 hover:dark:bg-violet-500/20 transition disabled:opacity-60 ${className}`}
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : med.info ? <RotateCw size={15} /> : <Sparkles size={15} />}
        {label}
      </button>
      <Confirm
        open={ask}
        onClose={() => setAsk(false)}
        onConfirm={run}
        title={t('det.refreshAsk', { m: med.name })}
        body={
          <>
            <p>{t('det.refreshCost')}</p>
            {med.status === 'verified' && <p>{t('det.refreshKeep')}</p>}
          </>
        }
        confirmLabel={t('det.refresh')}
        cancelLabel={t('common.cancel')}
      />
    </>
  );
}

/** Banner for a medicine whose info is missing, failed, or waiting for review. */
export function AiBanner({ med }: { med: Medicine }) {
  const { t } = useT();
  const ai = useCabinet((s) => s.ai);
  if (med.aiState && ai && !ai.hasKey) {
    return <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">{t('st.noKey')}</div>;
  }
  if (med.proposal) {
    return (
      <Link to={`/remedio/${med.id}/revisar`} className="flex items-center gap-3 rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200 hover:bg-amber-100 hover:dark:bg-amber-500/15">
        <ClipboardCheck size={18} /> <span className="flex-1">{t('det.proposal')}</span> <span className="font-semibold">{t('st.review')} →</span>
      </Link>
    );
  }
  if (med.status === 'needs-review') {
    return (
      <Link to={`/remedio/${med.id}/revisar`} className="flex items-center gap-3 rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200 hover:bg-amber-100 hover:dark:bg-amber-500/15">
        <ClipboardCheck size={18} /> <span className="flex-1">{t('rev.hint')}</span> <span className="font-semibold">{t('st.review')} →</span>
      </Link>
    );
  }
  if (med.status === 'failed') {
    return (
      <div className="rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-4 text-sm text-red-800 dark:text-red-200 space-y-3">
        <div className="flex items-start gap-2">
          <AlertTriangle size={17} className="mt-0.5 flex-shrink-0" />
          <div>
            <div className="font-semibold">{t('st.failed')}</div>
            <div>{med.statusReason}</div>
            <div className="mt-1 opacity-80">{t('st.addPhoto')}</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <ClassifyButton med={med} />
          <Link to={`/remedio/${med.id}/revisar`} className="inline-flex items-center px-3 py-2 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900">
            {t('st.fillManual')}
          </Link>
        </div>
      </div>
    );
  }
  if (med.aiError) {
    return <div className="rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-3 text-sm text-red-800 dark:text-red-200">{t('det.aiError', { e: med.aiError.message })}</div>;
  }
  return null;
}

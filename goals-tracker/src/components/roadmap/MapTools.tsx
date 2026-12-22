import { Sparkles, Undo2 } from 'lucide-react';
import { mapToolButton } from './mapToolButton';
import { t } from '../../i18n';

/** "Tidy up" (line up what was dragged) and, once something was dragged, "Reset layout" (forget it). */
export function LayoutTools({ onTidy, onReset, canReset }: { onTidy: () => void; onReset: () => void; canReset: boolean }) {
  return (
    <>
      <button onClick={onTidy} title={t('roadmap.tidy.title')} className={mapToolButton}>
        <Sparkles size={14} className="text-violet-500" /> {t('roadmap.tidy.button')}
      </button>
      {canReset && (
        <button onClick={onReset} title={t('roadmap.resetBubbles')} aria-label={t('roadmap.resetLayout')} className={mapToolButton}>
          <Undo2 size={14} /> <span className="hidden sm:inline">{t('roadmap.resetLayout')}</span>
        </button>
      )}
    </>
  );
}

/** The thin lines that appear while a node is dragged level with another one. */
export function AlignmentGuides({ x, y }: { x: number | null; y: number | null }) {
  return (
    <>
      {x !== null && <div aria-hidden className="absolute inset-y-0 border-l border-dashed border-violet-400 pointer-events-none" style={{ left: x }} />}
      {y !== null && <div aria-hidden className="absolute inset-x-0 border-t border-dashed border-violet-400 pointer-events-none" style={{ top: y }} />}
    </>
  );
}

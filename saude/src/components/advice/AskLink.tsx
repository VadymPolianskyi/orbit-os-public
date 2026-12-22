import { Link } from 'react-router-dom';
import { ChevronRight, MessageCircleQuestion } from 'lucide-react';
import { useT } from '../../i18n';
import { card } from '../shared/styles';

/** The way in from the Feel page. */
export function AskLink() {
  const { t } = useT();
  return (
    <Link to="/perguntar" className={`${card} mt-3 flex items-center gap-3 px-4 py-3 hover:border-teal-300 hover:dark:border-teal-500/40 transition`}>
      <MessageCircleQuestion size={20} className="text-teal-600 dark:text-teal-400 flex-shrink-0" />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{t('ask.link')}</span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{t('ask.linkHint')}</span>
      </span>
      <ChevronRight size={16} className="text-slate-300 dark:text-slate-600" />
    </Link>
  );
}

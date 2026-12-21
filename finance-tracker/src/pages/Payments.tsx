import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreditCard as CardIcon, SplitSquareHorizontal, Repeat, PiggyBank, CalendarCheck } from 'lucide-react';
import { CardsTab } from '../components/payments/CardsTab';
import { InstallmentsTab } from '../components/payments/InstallmentsTab';
import { RecurringTab } from '../components/payments/RecurringTab';
import { CaixinhasTab } from '../components/caixinhas/CaixinhasTab';
import { t } from '../i18n';

const TABS = [
  { id: 'cards', label: 'bpay.tabCards', icon: CardIcon },
  { id: 'installments', label: 'bpay.tabInstallments', icon: SplitSquareHorizontal },
  { id: 'recurring', label: 'plan.tabMonthly', icon: Repeat },
  { id: 'oneTime', label: 'plan.tabOneTime', icon: CalendarCheck },
  { id: 'caixinhas', label: 'bpay.tabCaixinhas', icon: PiggyBank },
] as const;

type TabId = (typeof TABS)[number]['id'];

/**
 * Everything that comes back every month, in one place: card faturas, the
 * installments feeding them, and the recurring templates. These were three
 * separate nav items that you had to cross-reference by hand — a parcelamento
 * charged to a card only made sense next to that card's fatura.
 *
 * The subtab lives in the query string so the hub's route memory
 * (`orbit:route`) and the browser's own back button restore the one you were
 * on, instead of always dropping you back on Cartões.
 */
export function Payments() {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('tab');
  const active: TabId = TABS.some((tab) => tab.id === fromUrl) ? (fromUrl as TabId) : 'cards';
  const [year] = useState(() => new Date().getFullYear());

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('bpay.title')}</h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">
          {t('bpay.subtitle')}
        </p>
      </div>

      <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-x-auto max-w-full w-fit mb-6">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setParams(id === 'cards' ? {} : { tab: id }, { replace: true })}
            className={`flex items-center gap-1.5 px-3 sm:px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
              active === id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'
            }`}
          >
            <Icon size={13} />
            {t(label)}
          </button>
        ))}
      </div>

      {active === 'cards' && <CardsTab year={year} />}
      {active === 'installments' && <InstallmentsTab />}
      {active === 'recurring' && <RecurringTab mode="monthly" />}
      {active === 'oneTime' && <RecurringTab mode="oneTime" />}
      {active === 'caixinhas' && <CaixinhasTab />}
    </div>
  );
}

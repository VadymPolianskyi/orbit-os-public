import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import { useTemplateStore } from '../../store/templateStore';
import { useCategoryStore } from '../../store/categoryStore';
import { TemplateForm } from '../templates/TemplateForm';
import { TemplateCard } from '../templates/TemplateCard';
import { DeleteTemplateDialog } from '../templates/DeleteTemplateDialog';
import { EmptyState } from '../shared/EmptyState';
import { FloatingActions } from '../shared/FloatingActions';
import { formatBRL } from '../../utils/formatters';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { isDebtCategory, isOneTimeTemplate, templateYearlyCost } from '../../selectors/recurringDebtSelectors';
import type { SpendingTemplate } from '../../types';
import { t } from '../../i18n';

/** `monthly`: what comes back every month. `oneTime`: payments made once or a few times (IPVA, cotas). */
export function RecurringTab({ mode = 'monthly' }: { mode?: 'monthly' | 'oneTime' }) {
  const { templates: allTemplates, addTemplate, updateTemplate } = useTemplateStore();
  const templates = allTemplates.filter((tpl) => isOneTimeTemplate(tpl) === (mode === 'oneTime'));
  const { categories } = useCategoryStore();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<SpendingTemplate | undefined>();
  const [pendingDelete, setPendingDelete] = useState<SpendingTemplate | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const { year: cy } = getCurrentYearMonth();
  const [year, setYear] = useState(cy);

  function toggleCollapse(catId: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return next;
    });
  }

  /** What this set of templates bills across the whole of `year`. */
  const yearlyCostOf = (items: SpendingTemplate[]) => items.reduce((s2, t) => s2 + templateYearlyCost(t, year), 0);

  // Build groups in category order. Debt payments (Terreno, a loan…) live on
  // the Dívidas page instead, next to how much of the debt is already gone.
  const allGroups = categories
    .map((cat) => ({ cat, items: templates.filter((tpl) => tpl.categoryId === cat.id) }))
    .filter((g) => g.items.length > 0);
  const groups = allGroups.filter((g) => !isDebtCategory(g.cat));
  const debtTemplateCount = allGroups.filter((g) => isDebtCategory(g.cat)).reduce((n, g) => n + g.items.length, 0);
  // "Assinaturas" is its own section because it's the spending you'd actually
  // cancel: a dozen small renewals read very differently from rent and
  // condomínio, which are fixed and not up for debate.
  const isSubscription = (name: string) => /assinatura|subscri/i.test(name);
  // In one-time mode a payment only shows in the years it is made.
  const inYear = (tpl: SpendingTemplate) => mode === 'monthly' || tpl.recurringYears.length === 0 || tpl.recurringYears.includes(year);
  const yearGroups = groups.map((g) => ({ ...g, items: g.items.filter(inYear) })).filter((g) => g.items.length > 0);
  const SECTIONS = mode === 'oneTime'
    ? [{ title: t('plan.oneTimeTitle', { year }), hint: t('plan.oneTimeHint'), groups: yearGroups }]
    : [
        { title: t('bpay.fixedBills'), hint: t('bpay.fixedHint'), groups: groups.filter((g) => !isSubscription(g.cat.name)) },
        { title: t('bpay.subscriptions'), hint: t('bpay.subsHint'), groups: groups.filter((g) => isSubscription(g.cat.name)) },
      ];

  const knownCatIds = new Set(categories.map((c) => c.id));
  const orphans = templates.filter((tpl) => !knownCatIds.has(tpl.categoryId));

  const renderTemplate = (tpl: SpendingTemplate) => (
    <TemplateCard
      key={tpl.id}
      template={tpl}
      year={year}
      onEdit={(x) => { setEditing(x); setShowForm(true); }}
      onDelete={setPendingDelete}
    />
  );

  return (
    <div>
      <div className="flex items-center justify-end mb-4">
        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1">
          <button onClick={() => setYear((y) => y - 1)} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
            <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
          </button>
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200 min-w-[40px] text-center">{year}</span>
          <button onClick={() => setYear((y) => y + 1)} className="p-1 hover:bg-slate-100 hover:dark:bg-slate-800 rounded-lg transition-colors">
            <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
          </button>
        </div>
      </div>

      {templates.length === 0 ? (
        <EmptyState
          icon="🔁"
          title={mode === 'oneTime' ? t('plan.noOneTime') : t('bpay.noRecurring')}
          description={mode === 'oneTime' ? t('plan.noOneTimeDesc') : t('bpay.noRecurringDesc')}
          action={
            <button
              onClick={() => setShowForm(true)}
              className="mt-2 flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
            >
              <Plus size={15} />
              {mode === 'oneTime' ? t('plan.newOneTime') : t('bpay.newRecurring')}
            </button>
          }
        />
      ) : (
        <div className="space-y-5">
          {SECTIONS.map(({ title, hint, groups: sectionGroups }) => sectionGroups.length === 0 ? null : (
            <div key={title}>
              <div className="flex items-baseline gap-2 mb-2">
                <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</h2>
                <span className="text-xs text-slate-400 dark:text-slate-500">{hint}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400 ml-auto tabular-nums">
                  {t('bpay.perYear', { amount: formatBRL(sectionGroups.reduce((s2, g) => s2 + yearlyCostOf(g.items), 0)) })}
                </span>
              </div>
              <div className="space-y-3">
          {sectionGroups.map(({ cat, items }) => {
            const isCollapsed = collapsed.has(cat.id);
            const groupYearlyCost = yearlyCostOf(items);

            return (
              <div key={cat.id} className="border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
                {/* Category header */}
                <button
                  onClick={() => toggleCollapse(cat.id)}
                  className="w-full flex items-center justify-between px-5 py-3 transition-colors hover:bg-slate-50 hover:dark:bg-slate-800/50"
                  style={{ backgroundColor: cat.color + '08' }}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{cat.icon}</span>
                    <span className="text-sm font-semibold" style={{ color: cat.color }}>{cat.name}</span>
                    <span className="text-xs text-slate-400 dark:text-slate-500">{t('bpay.recurringCount', { count: items.length })}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-200">{formatBRL(groupYearlyCost)}</span>{t('bpay.perYearSuffix')}
                    </span>
                    {isCollapsed
                      ? <ChevronDown size={14} className="text-slate-400 dark:text-slate-500" />
                      : <ChevronUp size={14} className="text-slate-400 dark:text-slate-500" />
                    }
                  </div>
                </button>

                {/* Templates in this group */}
                {!isCollapsed && (
                  <div className="px-3 py-2 space-y-1.5 bg-slate-50/30 dark:bg-slate-800/30">
                    {items.map(renderTemplate)}
                  </div>
                )}
              </div>
            );
          })}
              </div>
            </div>
          ))}

          {mode === 'oneTime' && yearGroups.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('plan.noneInYear', { year })}</p>
          )}
          {mode === 'monthly' && debtTemplateCount > 0 && (
            <Link
              to="/debts"
              className="flex items-center justify-between gap-3 px-5 py-3 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-sm text-slate-500 dark:text-slate-400 hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
            >
              <span>
                {t('bpay.debtRecurring', { count: debtTemplateCount })}{' '}
                <span className="font-medium text-slate-700 dark:text-slate-200">{t('bpay.debts')}</span>
              </span>
              <ArrowRight size={14} />
            </Link>
          )}

          {/* Orphan templates (category deleted) */}
          {orphans.length > 0 && (
            <div className="space-y-1.5">
              {orphans.map(renderTemplate)}
            </div>
          )}
        </div>
      )}

      {pendingDelete && <DeleteTemplateDialog template={pendingDelete} onClose={() => setPendingDelete(null)} />}

      {showForm && (
        <TemplateForm
          template={editing}
          defaultOneTime={mode === 'oneTime'}
          onSave={(data) => {
            if (editing) updateTemplate(editing.id, data);
            else addTemplate(data);
          }}
          onClose={() => { setShowForm(false); setEditing(undefined); }}
        />
      )}
      <FloatingActions
        actions={[{ label: mode === 'oneTime' ? t('plan.newOneTime') : t('bpay.newRecurring'), icon: <Plus size={15} />, primary: true, onClick: () => { setEditing(undefined); setShowForm(true); } }]}
      />

    </div>
  );
}

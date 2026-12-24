import type { Category, MonthConfig, MonthlyEntry, MonthlySaving, SavingGoal, Subcategory } from '../types';
import { monthResto } from '../selectors/monthSelectors';
import { monthNameFull } from './formatters';
import { downloadBlob } from './downloadBlob';
import { t, locale } from '../i18n';
import { isWalletReturn } from '../selectors/walletSelectors';

export interface ReportMonth {
  year: number;
  month: number;
}

function csvNumber(centavos: number): string {
  return (centavos / 100).toFixed(2).replace('.', ',');
}

function csvField(value: string | number): string {
  const s = String(value);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvRow(fields: (string | number)[]): string {
  return fields.map(csvField).join(';');
}

function monthKey(year: number, month: number): string {
  return `${year}-${month}`;
}

// Mirrors the icon conventions used across the app (Budget/Categories pages)
// for marking where an entry came from.
function entryTypeLabel(e: MonthlyEntry): string {
  if (e.refundOf) return t('refund.one');
  if (isWalletReturn(e)) return t('wallet.returnOne');
  if (e.isQuickExpense) return t('breport.typeQuick');
  if (e.linkedCreditCardId) return t('breport.typeBill');
  if (e.creditCardId) return t('breport.typeCard');
  if (e.isTaxPrediction) return t('breport.typeTax');
  if (e.installmentPlanId) return t('breport.typeInstallment');
  if (e.templateId) return t('breport.typeRecurring');
  return t('breport.typePlanned');
}

function entryStatusLabel(e: MonthlyEntry): string {
  if (e.isPaid) return t('breport.paid');
  if (e.actualAmount) return t('breport.partial');
  return t('breport.open');
}

export interface ReportData {
  months: ReportMonth[];
  entries: MonthlyEntry[];
  monthConfigs: MonthConfig[];
  monthlySavings: MonthlySaving[];
  categories: Category[];
  subcategories: Subcategory[];
  goals: SavingGoal[];
  /** Caixinhas de fatura per month (`caixinhaFlowByMonth().net`); omitted = none. */
  caixinhaNet?: (year: number, month: number) => number;
}

export function generateReportCSV(data: ReportData): string {
  const { months, entries, monthConfigs, monthlySavings, categories, subcategories, goals } = data;
  const caixinhaNet = data.caixinhaNet ?? (() => 0);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '—';
  const subName = (id?: string) => (id ? subcategories.find((s) => s.id === id)?.name : undefined) ?? '';
  const goalName = (id: string) => goals.find((g) => g.id === id)?.name ?? '—';
  const monthSet = new Set(months.map(({ year, month }) => monthKey(year, month)));

  const first = months[0];
  const last = months[months.length - 1];
  const periodLabel =
    months.length === 1
      ? `${monthNameFull(first.month)}/${first.year}`
      : t('breport.periodRange', { from: `${monthNameFull(first.month)}/${first.year}`, to: `${monthNameFull(last.month)}/${last.year}` });

  const lines: string[] = [];
  lines.push(csvRow([t('breport.title', { period: periodLabel })]));
  lines.push(csvRow([t('breport.generated', { when: new Date().toLocaleString(locale()) })]));
  lines.push('');

  // Resumo mensal
  lines.push(csvRow([t('breport.summary')]));
  lines.push(
    csvRow([
      t('breport.month'),
      t('breport.plannedSalary'),
      t('breport.receivedSalary'),
      t('breport.plannedSpending'),
      t('breport.paidSpending'),
      t('breport.quick'),
      t('breport.plannedSavings'),
      t('breport.paidSavings'),
      t('breport.caixinhasNet'),
      t('breport.resto'),
    ])
  );
  const totals = {
    plannedSalary: 0,
    actualSalary: 0,
    planned: 0,
    paid: 0,
    quickSpent: 0,
    plannedSavings: 0,
    paidSavings: 0,
    caixinhaNet: 0,
    resto: 0,
  };
  for (const { year, month } of months) {
    const monthEntries = entries.filter((e) => e.year === year && e.month === month);
    const config = monthConfigs.find((c) => c.year === year && c.month === month);
    const savings = monthlySavings.filter((s) => s.year === year && s.month === month);
    const r = monthResto(config, monthEntries, savings, caixinhaNet(year, month));
    lines.push(
      csvRow([
        `${monthNameFull(month)}/${year}`,
        csvNumber(r.plannedSalary),
        csvNumber(r.actualSalary ?? 0),
        csvNumber(r.planned),
        csvNumber(r.paid),
        csvNumber(r.quickSpent),
        csvNumber(r.plannedSavings),
        csvNumber(r.paidSavings),
        csvNumber(r.caixinhaNet),
        csvNumber(r.resto),
      ])
    );
    totals.plannedSalary += r.plannedSalary;
    totals.actualSalary += r.actualSalary ?? 0;
    totals.planned += r.planned;
    totals.paid += r.paid;
    totals.quickSpent += r.quickSpent;
    totals.plannedSavings += r.plannedSavings;
    totals.paidSavings += r.paidSavings;
    totals.caixinhaNet += r.caixinhaNet;
    totals.resto += r.resto;
  }
  lines.push(
    csvRow([
      t('breport.total'),
      csvNumber(totals.plannedSalary),
      csvNumber(totals.actualSalary),
      csvNumber(totals.planned),
      csvNumber(totals.paid),
      csvNumber(totals.quickSpent),
      csvNumber(totals.plannedSavings),
      csvNumber(totals.paidSavings),
      csvNumber(totals.caixinhaNet),
      csvNumber(totals.resto),
    ])
  );
  lines.push('');

  // Gastos detalhados
  const periodEntries = entries
    .filter((e) => monthSet.has(monthKey(e.year, e.month)))
    .sort((a, b) => a.year - b.year || a.month - b.month || (a.dueDayOfMonth ?? 99) - (b.dueDayOfMonth ?? 99));

  lines.push(csvRow([t('breport.detail')]));
  lines.push(csvRow([t('breport.month'), t('breport.category'), t('breport.subcategory'), t('breport.name'), t('breport.type'), t('breport.planned'), t('breport.paidCol'), t('breport.status'), t('breport.due')]));
  for (const e of periodEntries) {
    lines.push(
      csvRow([
        `${monthNameFull(e.month)}/${e.year}`,
        catName(e.categoryId),
        subName(e.subcategoryId),
        e.name,
        entryTypeLabel(e),
        csvNumber(e.plannedAmount),
        csvNumber(e.isPaid ? (e.actualAmount ?? e.plannedAmount) : (e.actualAmount ?? 0)),
        entryStatusLabel(e),
        e.dueDayOfMonth ?? '',
      ])
    );
  }
  lines.push('');

  // Poupança
  const periodSavings = monthlySavings
    .filter((s) => monthSet.has(monthKey(s.year, s.month)))
    .sort((a, b) => a.year - b.year || a.month - b.month || goalName(a.goalId).localeCompare(goalName(b.goalId)));

  lines.push(csvRow([t('breport.savings')]));
  lines.push(csvRow([t('breport.month'), t('breport.goal'), t('breport.planned'), t('breport.actual'), t('breport.status')]));
  for (const s of periodSavings) {
    lines.push(
      csvRow([
        `${monthNameFull(s.month)}/${s.year}`,
        goalName(s.goalId),
        csvNumber(s.plannedAmount),
        csvNumber(s.isPaid ? (s.actualAmount ?? s.plannedAmount) : (s.actualAmount ?? 0)),
        s.isPaid ? t('breport.paid') : t('breport.open'),
      ])
    );
  }
  lines.push('');

  // Totais por categoria — excludes credit-card charges/bills, same rule as
  // the board totals elsewhere (see selectors/monthSelectors.ts countableEntries).
  const byCat = new Map<string, { planned: number; paid: number }>();
  for (const e of periodEntries) {
    if (e.creditCardId || e.linkedCreditCardId || e.paidFromWallet) continue;
    const cur = byCat.get(e.categoryId) ?? { planned: 0, paid: 0 };
    cur.planned += e.plannedAmount;
    cur.paid += e.isPaid ? (e.actualAmount ?? e.plannedAmount) : 0;
    byCat.set(e.categoryId, cur);
  }
  lines.push(csvRow([t('breport.byCategory')]));
  lines.push(csvRow([t('breport.category'), t('breport.totalPlanned'), t('breport.totalPaid')]));
  for (const [catId, { planned, paid }] of byCat) {
    lines.push(csvRow([catName(catId), csvNumber(planned), csvNumber(paid)]));
  }

  return lines.join('\r\n');
}

export function downloadCSV(filename: string, content: string): void {
  // Leading BOM so Excel opens the UTF-8 file with accented PT-BR text intact.
  const blob = new Blob(['﻿' + content], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, filename);
}

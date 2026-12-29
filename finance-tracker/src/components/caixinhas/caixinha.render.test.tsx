// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach, beforeAll } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PayModal } from '../budget/PayModal';
import { QuickExpenseForm } from '../dashboard/QuickExpenseForm';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { useFinancialStore } from '../../store/financialStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { useCategoryStore } from '../../store/categoryStore';
import { useInstallmentStore } from '../../store/installmentStore';
import { useTemplateStore } from '../../store/templateStore';
import { CaixinhaMovementModal } from './CaixinhaMovementModal';
import type { MonthlyEntry } from '../../types';
import { MemoryRouter } from 'react-router-dom';
import { CaixinhasTab } from './CaixinhasTab';
import { CaixinhasStrip } from './CaixinhasStrip';
import { setLang } from '../../i18n/lang';

// Asserts the Portuguese UI text.
beforeAll(() => { void setLang('pt'); });

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(node));
}
const text = () => (document.body.textContent ?? '').replace(/\u00a0/g, ' ');
const button = (label: string) => [...document.body.querySelectorAll('button')].find((b) => b.textContent?.replace(/\u00a0/g, ' ').includes(label))!;
const submit = () => document.body.querySelector('button[type="submit"]') as HTMLButtonElement;
const selectWithOption = (label: string) =>
  [...document.body.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.text.includes(label)))!;
async function choose(select: HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

const options = () => [...document.body.querySelectorAll('[role="option"]')] as HTMLButtonElement[];
const optionTitles = () => options().map((o) => o.querySelector('span.block')?.textContent ?? '');
async function pickOption(title: string) {
  const o = options().find((x) => x.querySelector('span.block')?.textContent === title);
  if (!o) throw new Error(`no option ${title}: ${optionTitles().join(', ')}`);
  await act(async () => o.click());
}
async function searchFor(q: string) {
  const input = document.getElementById('caixinha-target') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, q);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const sectionHeaders = () => [...document.body.querySelectorAll('[role="listbox"] .sticky')].map((h) => h.textContent);

const NUBANK = { id: 'card-nubank', name: 'Nubank', color: '#8b5cf6', dueDay: 4, closingDay: 26 };
const base = { categoryId: 'cat-dividas', isPaid: false } as const;
const fatura: MonthlyEntry = { ...base, id: 'fat', year: 2027, month: 1, subcategoryId: 'sub-cartao-credito', name: 'Fatura Nubank', plannedAmount: 300000, paysCardId: 'card-nubank' };
// R$ 500 bought 10/12 in 5×: parcelas jan..mai, R$ 100 each.
const purchase: MonthlyEntry = { ...base, id: 'buy', year: 2026, month: 12, name: 'Tênis', plannedAmount: 50000, actualAmount: 50000, isPaid: true,
  isQuickExpense: true, paidDate: '2026-12-10', creditCardId: 'card-nubank', purchaseInstallmentPlanId: 'plan' };
const parcelas: MonthlyEntry[] = [1, 2, 3, 4, 5].map((m) => ({ ...base, id: `p${m}`, year: 2027, month: m, name: 'Tênis', plannedAmount: 10000,
  creditCardId: 'card-nubank', installmentPlanId: 'plan' }));
const icloud: MonthlyEntry = { ...base, id: 'ic', year: 2026, month: 12, name: 'iCloud', plannedAmount: 690, creditCardId: 'card-nubank', templateId: 't', dueDayOfMonth: 13 };
let cxId = '';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 0, 4, 10));
  localStorage.clear();
  // Fresh rates in the cache: no live fetch that would answer after the test is gone.
  localStorage.setItem('finance-fx-rate-cache', JSON.stringify({ rates: { BRL: 1, USD: 5 }, fetchedAt: new Date().toISOString() }));
  useCaixinhaStore.setState(useCaixinhaStore.getInitialState(), true);
  useFinancialStore.setState({ ...useFinancialStore.getInitialState(), entries: [fatura, purchase, ...parcelas, icloud] }, true);
  useCreditCardStore.setState({ cards: [NUBANK] });
  cxId = useCaixinhaStore.getState().addCaixinha({ name: 'Caixinha Nubank', color: '#8b5cf6', cardId: 'card-nubank' });
  useCaixinhaStore.getState().addMovement(cxId, { type: 'deposit', date: '2026-12-10', amount: 50000, purchaseEntryId: 'buy' });
  useCaixinhaStore.getState().addMovement(cxId, { type: 'deposit', date: '2026-12-11', amount: 30000 });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
const amountField = (label: string) => document.body.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
const valueOf = (label: string) => amountField(label).value.replace(/\u00a0/g, ' ');
async function type(input: HTMLInputElement, value: string) {
  await act(async () => { input.focus(); input.dispatchEvent(new FocusEvent('focus')); });
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { input.blur(); input.dispatchEvent(new FocusEvent('blur')); });
}

describe('PayModal — a card fatura', () => {
  it("creates next month's entries only from templates scheduled for that month", async () => {
    const tpl = { categoryId: 'cat-carro', isRecurring: true, recurringYears: [] as number[] };
    useTemplateStore.setState({ templates: [
      { ...tpl, id: 'ipva', name: 'IPVA Cotas 2026', plannedAmount: 74748, recurringMonths: [9, 10, 11] },
      { ...tpl, id: 'vivo', name: 'Vivo', plannedAmount: 9000, recurringMonths: [10, 11, 12], recurringYears: [2026] },
      { ...tpl, id: 'luz', name: 'Luz', plannedAmount: 20000, recurringMonths: [] },
    ] });
    await render(<PayModal entry={fatura} onConfirm={() => {}} onReset={() => {}} onClose={() => {}} />);
    const feb = useFinancialStore.getState().entries.filter((e) => e.year === 2027 && e.month === 2 && e.templateId);
    expect(feb.map((e) => e.name)).toEqual(['Luz']);
    useTemplateStore.setState({ templates: [] });
  });

  it("lists what is known to be in the fatura and the part that isn't detailed", async () => {
    await render(<PayModal entry={fatura} onConfirm={() => {}} onReset={() => {}} onClose={() => {}} />);
    expect(text()).toContain('Nesta fatura do Nubank');
    expect(text()).toContain('Tênis');
    expect(text()).toContain('1/5');
    expect(text()).toContain('iCloud');
    expect(text()).toContain('R$ 106,90'); // known total
    expect(text()).toContain('Não detalhado: R$ 2.893,10');
    await act(async () => button('Usar R$ 106,90').click());
    expect(text()).toContain('Bate com o registrado');
  });

  it('suggests taking the reserved parcela (R$ 100), says why, and records it as a payment', async () => {
    const onConfirm = vi.fn();
    await render(<PayModal entry={fatura} onConfirm={onConfirm} onReset={() => {}} onClose={() => {}} />);
    expect(text()).toContain('Tirar R$ 100,00 da caixinha');
    expect(text()).toContain('Reservado para esta fatura: Tênis 1/5 R$ 100,00');
    expect(valueOf('Da caixinha Caixinha Nubank')).toBe('R$ 100,00');
    expect(text()).toContain('da conta: R$ 2.900,00');
    await act(async () => button('Confirmar pago').click());
    expect(onConfirm).toHaveBeenCalledWith(300000, true, '2027-01-04', undefined);
    expect(useCaixinhaStore.getState().caixinhas[0].movements.at(-1)).toMatchObject({ type: 'payment', amount: 10000, entryId: 'fat' });
  });

  it('the amount from the caixinha can be changed, and is checked against its balance', async () => {
    await render(<PayModal entry={fatura} onConfirm={() => {}} onReset={() => {}} onClose={() => {}} />);
    await type(amountField('Da caixinha Caixinha Nubank'), '900');
    expect(text()).toContain('só tem R$ 800,00');
    await type(amountField('Da caixinha Caixinha Nubank'), '0');
    await act(async () => button('Confirmar pago').click());
    expect(useCaixinhaStore.getState().caixinhas[0].movements.map((m) => m.type)).toEqual(['deposit', 'deposit']);
  });

  it('another lançamento: the caixinha is offered at R$ 0, and no fatura list', async () => {
    const rent: MonthlyEntry = { ...base, id: 'rent', year: 2027, month: 1, name: 'Aluguel', plannedAmount: 100000 };
    await render(<PayModal entry={rent} onConfirm={() => {}} onReset={() => {}} onClose={() => {}} />);
    expect(text()).toContain('Pagar com caixinha');
    expect(text()).not.toContain('Nesta fatura');
    expect(valueOf('Da caixinha Caixinha Nubank')).toBe('R$ 0,00');
  });

  it('never offered for a card charge', async () => {
    await render(<PayModal entry={parcelas[0]} onConfirm={() => {}} onReset={() => {}} onClose={() => {}} />);
    expect(text()).not.toContain('Pagar com caixinha');
  });
});

describe('PayModal — a planned lançamento paid on a card', () => {
  const racao: MonthlyEntry = { ...base, id: 'racao', year: 2027, month: 1, categoryId: 'cat-ozzy', name: 'Ração', plannedAmount: 30000 };
  beforeEach(() => {
    useFinancialStore.setState({ entries: [...useFinancialStore.getState().entries, racao] });
  });

  it('Cartão in 3×: paid on the card, parcelas from the next fatura, no caixinha payment from the account', async () => {
    const onConfirm = vi.fn();
    await render(<PayModal entry={racao} onConfirm={onConfirm} onReset={() => {}} onClose={() => {}} />);
    await act(async () => button('Cartão').click());
    expect(text()).not.toContain('Pagar com caixinha');
    await choose(document.body.querySelector('select[aria-label="Parcelas"]') as HTMLSelectElement, '3');
    expect(text()).toContain('3× de R$ 100,00 nas faturas do Nubank, de fev/27 a abr/27');
    await act(async () => button('Confirmar no cartão').click());
    expect(onConfirm).not.toHaveBeenCalled();
    const e = useFinancialStore.getState().entries.find((x) => x.id === 'racao')!;
    expect(e).toMatchObject({ isPaid: true, creditCardId: 'card-nubank', paidOnCard: true, actualAmount: 30000 });
    expect(useInstallmentStore.getState().plans.find((p) => p.purchaseEntryId === 'racao')).toMatchObject({ numberOfMonths: 3, startYear: 2027, startMonth: 2 });
  });

  it('not offered on a fatura or a card charge', async () => {
    await render(<PayModal entry={fatura} onConfirm={() => {}} onReset={() => {}} onClose={() => {}} />);
    expect(text()).not.toContain('Cartão');
  });
});

describe('Registrar gasto — guardar na caixinha', () => {
  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 11, 12, 10));
    useCategoryStore.setState({ categories: [{ id: 'cat-casa', name: 'Casa', color: '#000', icon: '🏠' }], subcategories: [] });
    useInstallmentStore.setState({ plans: [] });
  });

  it('a parcelado card purchase guarda the whole amount, reserved for it, and says how much each fatura takes', async () => {
    await render(<QuickExpenseForm onClose={() => {}} initial={{ name: 'Cadeira', categoryId: 'cat-casa', amount: 50000, date: '2026-12-12' }} />);
    expect(text()).not.toContain('Guardar na caixinha');
    await choose(selectWithOption('Conta / débito / pix') as HTMLSelectElement, 'card-nubank');
    expect(text()).toContain('Guardar na caixinha «Caixinha Nubank»');
    await choose(selectWithOption('À vista (1×)') as HTMLSelectElement, '5');
    expect(text()).toContain('Tirar R$ 100,00 da caixinha em cada fatura, de janeiro/2027 a maio/2027');
    await act(async () => button('Registrar').click());
    const saved = useFinancialStore.getState().entries.find((e) => e.name === 'Cadeira')!;
    const c = useCaixinhaStore.getState().caixinhas[0];
    expect(c.movements.at(-1)).toMatchObject({ type: 'deposit', amount: 50000, date: '2026-12-12', purchaseEntryId: saved.id });
  });

  it('after the closing day, the first parcela goes two faturas away', async () => {
    vi.setSystemTime(new Date(2026, 11, 28, 10));
    await render(<QuickExpenseForm onClose={() => {}} initial={{ name: 'Cadeira', categoryId: 'cat-casa', amount: 50000, date: '2026-12-28' }} />);
    await choose(selectWithOption('Conta / débito / pix') as HTMLSelectElement, 'card-nubank');
    await choose(selectWithOption('À vista (1×)') as HTMLSelectElement, '5');
    expect(text()).toContain('de fevereiro/2027 a junho/2027');
  });

  it('unticked: nothing guardado', async () => {
    await render(<QuickExpenseForm onClose={() => {}} initial={{ name: 'Mercado', categoryId: 'cat-casa', amount: 15000, date: '2026-12-12' }} />);
    await choose(selectWithOption('Conta / débito / pix') as HTMLSelectElement, 'card-nubank');
    const box = document.body.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await act(async () => box.click());
    await act(async () => button('Registrar').click());
    expect(useCaixinhaStore.getState().caixinhas[0].movements).toHaveLength(2);
  });

  it('a card with no caixinha: offers to create one (unticked), and creates it when ticked', async () => {
    useCaixinhaStore.setState(useCaixinhaStore.getInitialState(), true);
    await render(<QuickExpenseForm onClose={() => {}} initial={{ name: 'Mercado', categoryId: 'cat-casa', amount: 15000, date: '2026-12-12' }} />);
    await choose(selectWithOption('Conta / débito / pix') as HTMLSelectElement, 'card-nubank');
    expect(text()).toContain('Criar «Caixinha Nubank» e guardar');
    const box = document.body.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(box.checked).toBe(false);
    await act(async () => box.click());
    await act(async () => button('Registrar').click());
    expect(useCaixinhaStore.getState().caixinhas).toMatchObject([{ name: 'Caixinha Nubank', cardId: 'card-nubank', movements: [{ amount: 15000 }] }]);
  });
});

describe('Guardar modal — reserving for an existing purchase', () => {
  it('offers purchases with parcelas to come and fills in what is not reserved yet', async () => {
    vi.setSystemTime(new Date(2026, 11, 12, 10));
    useCaixinhaStore.getState().deleteMovement(cxId, useCaixinhaStore.getState().caixinhas[0].movements[0].id);
    const c = useCaixinhaStore.getState().caixinhas[0];
    await render(<CaixinhaMovementModal caixinha={c} mode="deposit" onClose={() => {}} />);
    await pickOption('Tênis');
    expect(valueOf('Valor')).toBe('R$ 500,00');
    await act(async () => submit().click());
    expect(useCaixinhaStore.getState().caixinhas[0].movements.at(-1)).toMatchObject({ type: 'deposit', amount: 50000, purchaseEntryId: 'buy', note: 'Tênis' });
  });
});

describe('Guardar modal — the "Para quê?" picker', () => {
  const MP = { id: 'card-mp', name: 'Mercado Pago', color: '#009ee3', dueDay: 14, closingDay: 12 };
  // À vista on Mercado Pago on 05/12: fatura of jan/27, still open on 13/12.
  const fone: MonthlyEntry = { ...base, id: 'fone', year: 2026, month: 12, categoryId: 'cat-compras', name: 'Fone Bluetooth', plannedAmount: 12000,
    actualAmount: 12000, isPaid: true, isQuickExpense: true, paidDate: '2026-12-13', creditCardId: 'card-mp' };
  // À vista on Nubank in October: its fatura was paid long ago, nothing left to reserve.
  const old: MonthlyEntry = { ...fone, id: 'old', year: 2026, month: 10, name: 'Livro', paidDate: '2026-10-02', creditCardId: 'card-nubank' };
  const faxina: MonthlyEntry = { ...base, id: 'fax', year: 2026, month: 12, categoryId: 'cat-casa', name: 'Faxina', plannedAmount: 60000 };
  let mlId = '';
  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 11, 13, 10));
    useCreditCardStore.setState({ cards: [NUBANK, MP] });
    useFinancialStore.setState({ entries: [...useFinancialStore.getState().entries, fone, old, faxina] });
    mlId = useCaixinhaStore.getState().addCaixinha({ name: 'Compras no ML', color: '#f59e0b' });
  });
  const ml = () => useCaixinhaStore.getState().caixinhas.find((c) => c.id === mlId)!;

  it('a plain caixinha lists card purchases of every card first, newest first, then planned lançamentos', async () => {
    await render(<CaixinhaMovementModal caixinha={ml()} mode="deposit" onClose={() => {}} />);
    expect(document.getElementById('caixinha-target')?.tagName).toBe('INPUT');
    expect(sectionHeaders()).toEqual(['Compras no cartão · este mês', 'Lançamentos planejados', 'Sem destino']);
    const titles = optionTitles();
    expect(titles.slice(0, 2)).toEqual(['Fone Bluetooth', 'Tênis']);
    expect(titles).not.toContain('Livro');
    expect(titles.indexOf('Faxina')).toBeGreaterThan(titles.indexOf('Tênis'));
    expect(text()).toContain('Mercado Pago · 13 dez · à vista · fatura de jan/27');
  });

  it('search narrows the list by any word, accent-insensitive, and Enter picks the first match', async () => {
    await render(<CaixinhaMovementModal caixinha={ml()} mode="deposit" onClose={() => {}} />);
    await searchFor('tenis');
    expect(optionTitles()).toEqual(['Tênis', 'Livre — sem destino']);
    await searchFor('mercado fone');
    expect(optionTitles()).toEqual(['Fone Bluetooth', 'Livre — sem destino']);
    const input = document.getElementById('caixinha-target') as HTMLInputElement;
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(valueOf('Valor')).toBe('R$ 120,00');
    expect(text()).toContain('Compra à vista: o app sugere tirar R$ 120,00 da caixinha ao pagar a fatura de jan/27.');
    await act(async () => submit().click());
    expect(ml().movements.at(-1)).toMatchObject({ type: 'deposit', amount: 12000, purchaseEntryId: 'fone', note: 'Fone Bluetooth' });
  });
});

describe('Caixinha detail', () => {
  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 11, 13, 10));
    useFinancialStore.setState({ entries: [...useFinancialStore.getState().entries, { ...fatura, id: 'fat2', month: 2 }] });
  });

  it('the Dashboard strip always offers Guardar, never Pagar, and clicking a caixinha opens its detail', async () => {
    await render(<MemoryRouter><CaixinhasStrip /></MemoryRouter>);
    expect(button('Guardar')).toBeTruthy();
    expect(text()).toContain('Fatura de jan/27: tirar R$ 100,00 daqui');
    expect(button('Pagar')).toBeUndefined();
    const card = document.body.querySelector('[aria-label="Abrir caixinha Caixinha Nubank"]') as HTMLElement;
    await act(async () => card.click());
    expect(document.body.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Caixinha Nubank');
    expect(text()).toContain('disponível na caixinha');
    expect(text()).toContain('Reservado R$ 500,00');
    expect(text()).toContain('Livre R$ 300,00');
  });

  it('shows each guardado with its date, purpose and the parcelas it pays, piece by piece', async () => {
    await render(<MemoryRouter><CaixinhasStrip /></MemoryRouter>);
    await act(async () => (document.body.querySelector('[aria-label="Abrir caixinha Caixinha Nubank"]') as HTMLElement).click());
    const tenis = document.body.querySelector('[aria-label="Guardado Tênis"]')!;
    expect(tenis.textContent).toContain('guardado em 10/12/26');
    const rows = [...tenis.querySelectorAll('li')].map((li) => li.textContent!.replace(/\u00a0/g, ' '));
    expect(rows).toHaveLength(5);
    expect(rows[0]).toContain('jan/27');
    expect(rows[0]).toContain('parcela 1/5');
    expect(rows[0]).toContain('próxima');
    expect(rows[0]).toContain('R$ 100,00');
    expect(rows[1]).toContain('a pagar');
    expect(rows[4]).toContain('mai/27');
    expect(rows[2]).toContain('fatura ainda não lançada');
    expect(document.body.querySelector('[aria-label="Guardado Livre — sem destino"]')?.textContent?.replace(/\u00a0/g, ' ')).toContain('R$ 300,00');
    expect(text()).toContain('Vai sair daqui');
    expect(button('Pagar')).toBeUndefined();
  });

  it('Guardar from the detail opens the form, and the detail comes back after it closes', async () => {
    await render(<MemoryRouter><CaixinhasStrip /></MemoryRouter>);
    await act(async () => (document.body.querySelector('[aria-label="Abrir caixinha Caixinha Nubank"]') as HTMLElement).click());
    const dialog = () => document.body.querySelector('[role="dialog"]')!;
    const inDialog = (label: string) => [...dialog().querySelectorAll('button')].find((b) => b.textContent?.includes(label))!;
    await act(async () => inDialog('Guardar').click());
    expect(text()).toContain('Para quê?');
    await act(async () => inDialog('Cancelar').click());
    expect(text()).toContain('O que foi guardado');
  });
});

describe('Guardar for an avulso logged without a card (Organizadoras para remédios)', () => {
  const organizer: MonthlyEntry = { ...base, id: 'org', year: 2026, month: 12, categoryId: 'cat-casa', name: 'Organizadoras para remedios',
    plannedAmount: 2343, actualAmount: 2343, isPaid: true, isQuickExpense: true, paidDate: '2026-12-02' };
  const longAgo: MonthlyEntry = { ...organizer, id: 'old', name: 'Padaria', year: 2026, month: 9, paidDate: '2026-09-20' };
  let mlId = '';
  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 11, 13, 10));
    useFinancialStore.setState({ entries: [...useFinancialStore.getState().entries, organizer, longAgo] });
    mlId = useCaixinhaStore.getState().addCaixinha({ name: 'Compras no ML', color: '#f59e0b' });
  });
  const ml = () => useCaixinhaStore.getState().caixinhas.find((c) => c.id === mlId)!;

  it('is offered after the card purchases, asks for the card, and moves the purchase onto it', async () => {
    await render(<CaixinhaMovementModal caixinha={ml()} mode="deposit" onClose={() => {}} />);
    expect(sectionHeaders()).toContain('Gastos sem cartão · últimos 45 dias');
    const titles = optionTitles();
    expect(titles.indexOf('Organizadoras para remedios')).toBeGreaterThan(titles.indexOf('Tênis'));
    expect(titles).not.toContain('Padaria');
    await searchFor('organizadora remedio');
    expect(optionTitles()).toEqual(['Organizadoras para remedios', 'Livre — sem destino']);
    await pickOption('Organizadoras para remedios');
    expect(valueOf('Valor')).toBe('R$ 23,43');
    expect(text()).toContain('Em qual cartão foi?');
    expect(submit().disabled).toBe(true);
    await act(async () => button('Nubank').click());
    await act(async () => submit().click());
    expect(useFinancialStore.getState().entries.find((e) => e.id === 'org')!.creditCardId).toBe('card-nubank');
    expect(ml().movements.at(-1)).toMatchObject({ type: 'deposit', amount: 2343, purchaseEntryId: 'org' });
    // Nubank closes on the 26th: a purchase on 02/12 is in the fatura of jan/27.
    const { plan } = await import('../../selectors/caixinhaSelectors').then((m) => ({
      plan: m.caixinhaPlan([ml()], useFinancialStore.getState().entries, [NUBANK], { year: 2026, month: 12 }),
    }));
    expect(plan.takes.get(mlId)?.map((t) => [t.cardId, t.month, t.amount])).toEqual([['card-nubank', 1, 2343]]);
  });

  it('finds a paid planned purchase without a card, even searched with extra words', async () => {
    const purificador: MonthlyEntry = { ...base, id: 'pur', year: 2026, month: 12, categoryId: 'cat-casa', name: 'Purificador Xiaomi',
      plannedAmount: 140000, actualAmount: 140000, isPaid: true, paidDate: '2026-12-01' };
    const aluguel: MonthlyEntry = { ...purificador, id: 'alu', name: 'Aluguel', templateId: 't-alu' };
    useFinancialStore.setState({ entries: [...useFinancialStore.getState().entries, purificador, aluguel] });
    await render(<CaixinhaMovementModal caixinha={ml()} mode="deposit" onClose={() => {}} />);
    expect(optionTitles()).not.toContain('Aluguel');
    await searchFor('purificador de ar xiaomi');
    expect(optionTitles()[0]).toBe('Purificador Xiaomi');
    expect(text()).toContain('mostrando o mais parecido');
    await pickOption('Purificador Xiaomi');
    await act(async () => button('Nubank').click());
    await act(async () => submit().click());
    expect(useFinancialStore.getState().entries.find((e) => e.id === 'pur')!.creditCardId).toBe('card-nubank');
    expect(ml().movements.at(-1)).toMatchObject({ amount: 140000, purchaseEntryId: 'pur' });
  });

  it('a caixinha tied to a card pre-picks that card', async () => {
    const c = useCaixinhaStore.getState().caixinhas.find((x) => x.id === cxId)!;
    await render(<CaixinhaMovementModal caixinha={c} mode="deposit" onClose={() => {}} />);
    await pickOption('Organizadoras para remedios');
    expect(submit().disabled).toBe(false);
  });
});

describe('Editing what was guardado', () => {
  const openDetail = async () => {
    await render(<MemoryRouter><CaixinhasStrip /></MemoryRouter>);
    await act(async () => (document.body.querySelector('[aria-label="Abrir caixinha Caixinha Nubank"]') as HTMLElement).click());
  };
  const inDialog = (label: string) => [...document.body.querySelector('[role="dialog"]')!.querySelectorAll('button')]
    .find((b) => b.textContent?.includes(label) || b.getAttribute('aria-label') === label)!;
  const movements = () => useCaixinhaStore.getState().caixinhas[0].movements;
  beforeEach(() => vi.setSystemTime(new Date(2026, 11, 13, 10)));

  it('edits the amount and date of a guardado and keeps what it is reserved for', async () => {
    await openDetail();
    const tenis = document.body.querySelector('[aria-label="Guardado Tênis"]')!;
    await act(async () => (tenis.querySelector('[aria-label="Editar guardado"]') as HTMLButtonElement).click());
    expect(text()).toContain('editar guardado');
    expect(valueOf('Valor')).toBe('R$ 500,00');
    await type(amountField('Valor'), '400');
    const date = document.getElementById('caixinha-date') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(date, '2026-12-09');
      date.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => inDialog('Salvar').click());
    expect(movements()).toHaveLength(2);
    expect(movements()[0]).toMatchObject({ type: 'deposit', amount: 40000, date: '2026-12-09', purchaseEntryId: 'buy' });
    expect(text()).toContain('O que foi guardado'); // back in the detail
  });

  it('turns a livre guardado into a reservation for the purchase', async () => {
    useCaixinhaStore.getState().deleteMovement(cxId, movements()[0].id);
    await openDetail();
    const livre = document.body.querySelector('[aria-label="Guardado Livre — sem destino"]')!;
    await act(async () => (livre.querySelector('[aria-label="Editar guardado"]') as HTMLButtonElement).click());
    await pickOption('Tênis');
    await act(async () => inDialog('Salvar').click());
    expect(movements()).toEqual([expect.objectContaining({ amount: 30000, purchaseEntryId: 'buy' })]);
  });

  it('deletes a guardado after confirming', async () => {
    await openDetail();
    const livre = document.body.querySelector('[aria-label="Guardado Livre — sem destino"]')!;
    await act(async () => (livre.querySelector('[aria-label="Apagar guardado"]') as HTMLButtonElement).click());
    expect(text()).toContain('Apagar este guardado?');
    await act(async () => button('Apagar').click());
    expect(movements()).toEqual([expect.objectContaining({ purchaseEntryId: 'buy' })]);
  });

  it('resgata money without paying anything, and the resgate can be edited', async () => {
    await openDetail();
    await act(async () => inDialog('Resgatar').click());
    await type(amountField('Valor'), '120');
    await act(async () => submit().click());
    expect(movements().at(-1)).toMatchObject({ type: 'withdrawal', amount: 12000 });
    expect(text()).toContain('Resgatado');
    await act(async () => inDialog('Editar resgate').click());
    expect(valueOf('Valor')).toContain('120,00');
    await type(amountField('Valor'), '80');
    await act(async () => inDialog('Salvar').click());
    expect(movements().at(-1)).toMatchObject({ type: 'withdrawal', amount: 8000 });
  });
});

// Regression: R$200 resgatado for one purchase left its plan showing the original amount.
describe('Resgatar out of a guardado', () => {
  const pot = () => useCaixinhaStore.getState().caixinhas.find((c) => c.id === cxId)!;
  const movements = () => pot().movements;
  const deposits = () => movements().filter((m) => m.type === 'deposit');
  const sourceSelect = () => document.getElementById('caixinha-source') as HTMLSelectElement;
  beforeEach(() => vi.setSystemTime(new Date(2026, 11, 13, 10)));

  it('the guardado then shows what is left of it, and the parcelas it still covers', async () => {
    const [tenis] = deposits();
    useCaixinhaStore.getState().addMovement(cxId, { type: 'withdrawal', date: '2026-12-13', amount: 20000, fromDepositId: tenis.id });
    await render(<MemoryRouter><CaixinhasStrip /></MemoryRouter>);
    await act(async () => (document.body.querySelector('[aria-label="Abrir caixinha Caixinha Nubank"]') as HTMLElement).click());
    const card = document.body.querySelector('[aria-label="Guardado Tênis"]')!;
    const held = card.querySelector('[data-testid="deposit-left"]')!.textContent!.replace(/\u00a0/g, ' ');
    expect(held).toBe('R$ 300,00');
    expect(card.textContent!.replace(/\u00a0/g, ' ')).toContain('R$ 200,00 resgatado de R$ 500,00');
    expect(card.querySelectorAll('ol li')).toHaveLength(3);
  });

  it('refuses to take more livre than there is, which left the reservations untouched', async () => {
    await render(<CaixinhaMovementModal caixinha={pot()} mode="withdrawal" onClose={() => {}} />);
    expect(sourceSelect().value).toBe('free');
    expect(valueOf('Valor')).toBe('300,00');
    await type(amountField('Valor'), '400');
    expect(submit().disabled).toBe(true);
    expect(text()).toContain('Daí só dá para tirar R$ 300,00');
    await choose(sourceSelect(), deposits()[0].id);
    expect(submit().disabled).toBe(false);
    await act(async () => submit().click());
    expect(movements().at(-1)).toMatchObject({ type: 'withdrawal', amount: 40000, fromDepositId: deposits()[0].id });
  });

  it('with nothing livre: no "Livre" option, and a small guardado cannot give more than it holds', async () => {
    const [, livre] = deposits();
    useCaixinhaStore.getState().updateMovement(cxId, livre.id, { amount: 2500, faturaYm: '2027-01' });
    await render(<CaixinhaMovementModal caixinha={pot()} mode="withdrawal" onClose={() => {}} />);
    expect([...sourceSelect().options].map((o) => o.value)).toEqual([livre.id, deposits()[0].id]);
    expect(valueOf('Valor')).toBe('25,00');
    await type(amountField('Valor'), '200');
    expect(submit().disabled).toBe(true);
    await choose(sourceSelect(), deposits()[0].id);
    expect(submit().disabled).toBe(false);
  });

  it('an old resgate saved as livre with nothing livre can be moved to its guardado', async () => {
    const [tenis, livre] = deposits();
    useCaixinhaStore.getState().updateMovement(cxId, livre.id, { amount: 2500, faturaYm: '2027-01' });
    useCaixinhaStore.getState().addMovement(cxId, { type: 'withdrawal', date: '2026-12-13', amount: 20000 });
    await render(<CaixinhaMovementModal caixinha={pot()} mode="withdrawal" movement={movements().at(-1)} onClose={() => {}} />);
    expect(submit().disabled).toBe(true);
    await choose(sourceSelect(), tenis.id);
    await act(async () => submit().click());
    expect(movements().at(-1)).toMatchObject({ amount: 20000, fromDepositId: tenis.id });
  });
});

describe('CaixinhasTab', () => {
  it('shows what the next fatura takes, with Guardar/Resgatar only — paying is done in A pagar', async () => {
    useFinancialStore.setState({ entries: [...useFinancialStore.getState().entries, { ...fatura, id: 'fat2', month: 2 }] });
    await render(<MemoryRouter><CaixinhasTab /></MemoryRouter>);
    expect(text()).toContain('Tirar da caixinha em cada fatura');
    expect(text()).toContain('jan/27 · R$ 100,00');
    expect(text()).toContain('Reservado R$ 500,00');
    expect(text()).toContain('Livre R$ 300,00');
    expect(button('Pagar')).toBeUndefined();
    expect(button('Guardar')).toBeTruthy();
    expect(button('Resgatar')).toBeTruthy();
  });

  // Regression: the form did `onSaved?.(addCaixinha(data))`, and an optional call
  // skips its argument, so with no onSaved nothing was created.
  it('Nova caixinha creates one and lists it', async () => {
    useCaixinhaStore.setState(useCaixinhaStore.getInitialState(), true);
    await render(<MemoryRouter><CaixinhasTab /></MemoryRouter>);
    expect(text()).toContain('Nenhuma caixinha aberta');
    await act(async () => button('Nova caixinha').click());
    await act(async () => button('Criar caixinha').click());
    expect(useCaixinhaStore.getState().caixinhas).toMatchObject([{ name: 'Caixinha Nubank', cardId: 'card-nubank' }]);
    expect(text()).not.toContain('Nenhuma caixinha aberta');
  });
});

describe('a caixinha for planned lançamentos (Casa → Faxina)', () => {
  const faxina: MonthlyEntry = { ...base, id: 'fax', year: 2026, month: 12, categoryId: 'cat-casa', name: 'Faxina', plannedAmount: 60000 };
  let casaId = '';
  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 11, 13, 10));
    useFinancialStore.setState({ entries: [...useFinancialStore.getState().entries, faxina] });
    casaId = useCaixinhaStore.getState().addCaixinha({ name: 'Casa', color: '#f59e0b' });
  });

  it('paying the Faxina suggests the R$ 600 reserved in Casa and records the payment', async () => {
    useCaixinhaStore.getState().addMovement(casaId, { type: 'deposit', date: '2026-12-13', amount: 60000, forEntryIds: ['fax'] });
    await render(<PayModal entry={faxina} onConfirm={() => {}} onReset={() => {}} onClose={() => {}} />);
    expect(text()).toContain('Tirar R$ 600,00 da caixinha');
    expect(text()).toContain('Reservado para este lançamento: R$ 600,00');
    expect(text()).not.toContain('Nesta fatura');
    expect(valueOf('Da caixinha Casa')).toBe('R$ 600,00');
    expect(valueOf('Da caixinha Caixinha Nubank')).toBe('R$ 0,00');
    await act(async () => button('Confirmar pago').click());
    const casa = useCaixinhaStore.getState().caixinhas.find((c) => c.id === casaId)!;
    expect(casa.movements.at(-1)).toMatchObject({ type: 'payment', amount: 60000, entryId: 'fax' });
  });

  it('Guardar offers the planned lançamento and fills in what is still owed', async () => {
    const casa = useCaixinhaStore.getState().caixinhas.find((c) => c.id === casaId)!;
    await render(<CaixinhaMovementModal caixinha={casa} mode="deposit" onClose={() => {}} />);
    await pickOption('Faxina');
    expect(valueOf('Valor')).toBe('R$ 600,00');
    expect(text()).toContain('Ao pagar Faxina, o app sugere tirar esse valor da caixinha.');
    await act(async () => submit().click());
    expect(useCaixinhaStore.getState().caixinhas.find((c) => c.id === casaId)!.movements.at(-1))
      .toMatchObject({ type: 'deposit', amount: 60000, forEntryIds: ['fax'], note: 'Faxina' });
  });

  it('the card shows the take for the Faxina, without a pay button', async () => {
    useCaixinhaStore.getState().addMovement(casaId, { type: 'deposit', date: '2026-12-13', amount: 60000, forEntryIds: ['fax'] });
    await render(<MemoryRouter><CaixinhasTab /></MemoryRouter>);
    expect(text()).toContain('paga lançamentos planejados');
    expect(text()).toContain('Faxina · dez/26 · R$ 600,00');
    expect(button('Pagar')).toBeUndefined();
  });
});

describe('PayModal — paying a fatura adiantado', () => {
  const next: MonthlyEntry = { ...fatura, id: 'fat-feb', month: 2 };
  beforeEach(() => {
    useFinancialStore.setState({ entries: [...useFinancialStore.getState().entries, next] });
  });

  it('above the plan: "a fatura veio maior" by default, or discount it from the next fatura', async () => {
    const onConfirm = vi.fn();
    await render(<PayModal entry={fatura} onConfirm={onConfirm} onReset={() => {}} onClose={() => {}} />);
    await type(document.body.querySelector('input:not([aria-label])') as HTMLInputElement, '3200');
    expect(text()).toContain('R$ 200,00 acima do planejado');
    expect(text()).toContain('R$ 200,00 da fatura de fev/27');
    const radios = document.body.querySelectorAll('input[name="pay-extra"]') as NodeListOf<HTMLInputElement>;
    expect(radios[0].checked).toBe(true);
    await act(async () => radios[1].click());
    await act(async () => button('Confirmar pago').click());
    expect(onConfirm).toHaveBeenCalledWith(320000, true, '2027-01-04', undefined);
    const feb = useFinancialStore.getState().entries.find((e) => e.id === 'fat-feb')!;
    expect(feb).toMatchObject({ plannedAmount: 280000, advanceCredits: [{ fromEntryId: 'fat', amount: 20000 }] });
  });

  it('the discounted fatura says so', async () => {
    useFinancialStore.getState().recordAdvance('fat', [{ entryId: 'fat-feb', amount: 20000 }]);
    const feb = useFinancialStore.getState().entries.find((e) => e.id === 'fat-feb')!;
    await render(<PayModal entry={feb} onConfirm={() => {}} onReset={() => {}} onClose={() => {}} />);
    expect(text()).toContain('Já descontado R$ 200,00 pago adiantado na fatura de jan/27');
  });
});

describe('Caixinhas on the Dashboard', () => {
  it('are ordered by the money in them, equal ones in the order they were created', async () => {
    useCaixinhaStore.setState({ caixinhas: [] });
    const { addCaixinha, addMovement } = useCaixinhaStore.getState();
    const add = (name: string, amount: number) => {
      const id = addCaixinha({ name, color: '#f59e0b' });
      if (amount) addMovement(id, { type: 'deposit', date: '2027-01-02', amount });
      return id;
    };
    add('Vazia A', 0);
    add('Pouco', 9000);
    add('Vazia B', 0);
    const drained = add('Resgatada', 50000);
    addMovement(drained, { type: 'withdrawal', date: '2027-01-03', amount: 45000 });
    add('Muito', 10000);
    await render(<MemoryRouter><CaixinhasStrip /></MemoryRouter>);
    const names = [...document.body.querySelectorAll('[aria-label^="Abrir caixinha "]')].map((el) => el.getAttribute('aria-label')!.replace('Abrir caixinha ', ''));
    expect(names).toEqual(['Muito', 'Pouco', 'Resgatada', 'Vazia A', 'Vazia B']);
  });
});

// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, beforeAll } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QuickExpenseForm } from './QuickExpenseForm';
import { useCategoryStore } from '../../store/categoryStore';
import { useFinancialStore } from '../../store/financialStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { withUniqueIds } from '../../migrations/dedupeStoredIds';
import { setLang } from '../../i18n/lang';

// Asserts the Portuguese UI text.
beforeAll(() => { void setLang('pt'); });

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const categories = [
  { id: 'cat-casa', name: 'Casa', color: '#000', icon: '🏠' }, // first → the form's default
  { id: 'ozzy', name: 'Ozzy', color: '#000', icon: '🐶' },
];

/** Opens the form on Casa (its default), switches to `toCategory`, returns the Subcategoria options. */
async function subcategoryOptionsAfterSwitchingTo(toCategory: string): Promise<string[]> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<QuickExpenseForm onClose={() => {}} />));

  // Modal renders through a portal to <body>, not into `container`.
  const [catSelect] = document.body.querySelectorAll('select');
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
    setValue.call(catSelect, toCategory);
    catSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });

  const sub = document.body.querySelectorAll('select')[1];
  const options = [...sub.options].map((o) => o.text).filter((t) => !t.includes('nenhuma'));
  act(() => root.unmount());
  container.remove();
  return options;
}

beforeEach(() => {
  localStorage.clear();
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useCreditCardStore.setState(useCreditCardStore.getInitialState(), true);
});

describe('QuickExpenseForm — Subcategoria picker after changing category', () => {
  it('offers only the new category\'s subcategories when ids are unique', async () => {
    useCategoryStore.setState({
      categories,
      subcategories: [
        { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel/Financ.' },
        { id: 'sub-condo', categoryId: 'cat-casa', name: 'Condomínio' },
        { id: 'racao', categoryId: 'ozzy', name: 'Raçao' },
        { id: 'banho', categoryId: 'ozzy', name: 'Banho' },
      ],
    });
    expect(await subcategoryOptionsAfterSwitchingTo('ozzy')).toEqual(['Raçao', 'Banho']);
  });

  describe('two Casa rows sharing one id (the reported bug)', () => {
    const duplicated = [
      { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel/Financ.' },
      { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel' },
      { id: 'racao', categoryId: 'ozzy', name: 'Raçao' },
      { id: 'banho', categoryId: 'ozzy', name: 'Banho' },
    ];

    it('is why the picker leaked: React leaves the duplicated-key option behind', async () => {
      // Characterises the cause, so nobody "fixes" this by filtering harder. Every
      // list is keyed by id and React can't reconcile two children with one key: on
      // switching from Casa (the default) the stale option stays, first in the list.
      // If a React upgrade makes this stop happening, that is good news — delete it.
      vi.spyOn(console, 'error').mockImplementation(() => {});
      useCategoryStore.setState({ categories, subcategories: duplicated });
      expect(await subcategoryOptionsAfterSwitchingTo('ozzy')).toEqual(['Aluguel/Financ.', 'Raçao', 'Banho']);
    });

    it('is gone once the ids are made unique — what the boot and import repair do', async () => {
      useCategoryStore.setState({ categories, subcategories: withUniqueIds(duplicated).rows });
      expect(await subcategoryOptionsAfterSwitchingTo('ozzy')).toEqual(['Raçao', 'Banho']);
    });
  });
});

describe('QuickExpenseForm — prefilled from a bought shopping-list item', () => {
  it('starts from `initial` and hands the new entry id to onSaved', async () => {
    useCategoryStore.setState({
      categories,
      subcategories: [{ id: 'racao', categoryId: 'ozzy', name: 'Raçao' }],
    });
    const onSaved = vi.fn();
    const onClose = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () =>
      root.render(
        <QuickExpenseForm
          onClose={onClose}
          onSaved={onSaved}
          initial={{ name: 'Ração Golden', categoryId: 'ozzy', subcategoryId: 'racao', amount: 18990, date: '2026-11-20' }}
        />
      )
    );
    const [catSelect, subSelect] = document.body.querySelectorAll('select');
    expect(catSelect.value).toBe('ozzy');
    expect(subSelect.value).toBe('racao');

    await act(async () => {
      document.body.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const saved = useFinancialStore.getState().entries;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: 'Ração Golden', categoryId: 'ozzy', subcategoryId: 'racao', actualAmount: 18990, paidDate: '2026-11-20', isQuickExpense: true });
    expect(onSaved).toHaveBeenCalledWith(saved[0].id);
    expect(onClose).toHaveBeenCalled();
    act(() => root.unmount());
    container.remove();
  });
});

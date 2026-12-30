// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hobbyFromPreset } from '../../data/hobbyPresets';
import { useFinanceBillsStore } from '../../store/financeBillsStore';
import { useHobbyStore } from '../../store/hobbyStore';
import type { HobbyCost } from '../../types';
import { CostModal } from './CostModal';
import { SlotModal } from './SlotModal';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const onClose = vi.fn();
const hobby = () => useHobbyStore.getState().hobbies[0];
const show = (node: React.ReactNode) => act(() => root.render(node));
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent!.trim() === text || b.getAttribute('aria-label') === text)!;
const click = (text: string) => act(() => button(text).click());
const save = () => click('Save');
function type(label: string, value: string) {
  const field = [...document.querySelectorAll('label')].find((l) => l.textContent!.startsWith(label))!.querySelector<HTMLInputElement | HTMLSelectElement>('input,select')!;
  const proto = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}

beforeEach(() => {
  localStorage.clear();
  onClose.mockClear();
  useHobbyStore.setState({ hobbies: [], billRemovals: [] });
  useHobbyStore.getState().addHobby(hobbyFromPreset('gym', 'active'));
  useFinanceBillsStore.setState({
    bills: [{ id: 'trainer', name: 'Trainer', categoryId: 'fun', amount: 500, payDay: 10, once: false, amounts: { a: 1, b: 1, c: 1, d: 1, e: 1 }, paidThisMonth: false }],
    categories: [{ id: 'fun', name: 'Fun' }],
    connected: true,
  });
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

describe('days in the week', () => {
  it('the length offered can be saved as it is, on several days at once', () => {
    show(<SlotModal hobbies={[hobby()]} hobbyId={hobby().id} onClose={onClose} />);
    click('Monday');
    click('Thursday');
    save();
    expect(hobby().slots.map((s) => [s.day, s.minutes])).toEqual([[1, 60], [4, 60]]);
    expect(onClose).toHaveBeenCalled();
  });
});

describe('a cost', () => {
  const onSave = vi.fn<(c: HobbyCost, dropBill: boolean) => void>();
  beforeEach(() => onSave.mockClear());
  const open = (cost?: HobbyCost) => show(<CostModal hobby={hobby()} cost={cost} onSave={onSave} onDelete={vi.fn()} onClose={onClose} />);

  it('added to Finança needs a category, and then carries a payment of its own', () => {
    open();
    type('What it is for', 'Fee');
    type('Amount', '129.90');
    type('First payment by', '2030-02-10');
    click('Add it there');
    save();
    expect(onSave).not.toHaveBeenCalled();
    expect(document.querySelector('[role=alert]')!.textContent).toMatch(/category/);
    type('Budget category', 'fun');
    save();
    const [cost] = onSave.mock.calls[0];
    expect(cost).toMatchObject({ title: 'Fee', amount: 129.9, every: 'month', firstOn: '2030-02-10', bill: { id: `hobby-${cost.id}`, own: true, categoryId: 'fun' } });
  });

  it('paid by a payment already there takes its amount and day', () => {
    open();
    click('Already there');
    type('Which payment pays for it', 'trainer');
    save();
    expect(onSave.mock.calls[0][0]).toMatchObject({ title: 'Trainer', amount: 500, every: 'month', firstOn: expect.stringMatching(/-10$/), bill: { id: 'trainer', own: false } });
  });

  it('taken out of Finança says so; disconnected leaves the payment there', () => {
    const cost: HobbyCost = { id: 'c', title: 'Fee', amount: 100, every: 'month', firstOn: '2030-02-10', bill: { id: 'hobby-c', own: true, categoryId: 'fun', since: '2030-01' } };
    for (const [choice, drop] of [['Remove it from Finança', true], ['Disconnect, keep it there', false]] as const) {
      onSave.mockClear();
      act(() => root.unmount());
      root = createRoot(document.body.appendChild(document.createElement('div')));
      open(cost);
      click(choice);
      save();
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ id: 'c', bill: undefined }), drop);
    }
  });
});

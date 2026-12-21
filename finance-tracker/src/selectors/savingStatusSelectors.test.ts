import { describe, it, expect } from 'vitest';
import { savingCellStatus, savingFillPct } from './savingStatusSelectors';

describe('savingCellStatus', () => {
  it('is empty with no plan and no activity', () => {
    expect(savingCellStatus(0, null, true)).toBe('empty');
    expect(savingCellStatus(0, 0, false)).toBe('empty');
  });

  it('keeps an untouched plan pending until the month is over, then calls it missed', () => {
    expect(savingCellStatus(50000, null, false)).toBe('planned');
    expect(savingCellStatus(50000, null, true)).toBe('missed');
  });

  it('calls money put in and taken back out in the same month missed, not saved', () => {
    expect(savingCellStatus(50000, 0, true)).toBe('missed');
  });

  it('is partial below the plan and done at or above it', () => {
    expect(savingCellStatus(50000, 20000, true)).toBe('partial');
    expect(savingCellStatus(50000, 50000, true)).toBe('done');
    expect(savingCellStatus(50000, 70000, false)).toBe('done');
  });

  it('flags a month that nets negative, whatever was planned', () => {
    expect(savingCellStatus(300000, -160000, true)).toBe('withdrawn');
    expect(savingCellStatus(0, -500000, true)).toBe('withdrawn');
  });

  it('recognises saving without a plan', () => {
    expect(savingCellStatus(0, 20000, true)).toBe('unplanned');
  });

  it('treats a negative plan as a planned withdrawal', () => {
    expect(savingCellStatus(-500000, -500000, true)).toBe('done');
    expect(savingCellStatus(-500000, -200000, true)).toBe('partial');
    expect(savingCellStatus(-500000, null, false)).toBe('planned');
    expect(savingCellStatus(-500000, null, true)).toBe('missed');
  });
});

describe('savingFillPct', () => {
  it('leaves an untouched plan as an empty track', () => {
    expect(savingFillPct(50000, null, 'planned')).toBe(0);
    expect(savingFillPct(0, null, 'empty')).toBe(0);
  });

  it('fills a partial month by its share of the plan, never invisibly thin', () => {
    expect(savingFillPct(50000, 25000, 'partial')).toBe(50);
    expect(savingFillPct(500000, 1000, 'partial')).toBe(6);
    expect(savingFillPct(-500000, -200000, 'partial')).toBe(40);
  });

  it('fills settled months completely — the colour carries the meaning', () => {
    expect(savingFillPct(50000, 90000, 'done')).toBe(100);
    expect(savingFillPct(50000, null, 'missed')).toBe(100);
    expect(savingFillPct(50000, -10000, 'withdrawn')).toBe(100);
  });
});

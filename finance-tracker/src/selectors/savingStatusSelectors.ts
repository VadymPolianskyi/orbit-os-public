/**
 * What a Poupança grid cell says about one wallet in one month. Nothing here is
 * ticked by hand: the plan is what the user typed, and `realized` is what
 * actually happened — the Investment sync for a connected wallet, otherwise the
 * movement log. `null` means nothing happened at all.
 *
 * - `empty`     no plan, nothing happened
 * - `planned`   a plan for this month or later, nothing yet — still on time
 * - `missed`    a plan for a month already over, and nothing (net) went in
 * - `partial`   some of the plan went in
 * - `done`      the plan was met or beaten
 * - `unplanned` money went in without a plan
 * - `withdrawn` the month nets negative — more came out than went in
 */
export type SavingStatus = 'empty' | 'planned' | 'missed' | 'partial' | 'done' | 'unplanned' | 'withdrawn';

export function savingCellStatus(planned: number, realized: number | null, monthIsOver: boolean): SavingStatus {
  const real = realized ?? 0;
  // A planned withdrawal (negative plan) is met by taking at least that much out.
  if (planned < 0) {
    if (real <= planned) return 'done';
    if (real < 0) return 'partial';
    return monthIsOver ? 'missed' : 'planned';
  }
  if (real < 0) return 'withdrawn';
  if (planned === 0) return real > 0 ? 'unplanned' : 'empty';
  if (real >= planned) return 'done';
  if (real > 0) return 'partial';
  return monthIsOver ? 'missed' : 'planned';
}

/**
 * How full the cell's load bar is, 0–100. Partial fills by share of the plan
 * (with a sliver minimum so a small start is still visible); every settled
 * state — done, missed, net withdrawal — fills the whole cell in its colour,
 * because the colour is the message there, not the level. A plan still in
 * progress with nothing in is the empty track.
 */
export function savingFillPct(planned: number, realized: number | null, status: SavingStatus): number {
  switch (status) {
    case 'empty':
    case 'planned':
      return 0;
    case 'partial':
      return Math.min(100, Math.max(6, Math.round(((realized ?? 0) / planned) * 100)));
    default:
      return 100;
  }
}

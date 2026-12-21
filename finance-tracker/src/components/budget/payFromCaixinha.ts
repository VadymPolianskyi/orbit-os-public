/**
 * What the pay dialog pre-fills as "taken from" one caixinha.
 *
 * Money reserved for a bill is taken only when this payment settles the bill,
 * or when the dialog was opened from that caixinha. A partial payment (an
 * advance on next month's fatura, paid from elsewhere) starts at zero: it once
 * pre-filled R$ 224,97 from «Compras no ML» on a R$ 300 Nubank advance paid
 * from the car savings, and the reservations looked paid a month early.
 */
export function caixinhaPrefill(o: {
  reservedHere: number;
  balance: number;
  left: number;
  preferred: boolean;
  settlesBill: boolean;
}): number {
  const suggestion = o.preferred ? (o.reservedHere > 0 ? o.reservedHere : o.balance) : o.settlesBill ? o.reservedHere : 0;
  return Math.max(0, Math.min(suggestion, o.balance, o.left));
}

import { useState, useRef, useEffect, type ChangeEvent } from 'react';
import { parseDecimal, formatEditableNumber } from '../../utils/formatters';

interface Props {
  value: number;
  onChange: (n: number) => void;
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
}

// Decimal input for asset quantities/prices — unlike finance-tracker's
// AmountInput (integer centavos), these values are genuinely fractional
// (e.g. 0.00034567 BTC), so this keeps the raw typed string during editing
// (so "5." or a trailing "," while mid-type never gets reformatted out from
// under the user) while still committing a parsed value to `onChange` on
// every keystroke — not deferred to blur.
//
// It used to commit only on blur. That silently dropped the last-typed value
// of any field submitted via Enter: pressing Enter inside a text input
// submits the form directly without blurring it first (the input keeps
// focus), so `handleBlur` — the only place that ever called `onChange` —
// never ran, and the field's freshly-typed number was never written to the
// parent's state at all; the form read whatever `value` already was (0 for
// a never-touched field). This is exactly what made TransactionForm's
// Commission field — typically the last one typed before hitting Enter to
// save quickly — disappear from a lot of trades: the Buy/Sell pair got
// created since Amount/Rate are usually blurred by tabbing/clicking between
// fields, but Commission's own just-typed value silently reverted to 0, so
// no commission leg was created at all. Don't move this back to blur-only.
export function NumberInput({ value, onChange, className = '', placeholder = '0', autoFocus }: Props) {
  const [raw, setRaw] = useState('');
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const displayed = editing ? raw : value !== 0 ? formatEditableNumber(value) : '';

  function handleFocus() {
    setEditing(true);
    setRaw(value !== 0 ? formatEditableNumber(value) : '');
  }

  // parseDecimal handles both "1.234,56" and "1,234.56" (and a lone ',' or
  // '.' as the decimal) — a plain replace(',', '.') only swapped the first
  // comma, so "1.234,56" parsed as 1.234 and "1,234,567" as 1.234.
  function commit(rawValue: string) {
    onChange(parseDecimal(rawValue));
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const next = e.target.value.replace(/[^0-9.,]/g, '');
    setRaw(next);
    commit(next);
  }

  function handleBlur() {
    setEditing(false);
  }

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      value={displayed}
      placeholder={placeholder}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      className={`border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 ${className}`}
    />
  );
}

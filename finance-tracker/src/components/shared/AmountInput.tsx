import { useState, useRef, useEffect } from 'react';
import { formatCurrency, parseBRL } from '../../utils/formatters';

interface Props {
  value: number; // centavos (may be negative when allowNegative is true)
  onChange: (centavos: number) => void;
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
  allowNegative?: boolean;
  // By default a value of exactly 0 displays as blank (placeholder-like) —
  // fine everywhere a 0 just means "not entered yet". Some callers (e.g. a
  // per-month override that can legitimately BE zero, distinct from "no
  // override") need 0 to render as "R$ 0,00" like any other real value.
  showZero?: boolean;
  // What the typed amount is denominated in — only the display symbol changes,
  // the value is always minor units. Defaults to BRL; a foreign savings wallet
  // passes its own, so a USD field doesn't render "R$ 98,00".
  currency?: string;
  'aria-label'?: string;
}

export function AmountInput({ value, onChange, className = '', placeholder = 'R$ 0,00', autoFocus, allowNegative, showZero, currency = 'BRL', 'aria-label': ariaLabel }: Props) {
  const [raw, setRaw] = useState('');
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const displayed = editing ? raw : (value !== 0 || showZero ? formatCurrency(value, currency) : '');

  function handleFocus() {
    setEditing(true);
    setRaw(value !== 0 || showZero ? (value / 100).toFixed(2).replace('.', ',') : '');
  }

  function handleBlur() {
    setEditing(false);
    const parsed = parseBRL(raw);
    onChange(parsed);
  }

  // '.' is kept (not stripped) so a numpad decimal point survives typing —
  // parseBRL on blur decides whether each ','/'.' is a decimal or thousands mark.
  // The parsed value is also committed on every keystroke, not only on blur:
  // pressing Enter submits the form before blur fires, which used to drop the
  // amount the user just typed.
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    let next: string;
    if (allowNegative) {
      const isNeg = e.target.value.startsWith('-');
      const digits = e.target.value.replace(/[^0-9,.]/g, '');
      next = isNeg ? '-' + digits : digits;
    } else {
      next = e.target.value.replace(/[^0-9,.]/g, '');
    }
    setRaw(next);
    onChange(parseBRL(next));
  }

  return (
    <input
      ref={inputRef}
      type="text"
      aria-label={ariaLabel}
      inputMode="decimal"
      value={displayed}
      placeholder={placeholder}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      className={`border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 ${className}`}
    />
  );
}

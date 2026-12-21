interface Props {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}

export function DatePicker({ label, value, onChange, required }: Props) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{label}</span>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
      />
    </label>
  );
}

import { useId } from 'react';

const inputClass = 'print:hidden w-full min-w-0 rounded border border-slate-600 bg-slate-950 px-2 py-2 text-sm text-white';
const labelClass = 'mt-2 grid gap-1 text-xs text-slate-300 print:mt-1 print:block print:break-inside-avoid';

function PrintedValue({ value }: { value: string }) {
  return <span className="hidden whitespace-pre-wrap [overflow-wrap:anywhere] print:inline">{value || 'Not entered'}</span>;
}

type FieldProps = { label: string; value: string; update: (value: string) => void };

export function ShortlistField({ label, value, update, type = 'text', maxLength = 180 }: FieldProps & {
  type?: 'text' | 'url' | 'date'; maxLength?: number;
}) {
  const id = useId();
  return <div className={labelClass}>
    <label className="print:mr-2 print:font-semibold" htmlFor={id}>{label}</label>
    <input id={id} className={inputClass} type={type} maxLength={maxLength} value={value} onChange={(event) => update(event.target.value)} />
    <PrintedValue value={value} />
  </div>;
}

export function ShortlistSelect<T extends string>({ label, value, update, options }: {
  label: string; value: T; update: (value: T) => void; options: Readonly<Record<T, string>>;
}) {
  const id = useId();
  return <div className={labelClass}>
    <label className="print:mr-2 print:font-semibold" htmlFor={id}>{label}</label>
    <select id={id} className={inputClass} value={value} onChange={(event) => update(event.target.value as T)}>
      {(Object.keys(options) as T[]).map((key) => <option key={key} value={key}>{options[key]}</option>)}
    </select>
    <PrintedValue value={options[value]} />
  </div>;
}

export function ShortlistNotes({ label, value, update }: FieldProps) {
  const id = useId();
  return <div className="mt-4 grid gap-1 text-xs print:mt-2 print:gap-0">
    <label className="print:hidden" htmlFor={id}>{label}</label>
    <textarea id={id} className={inputClass} maxLength={1000} value={value} onChange={(event) => update(event.target.value)} />
    <PrintedValue value={`${label}: ${value || 'None entered'}`} />
  </div>;
}

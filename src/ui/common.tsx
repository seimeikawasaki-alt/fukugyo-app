import { useEffect, useState, type ReactNode, type Ref } from 'react';

export const yen = (n: number) => `${n < 0 ? '−' : ''}¥${Math.abs(Math.round(n)).toLocaleString('ja-JP')}`;
export const num = (n: number) => Math.round(n).toLocaleString('ja-JP');

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function jpDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

/** 'YYYY-MM' を delta か月ずらす */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** 申告の対象年の初期値：1〜3月は前年、それ以外は今年 */
export function defaultFilingYear(): number {
  const d = new Date();
  return d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear();
}

/** 金額入力（数字キーボード、カンマ表示） */
export function AmountInput({ value, onChange, autoFocus, label = '金額', inputRef }: { value: number | ''; onChange: (v: number | '') => void; autoFocus?: boolean; label?: string; inputRef?: Ref<HTMLInputElement> }) {
  return (
    <input
      ref={inputRef}
      className="amount"
      inputMode="numeric"
      aria-label={label}
      placeholder="0"
      autoFocus={autoFocus}
      value={value === '' ? '' : value.toLocaleString('ja-JP')}
      onChange={(e) => {
        const digits = e.target.value.normalize('NFKC').replace(/[^\d]/g, '');
        onChange(digits === '' ? '' : Math.min(Number(digits), 999_999_999));
      }}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </label>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <b>{title}</b>
          <button onClick={onClose}>閉じる</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** ちょっとした説明を開閉する「？」 */
export function Help({ children, label = '？ これは何？' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" className="help" onClick={() => setOpen(!open)} aria-expanded={open}>
        {label}
      </button>
      {open && <div className="card small">{children}</div>}
    </div>
  );
}

export interface ToastState {
  text: string;
  action?: { label: string; run: () => void };
}

export function Toast({ toast, onDone }: { toast: ToastState | null; onDone: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDone, 5000);
    return () => clearTimeout(t);
  }, [toast, onDone]);
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <span>{toast.text}</span>
      {toast.action && (
        <button
          onClick={() => {
            toast.action!.run();
            onDone();
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

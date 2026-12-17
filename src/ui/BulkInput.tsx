import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, deleteEntry, learnRule, learnedRules, newId, nowIso, saveEntry, type AppSettings } from '../db/db';
import { EXPENSE_ACCOUNTS, getAccount } from '../domain/accounts';
import { buildBulkEntry, bulkAccount, daysInMonth } from '../domain/bulk';
import { businessAmount } from '../domain/journal';
import type { PayMethod } from '../domain/types';
import { AmountInput, Seg, defaultFilingYear, shiftMonth, today, yen, type ToastState } from './common';
import { useEntries } from './useBooks';

type Kind = 'expense' | 'payment';

/** 過去の分を月ごとに「日・金額・内容」で続けて入れる画面 */
export function BulkInput({ settings, onToast }: { settings: AppSettings; onToast: (t: ToastState) => void }) {
  const entries = useEntries();
  const closed = useLiveQuery(() => db.closedMonths.toArray(), [], []);
  const learned = useLiveQuery(learnedRules, [], {});
  const thisMonth = today().slice(0, 7);

  const [kind, setKind] = useState<Kind>('expense');
  const [month, setMonth] = useState(() => `${defaultFilingYear()}-01`);
  const [payMethod, setPayMethod] = useState<PayMethod>('cash');
  const [day, setDay] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [text, setText] = useState('');
  const [account, setAccount] = useState('');
  const [error, setError] = useState('');
  const dayRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const rows = useMemo(
    () => entries.filter((e) => e.kind === kind && e.date.startsWith(month)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt < b.createdAt ? -1 : 1)),
    [entries, kind, month],
  );
  const total = rows.reduce((s, e) => s + (e.kind === 'expense' ? businessAmount(e) : e.kind === 'payment' ? e.received : 0), 0);
  const candidate = kind === 'expense' ? bulkAccount(text, null, learned) : null;
  const isClosed = closed.some((c) => c.month === month);
  const [, m] = month.split('-').map(Number);

  async function add(ev: FormEvent) {
    ev.preventDefault();
    const r = buildBulkEntry(
      { kind, month, day: day === '' ? '' : Number(day), amount, text, account: account || null, payMethod },
      { id: newId(), now: nowIso(), learned, phoneEnabled: settings.phoneEnabled, phoneRatio: settings.phoneRatio },
    );
    if (!r.ok) {
      setError(r.error);
      return;
    }
    await saveEntry(r.entry);
    if (r.entry.kind === 'expense' && account && r.entry.vendor) await learnRule(r.entry.vendor, account);
    setError('');
    setAmount('');
    setText('');
    setAccount('');
    // 日は残して選択状態に（同じ日が続くときはそのまま金額へ）
    dayRef.current?.focus();
    dayRef.current?.select();
  }

  function onDay(v: string) {
    const d = v.normalize('NFKC').replace(/\D/g, '').slice(0, 2);
    setDay(d);
    // 2桁、または4〜9の1桁なら日が決まるので金額へ進む
    if (d.length === 2 || /^[4-9]$/.test(d)) amountRef.current?.focus();
  }

  async function remove(id: string) {
    const before = await deleteEntry(id);
    onToast({ text: '削除しました', action: before ? { label: '元に戻す', run: () => saveEntry(before) } : undefined });
  }

  function moveMonth(delta: number) {
    setMonth((cur) => shiftMonth(cur, delta));
    setError('');
  }

  return (
    <div>
      <p className="sub" style={{ marginTop: 0 }}>日・金額・内容を入れて「追加」。続けて次の取引を入れられます。</p>
      <div style={{ marginBottom: 12 }}>
        <Seg value={kind} onChange={(v) => { setKind(v); setError(''); setAmount(''); setText(''); setAccount(''); }} options={[{ value: 'expense', label: '支払った' }, { value: 'payment', label: '入金された' }]} />
      </div>

      <div className="month-nav">
        <button type="button" onClick={() => moveMonth(-1)} aria-label="前の月">‹</button>
        <b>{month.slice(0, 4)}年{m}月</b>
        <button type="button" onClick={() => moveMonth(1)} disabled={month >= thisMonth} aria-label="次の月">›</button>
      </div>

      {isClosed && <div className="card warn small">この月は締め済みです。追加すると締めた後の変更になります。</div>}

      <form className="card" onSubmit={add}>
        {kind === 'expense' && (
          <div style={{ marginBottom: 12 }}>
            <Seg value={payMethod} onChange={setPayMethod} options={[{ value: 'cash', label: '現金' }, { value: 'card', label: 'カード' }]} />
          </div>
        )}
        <div className="bulk-row">
          <label className="field">
            <span>日</span>
            <input
              ref={dayRef}
              inputMode="numeric"
              enterKeyHint="next"
              placeholder={`1〜${daysInMonth(month)}`}
              value={day}
              onChange={(e) => onDay(e.target.value)}
              aria-label={`${m}月の何日`}
              autoFocus
            />
          </label>
          <label className="field">
            <span>{kind === 'expense' ? '払った金額' : '振り込まれた金額'}</span>
            <AmountInput inputRef={amountRef} value={amount} onChange={setAmount} label={kind === 'expense' ? '払った金額' : '振り込まれた金額'} />
          </label>
        </div>
        <label className="field">
          <span>{kind === 'expense' ? '内容（お店・用途）' : '入金元'}</span>
          <input type="text" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === 'expense' ? '例：JR 新宿→渋谷' : '例：〇〇株式会社'} />
        </label>
        {kind === 'expense' && (
          <label className="field">
            <span>何に使った？</span>
            <select value={account} onChange={(e) => setAccount(e.target.value)}>
              <option value="">おまかせ（候補：{getAccount(candidate!).label}）</option>
              {EXPENSE_ACCOUNTS.map((a) => (
                <option key={a.id} value={a.id}>{a.label}（{a.examples}）</option>
              ))}
            </select>
          </label>
        )}
        {error && <div className="card warn small" role="alert">{error}</div>}
        <button type="submit" className="btn primary">追加</button>
        {kind === 'expense' && <div className="hint">「おまかせ」で入れたものは確認待ちになります。あとで「明細」で見直してください。</div>}
        {kind === 'payment' && <div className="hint">振込手数料などが差し引かれた入金は、ふつうの「入金された」から入れてください。</div>}
      </form>

      <h2>{m}月の{kind === 'expense' ? '支払い' : '入金'}（{rows.length}件・{yen(total)}）</h2>
      {rows.length === 0 ? (
        <p className="small">まだありません</p>
      ) : (
        <div className="list">
          {rows.map((e) => (
            <div className="item" key={e.id}>
              <div className="main">
                <div className="title">
                  {Number(e.date.slice(8))}日　{e.kind === 'expense' ? e.vendor || getAccount(e.account).label : e.kind === 'payment' ? e.client || '入金' : ''}
                </div>
                <div className="meta">
                  {e.kind === 'expense' && `${getAccount(e.account).label}${e.businessRatio < 100 ? `・事業${e.businessRatio}%` : ''}${e.status === 'unconfirmed' ? '・確認待ち' : ''}`}
                  {e.kind === 'payment' && (e.invoiceId ? '請求の入金' : '入金')}
                </div>
              </div>
              <div className="amt">{yen(e.kind === 'expense' ? businessAmount(e) : e.kind === 'payment' ? e.received : 0)}</div>
              <button type="button" className="del" onClick={() => remove(e.id)} aria-label="この取引を削除">削除</button>
            </div>
          ))}
        </div>
      )}

      {month < thisMonth && (
        <button type="button" className="btn" style={{ marginTop: 16 }} onClick={() => { moveMonth(1); setDay(''); dayRef.current?.focus(); }}>
          次の月（{shiftMonth(month, 1).slice(0, 4)}年{Number(shiftMonth(month, 1).slice(5))}月）へ ›
        </button>
      )}
    </div>
  );
}

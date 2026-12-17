import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, saveEntry, nowIso, type AppSettings } from '../db/db';
import { getAccount } from '../domain/accounts';
import { businessAmount, toJournals } from '../domain/journal';
import { monthly } from '../domain/reports';
import { groupByDay } from '../domain/listGroup';
import type { Entry } from '../domain/types';
import { useEntries } from './useBooks';
import { EntryForm } from './forms';
import { Seg, Sheet, shiftMonth, yen, today, type ToastState } from './common';

function describe(e: Entry): { icon: string; title: string; meta: string; amount: string; plus: boolean } {
  if (e.kind === 'expense') {
    const a = getAccount(e.account);
    return {
      icon: e.receiptId ? '📷' : e.recurringId ? '🔁' : '💴',
      title: e.vendor || e.memo || a.label || a.name,
      meta: `${e.recurringId ? '毎月の固定費・' : ''}${a.label}${e.businessRatio < 100 ? `・副業分${e.businessRatio}%` : ''}・${e.payMethod === 'cash' ? '現金' : 'カード'}`,
      amount: `−${yen(businessAmount(e))}`,
      plus: false,
    };
  }
  if (e.kind === 'invoice') {
    return { icon: '🧾', title: e.client || '請求', meta: `請求${e.adjustment ? `・調整 ${yen(e.adjustment)}` : ''}`, amount: yen(e.amount - e.adjustment), plus: true };
  }
  return { icon: '🏦', title: e.client || '入金', meta: `入金${e.withholding ? `・源泉徴収 ${yen(e.withholding)}` : ''}${e.fee ? `・手数料 ${yen(e.fee)}` : ''}`, amount: yen(e.received), plus: true };
}

export function ListScreen({ settings, onToast, initialFilter, initialMonth, initialAccount, accountYear }: { settings: AppSettings; onToast: (t: ToastState) => void; initialFilter?: 'unconfirmed'; initialMonth?: string; initialAccount?: string; accountYear?: number }) {
  const entries = useEntries();
  const closed = useLiveQuery(() => db.closedMonths.toArray(), [], []);
  const [filter, setFilter] = useState<'all' | 'unconfirmed'>(initialFilter ?? 'all');
  const [month, setMonth] = useState(initialMonth ?? today().slice(0, 7));
  const [editing, setEditing] = useState<Entry | null>(null);
  const [account, setAccount] = useState(initialAccount);
  const aYear = accountYear ?? Number(today().slice(0, 4));

  const isClosed = closed.some((c) => c.month === month);
  const inMonth = entries.filter((e) => e.date.startsWith(month)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const byAccount = account ? entries.filter((e) => e.kind === 'expense' && e.account === account && e.date.startsWith(`${aYear}-`)) : [];
  const shown = account ? byAccount : filter === 'all' ? inMonth : entries.filter((e) => e.status === 'unconfirmed').sort((a, b) => (a.date < b.date ? 1 : -1));
  const groups = groupByDay(shown);
  // 月のまとめ（帳簿と同じ計算：売上は請求・入金から、経費は事業分）
  const journals = useMemo(() => toJournals(entries), [entries]);
  const mSum = monthly(journals, Number(month.slice(0, 4)))[Number(month.slice(5)) - 1];
  const accountTotal = byAccount.reduce((s, e) => s + (e.kind === 'expense' ? businessAmount(e) : 0), 0);
  const unconfirmedInMonth = inMonth.filter((e) => e.status === 'unconfirmed');

  async function confirm(e: Entry) {
    await saveEntry({ ...e, status: 'confirmed' });
  }

  async function closeMonth() {
    await db.closedMonths.put({ month, closedAt: nowIso() });
    onToast({ text: `${Number(month.slice(5))}月を締めました。バックアップもしておきましょう` });
  }

  return (
    <div>
      <h1>明細</h1>
      {account ? (
        <div className="card action ls-filter">
          <span>
            <b>{getAccount(account).label ?? getAccount(account).name}</b>の記録（{aYear}年）
            <span className="sub" style={{ display: 'block' }}>{byAccount.length}件・合計 {yen(accountTotal)}</span>
          </span>
          <button type="button" className="btn small-btn" onClick={() => setAccount(undefined)}>解除</button>
        </div>
      ) : (
      <div style={{ marginBottom: 12 }}>
        <Seg value={filter} onChange={setFilter} options={[{ value: 'all', label: '月ごと' }, { value: 'unconfirmed', label: `確認待ち（${entries.filter((e) => e.status === 'unconfirmed').length}）` }]} />
      </div>

      )}

      {!account && filter === 'all' && (
        <div className="month-nav">
          <button aria-label="前の月" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <b>
            {month.slice(0, 4)}年{Number(month.slice(5))}月 {isClosed && <span className="badge ok">締め済み</span>}
          </b>
          <button aria-label="次の月" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
      )}

      {!account && filter === 'all' && (
        <div className="ls-sum" aria-label="この月のまとめ">
          <div><span>売上</span><b className="plus">{yen(mSum.sales)}</b></div>
          <div><span>経費</span><b>{yen(mSum.expenses)}</b></div>
          <div><span>もうけ</span><b>{yen(mSum.sales - mSum.expenses)}</b></div>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="card sub">{account ? 'この項目の記録はありません' : filter === 'all' ? 'この月の記録はありません' : '確認待ちはありません'}</div>
      ) : (
        <div>
          {groups.map((g) => (
            <section key={g.date} aria-label={g.label}>
              <div className="ls-day">{g.label}<span>{g.items.length}件</span></div>
              <div className="list">
                {g.items.map((e) => {
                  const d = describe(e);
                  return (
                    <div className="item" key={e.id}>
                      <span style={{ fontSize: 22 }} aria-hidden>{d.icon}</span>
                      <button className="main" onClick={() => setEditing(e)}>
                        <div className="title">{d.title}</div>
                        <div className="meta">{d.meta}</div>
                      </button>
                      <div style={{ textAlign: 'right' }}>
                        <div className={`amt ${d.plus ? 'plus' : ''}`}>{d.amount}</div>
                        {e.status === 'unconfirmed' ? (
                          <button className="copy" style={{ marginTop: 4 }} onClick={() => confirm(e)}>確定</button>
                        ) : (
                          <span className="badge ok">✓ 確定</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {!account && filter === 'unconfirmed' && shown.length > 1 && (
        <button className="btn" style={{ marginTop: 12 }} onClick={() => Promise.all(shown.map(confirm))}>
          内容を確認したので、すべて確定する
        </button>
      )}

      {!account && filter === 'all' && inMonth.length > 0 && !isClosed && (
        <div className="card" style={{ marginTop: 16 }}>
          <b>この月を締める</b>
          <div className="sub">入力もれがないか確認できたら締めましょう。締めた後に直すと、修正の記録が残ります。</div>
          {unconfirmedInMonth.length > 0 && <div className="card warn small" style={{ marginTop: 8 }}>確認待ちが{unconfirmedInMonth.length}件あります。先に確定してください。</div>}
          <button className="btn primary" style={{ marginTop: 12 }} disabled={unconfirmedInMonth.length > 0} onClick={closeMonth}>
            {Number(month.slice(5))}月を締める
          </button>
        </div>
      )}

      {editing && (
        <Sheet title="記録を直す" onClose={() => setEditing(null)}>
          {closed.some((c) => c.month === editing.date.slice(0, 7)) && <div className="card warn small">締め済みの月です。直すと修正の記録が残ります。</div>}
          <EntryForm
            entry={editing}
            settings={settings}
            onDone={(t) => {
              setEditing(null);
              if (t) onToast(t);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}

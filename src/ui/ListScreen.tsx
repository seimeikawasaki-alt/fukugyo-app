import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, saveEntry, nowIso, type AppSettings } from '../db/db';
import { getAccount } from '../domain/accounts';
import { businessAmount } from '../domain/journal';
import type { Entry } from '../domain/types';
import { useEntries } from './useBooks';
import { EntryForm } from './forms';
import { Seg, Sheet, yen, today, type ToastState } from './common';

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

function describe(e: Entry): { icon: string; title: string; meta: string; amount: string; plus: boolean } {
  if (e.kind === 'expense') {
    const a = getAccount(e.account);
    return {
      icon: e.receiptId ? '📷' : '💴',
      title: e.vendor || e.memo || a.label || a.name,
      meta: `${a.label}${e.businessRatio < 100 ? `・事業${e.businessRatio}%` : ''}・${e.payMethod === 'cash' ? '現金' : 'カード'}`,
      amount: `−${yen(businessAmount(e))}`,
      plus: false,
    };
  }
  if (e.kind === 'invoice') {
    return { icon: '🧾', title: e.client || '請求', meta: `請求${e.adjustment ? `・調整 ${yen(e.adjustment)}` : ''}`, amount: yen(e.amount - e.adjustment), plus: true };
  }
  return { icon: '🏦', title: e.client || '入金', meta: `入金${e.fee ? `・手数料 ${yen(e.fee)}` : ''}`, amount: yen(e.received), plus: true };
}

export function ListScreen({ settings, onToast, initialFilter, initialMonth }: { settings: AppSettings; onToast: (t: ToastState) => void; initialFilter?: 'unconfirmed'; initialMonth?: string }) {
  const entries = useEntries();
  const closed = useLiveQuery(() => db.closedMonths.toArray(), [], []);
  const [filter, setFilter] = useState<'all' | 'unconfirmed'>(initialFilter ?? 'all');
  const [month, setMonth] = useState(initialMonth ?? today().slice(0, 7));
  const [editing, setEditing] = useState<Entry | null>(null);

  const isClosed = closed.some((c) => c.month === month);
  const inMonth = entries.filter((e) => e.date.startsWith(month)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const shown = filter === 'all' ? inMonth : entries.filter((e) => e.status === 'unconfirmed').sort((a, b) => (a.date < b.date ? 1 : -1));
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
      <h1>一覧</h1>
      <div style={{ marginBottom: 12 }}>
        <Seg value={filter} onChange={setFilter} options={[{ value: 'all', label: '月ごと' }, { value: 'unconfirmed', label: `確認待ち（${entries.filter((e) => e.status === 'unconfirmed').length}）` }]} />
      </div>

      {filter === 'all' && (
        <div className="month-nav">
          <button aria-label="前の月" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <b>
            {month.slice(0, 4)}年{Number(month.slice(5))}月 {isClosed && <span className="badge ok">締め済み</span>}
          </b>
          <button aria-label="次の月" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
      )}

      {shown.length === 0 ? (
        <div className="card sub">{filter === 'all' ? 'この月の記録はありません' : '確認待ちはありません'}</div>
      ) : (
        <div className="list">
          {shown.map((e) => {
            const d = describe(e);
            return (
              <div className="item" key={e.id}>
                <span style={{ fontSize: 22 }} aria-hidden>{d.icon}</span>
                <button className="main" onClick={() => setEditing(e)}>
                  <div className="title">{d.title}</div>
                  <div className="meta">
                    {Number(e.date.slice(5, 7))}/{Number(e.date.slice(8))}・{d.meta}
                  </div>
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
      )}

      {filter === 'unconfirmed' && shown.length > 1 && (
        <button className="btn" style={{ marginTop: 12 }} onClick={() => Promise.all(shown.map(confirm))}>
          内容を確認したので、すべて確定する
        </button>
      )}

      {filter === 'all' && inMonth.length > 0 && !isClosed && (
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

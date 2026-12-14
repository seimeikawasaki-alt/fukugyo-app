import { useMemo } from 'react';
import { ALL_ACCOUNTS, getAccount } from '../domain/accounts';
import { ledger, type BalanceSheet, type ProfitLoss } from '../domain/reports';
import type { JournalEntry } from '../domain/types';
import { num } from './common';

/**
 * 帳簿を画面で読みやすく見せるための表示（スマホ向け）。
 * 印刷・PDF用の表は ReportScreen 側に残し、こちらは画面だけに出す。
 */

const byName = new Map(ALL_ACCOUNTS.map((a) => [a.name, a]));

/** 項目名（正式名）と、その意味（日常の言葉）と金額を1行で */
function Line({ name, desc, value, strong, tone }: { name: string; desc?: string; value: number; strong?: boolean; tone?: 'total' | 'result' }) {
  return (
    <div className={`bk-line ${tone ?? ''}`}>
      <span className="bk-name">
        {strong ? <b>{name}</b> : name}
        {desc && <span className="bk-desc">{desc}</span>}
      </span>
      <span className="bk-val">{num(value)}<span className="bk-yen">円</span></span>
    </div>
  );
}

const descOf = (name: string) => {
  if (name === '青色申告特別控除前の所得金額') return '今年のもうけ（控除を引く前）';
  return byName.get(name)?.label;
};

export function StatementsView({ year, pl, bs }: { year: number; pl: ProfitLoss; bs: BalanceSheet }) {
  const balanced = bs.totalAssets === bs.totalLiabilitiesEquity;
  return (
    <div>
      <div className="card">
        <div className="bk-head">
          <b>損益計算書</b>
          <span className="small">{year}年1月1日〜12月31日・1年間のもうけの計算</span>
        </div>
        <div className="bk-group">収入</div>
        <Line name="売上（収入）金額" value={pl.sales} />
        <div className="bk-group">経費（{pl.expenses.length}項目）</div>
        {pl.expenses.length === 0 && <div className="small bk-empty">経費の記録はありません</div>}
        {pl.expenses.map((e) => (
          <Line key={e.account} name={e.name} desc={getAccount(e.account).label} value={e.amount} />
        ))}
        <Line name="経費の合計" value={pl.totalExpenses} strong tone="total" />
        <Line name="差引金額（もうけ）" desc="売上 − 経費の合計" value={pl.income} strong tone="result" />
      </div>

      <div className="card">
        <div className="bk-head">
          <b>貸借対照表</b>
          <span className="small">{year}年12月31日時点・お金の出どころと行き先</span>
        </div>
        <div className="bk-group">資産</div>
        {bs.assets.map((a) => (
          <Line key={a.name} name={a.name} desc={descOf(a.name)} value={a.amount} />
        ))}
        <Line name="資産の合計" value={bs.totalAssets} strong tone="total" />
        <div className="bk-group">負債・資本</div>
        {bs.liabilitiesEquity.map((a) => (
          <Line key={a.name} name={a.name} desc={descOf(a.name)} value={a.amount} />
        ))}
        <Line name="負債・資本の合計" value={bs.totalLiabilitiesEquity} strong tone="total" />
        <div className={`small bk-check ${balanced ? 'ok' : 'ng'}`}>
          {balanced ? '✓ 資産の合計と、負債・資本の合計が一致しています' : '資産の合計と、負債・資本の合計が一致していません。記録を確認してください'}
        </div>
      </div>
    </div>
  );
}

export function JournalView({ journals }: { journals: JournalEntry[] }) {
  const months = useMemo(() => {
    const m = new Map<string, JournalEntry[]>();
    for (const j of journals) {
      const key = j.date.slice(0, 7);
      m.set(key, [...(m.get(key) ?? []), j]);
    }
    return [...m.entries()];
  }, [journals]);

  if (journals.length === 0) return <div className="card sub">記録がありません</div>;
  return (
    <div>
      <p className="small">1件の取引を、左（借方）と右（貸方）に分けて書いたものです。左右の合計はいつも同じになります。</p>
      {months.map(([month, js]) => (
        <div key={month}>
          <div className="bk-month">{Number(month.slice(5))}月<span className="small">（{js.length}件）</span></div>
          {js.map((j, i) => {
            const total = j.debit.reduce((s, l) => s + l.amount, 0);
            return (
              <div className="card bk-entry" key={`${j.date}-${i}`}>
                <div className="bk-entry-head">
                  <span>
                    <b>{Number(j.date.slice(5, 7))}/{Number(j.date.slice(8))}</b>
                    <span className="bk-memo">{j.memo || '（摘要なし）'}</span>
                  </span>
                  <span className="bk-val">{num(total)}<span className="bk-yen">円</span></span>
                </div>
                <div className="bk-sides">
                  {(['debit', 'credit'] as const).map((side) => (
                    <div key={side}>
                      <div className="bk-side">{side === 'debit' ? '借方（左）' : '貸方（右）'}</div>
                      {j[side].map((l, k) => (
                        <div className="bk-acc" key={k}>
                          <span>{getAccount(l.account).name}</span>
                          <b>{num(l.amount)}</b>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function LedgerView({ journals, account }: { journals: JournalEntry[]; account: string }) {
  const acc = getAccount(account);
  const plusOnDebit = acc.type === 'asset' || acc.type === 'expense';
  const rows = ledger(journals, account);
  const up = rows.reduce((s, r) => s + (plusOnDebit ? r.debit : r.credit), 0);
  const down = rows.reduce((s, r) => s + (plusOnDebit ? r.credit : r.debit), 0);
  const last = rows.length ? rows[rows.length - 1].balance : 0;

  return (
    <div>
      <div className="card">
        <div className="bk-head">
          <b>{acc.name}</b>
          {acc.label && <span className="small">{acc.label}</span>}
        </div>
        <Line name="増えた合計" value={up} />
        <Line name="減った合計" value={down} />
        <Line name="年末の残高" value={last} strong tone="result" />
      </div>
      {rows.length === 0 && <div className="card sub">この項目の記録はありません</div>}
      <div className="list">
        {rows.map((r, i) => {
          const plus = plusOnDebit ? r.debit > 0 : r.credit > 0;
          const amount = r.debit || r.credit;
          return (
            <div className="item bk-ledger" key={i}>
              <div className="main" style={{ minWidth: 0 }}>
                <div className="title">{r.memo || '（摘要なし）'}</div>
                <div className="meta">{Number(r.date.slice(5, 7))}/{Number(r.date.slice(8))}・相手：{r.counter}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className={`amt ${plus ? 'plus' : ''}`}>{plus ? '+' : '−'}{num(amount)}</div>
                <div className="meta">残高 {num(r.balance)}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

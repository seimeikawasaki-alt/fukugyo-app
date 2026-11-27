import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type AppSettings } from '../db/db';
import { getYearConfig } from '../domain/taxConfig';
import { toJournals } from '../domain/journal';
import { compareWithLastYear, changePercent, type Totals } from '../domain/compare';
import { useBooks } from './useBooks';
import { yen, jpDate, today } from './common';
import type { Tab } from './App';

interface Props {
  settings: AppSettings;
  go: (tab: Tab, opts?: { filter?: 'unconfirmed'; month?: string }) => void;
}

function diffText(cur: number, prev: number): string {
  if (cur === prev) return '前年と同じ';
  const p = changePercent(cur, prev);
  if (p === null) return prev === 0 ? '前年は0円' : `前年より${yen(cur - prev)}`;
  if (p === 0) return '前年とほぼ同じ';
  return `前年より${Math.abs(p)}%${p > 0 ? '増' : '減'}`;
}

function CompareRows({ cur, prev }: { cur: Totals; prev: Totals }) {
  const rows: [string, number, number][] = [
    ['売上', cur.sales, prev.sales],
    ['経費', cur.expenses, prev.expenses],
    ['もうけ', cur.income, prev.income],
  ];
  return (
    <>
      {rows.map(([label, c, p]) => (
        <div className="kv" key={label}>
          <span className="k">
            {label}
            <span className="small" style={{ display: 'block' }}>前年 {yen(p)}</span>
          </span>
          <span style={{ textAlign: 'right' }}>
            <span className="v">{yen(c)}</span>
            <span className="small" style={{ display: 'block' }}>{diffText(c, p)}</span>
          </span>
        </div>
      ))}
    </>
  );
}

function daysSince(iso?: string): number | null {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export function Home({ settings, go }: Props) {
  const year = new Date().getFullYear();
  const books = useBooks(year, settings);
  const closed = useLiveQuery(() => db.closedMonths.toArray(), [], []);
  const prevYear = year - 1;
  const prevBooks = useBooks(prevYear, settings);
  const month = new Date().getMonth() + 1;
  const cmp = useMemo(() => compareWithLastYear(toJournals(books.entries), year, month), [books.entries, year, month]);

  // 次にやること（優先度順に1つだけ大きく出す）
  const actions: { text: string; sub?: string; button: string; run: () => void; tone?: 'action' | 'warn' }[] = [];
  const now = today();
  const filing = getYearConfig(prevYear);
  if (now >= filing.filingStart && now <= filing.filingEnd && prevBooks.yearEntries.length > 0) {
    actions.push({ text: `${prevYear}年分の確定申告の期間です`, sub: `${jpDate(filing.filingEnd)}まで。転記ガイドを見ながら作成コーナーで申告しましょう`, button: '申告の準備へ', run: () => go('report'), tone: 'warn' });
  }
  const allUnconfirmed = books.entries.filter((e) => e.status === 'unconfirmed').length;
  if (allUnconfirmed > 0) {
    actions.push({ text: `確認待ちが${allUnconfirmed}件あります`, sub: '自動で入れた内容が合っているか見てください', button: '確認する', run: () => go('list', { filter: 'unconfirmed' }), tone: 'action' });
  }
  const d = new Date();
  const lastMonth = `${d.getMonth() === 0 ? year - 1 : year}-${String(d.getMonth() === 0 ? 12 : d.getMonth()).padStart(2, '0')}`;
  const hasLastMonth = books.entries.some((e) => e.date.startsWith(lastMonth)) || prevBooks.entries.some((e) => e.date.startsWith(lastMonth));
  if (hasLastMonth && !closed.some((c) => c.month === lastMonth)) {
    actions.push({ text: `${Number(lastMonth.slice(5))}月分を締めましょう`, sub: '入力もれがないか見て、月を確定します', button: '締める', run: () => go('list', { month: lastMonth }) });
  }
  const sinceBackup = daysSince(settings.lastBackupAt);
  if (books.entries.length > 0 && (sinceBackup === null || sinceBackup > 35)) {
    actions.push({ text: sinceBackup === null ? 'まだバックアップしていません' : `最後のバックアップから${sinceBackup}日たちました`, sub: 'データはこのiPhoneの中にしかありません。iCloud Driveに保存しておきましょう', button: 'バックアップする', run: () => go('report'), tone: 'warn' });
  }

  const max = Math.max(1, ...books.monthly.map((m) => Math.max(m.sales, m.expenses)));
  const top = actions[0];

  return (
    <div>
      <h1>ホーム</h1>
      {top ? (
        <div className={`card ${top.tone ?? 'action'}`}>
          <b>{top.text}</b>
          {top.sub && <div className="sub">{top.sub}</div>}
          <button className="btn primary" style={{ marginTop: 12 }} onClick={top.run}>
            {top.button}
          </button>
        </div>
      ) : (
        <div className="card good">
          <b>やることはありません</b>
          <div className="sub">支払いや入金があったら「入力」から記録しましょう</div>
        </div>
      )}
      {actions.slice(1).map((a) => (
        <button key={a.text} className="card" style={{ width: '100%', textAlign: 'left', display: 'block' }} onClick={a.run}>
          {a.text} <span className="sub">›</span>
        </button>
      ))}

      <h2>{year}年の見込み</h2>
      <div className="stat">
        <div><span>売上</span><b>{yen(books.pl.sales)}</b></div>
        <div><span>経費</span><b>{yen(books.pl.totalExpenses)}</b></div>
        <div><span>もうけ</span><b>{yen(books.pl.income)}</b></div>
      </div>
      <p className="small">もうけ＝売上−経費（青色申告特別控除の前）。税金の額は作成コーナーで計算されます。</p>

      <div className="card" aria-label="月別の売上と経費">
        <div className="small">月別（青＝売上、灰＝経費）</div>
        <div className="bars">
          {books.monthly.map((m) => (
            <div className="col" key={m.month}>
              <div className="pair">
                <div className="bar" style={{ height: `${(m.sales / max) * 100}%` }} title={`売上 ${yen(m.sales)}`} />
                <div className="bar exp" style={{ height: `${(m.expenses / max) * 100}%` }} title={`経費 ${yen(m.expenses)}`} />
              </div>
              <div className="m">{m.month}</div>
            </div>
          ))}
        </div>
      </div>

      <h2>前年との比較</h2>
      {cmp.hasLastYear ? (
        <div className="card" aria-label="前年との比較">
          <div className="small">{month}月（前年{month}月と比べて）・今月は途中までの数字です</div>
          <CompareRows cur={cmp.thisMonth} prev={cmp.lastYearMonth} />
          <div className="small" style={{ marginTop: 16 }}>1〜{month}月の合計（前年の同じ期間と比べて）</div>
          <CompareRows cur={cmp.toDate} prev={cmp.lastYearToDate} />
        </div>
      ) : (
        <div className="card small">{prevYear}年の記録がないため、まだ比べられません。「入力」→「まとめて入力」で前年の分を入れると比べられます。</div>
      )}

      <button className="btn primary" onClick={() => go('input')}>＋ 支払い・入金を記録する</button>
    </div>
  );
}

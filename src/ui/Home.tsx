import { useLiveQuery } from 'dexie-react-hooks';
import { db, type AppSettings } from '../db/db';
import { getYearConfig } from '../domain/taxConfig';
import { useBooks } from './useBooks';
import { yen, jpDate, today } from './common';
import type { Tab } from './App';

interface Props {
  settings: AppSettings;
  go: (tab: Tab, opts?: { filter?: 'unconfirmed'; month?: string }) => void;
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

      <button className="btn primary" onClick={() => go('input')}>＋ 支払い・入金を記録する</button>
    </div>
  );
}

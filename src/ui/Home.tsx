import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type AppSettings } from '../db/db';
import { getYearConfig } from '../domain/taxConfig';
import { toJournals } from '../domain/journal';
import { compareWithLastYear, changePercent, type Totals } from '../domain/compare';
import { useBooks } from './useBooks';
import { nextFilingYear } from '../domain/calendar';
import { filingNeed, filingProgress } from '../domain/filing';
import { dayLabel } from '../domain/listGroup';
import { withholdingByPayer, expenseBreakdown } from '../domain/reports';
import { Help } from './common';
import { yen, jpDate, today } from './common';
import type { Tab, ListOpts } from './App';

interface Props {
  settings: AppSettings;
  go: (tab: Tab, opts?: ListOpts) => void;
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

const NEED_BADGE = {
  required: { text: '申告が必要', tone: 'warn' },
  'resident-only': { text: '住民税の申告のみ', tone: 'good' },
  'no-income': { text: 'もうけなし', tone: 'sub' },
} as const;

/** 確定申告までの進み具合と、申告が必要かの目安 */
function FilingCard({ settings, go }: { settings: AppSettings; go: Props['go'] }) {
  const now = today();
  const year = nextFilingYear(now);
  const books = useBooks(year, settings);
  const closed = useLiveQuery(() => db.closedMonths.toArray(), [], []);
  const p = filingProgress({ year, today: now, entries: books.entries, closedMonths: closed.map((c) => c.month) });
  const withheld = withholdingByPayer(books.entries, year).total;
  const need = filingNeed({ income: books.pl.income, withheld, blue: books.kind.kind === 'blue' });
  const badge = NEED_BADGE[need.kind];
  const goStep = { record: () => go('input'), check: () => go('list', { filter: 'unconfirmed' }), close: () => go('list'), file: () => go('report') };

  return (
    <section className="card fc" aria-label={`${year}年分の確定申告`}>
      <div className="fc-head">
        <b>{year}年分の申告</b>
        {p.daysLeft !== null && (
          <span className={`fc-days ${p.inPeriod ? 'warn' : ''}`}>
            {p.inPeriod ? '締め切りまで' : '受付開始まで'}
            <b>{p.daysLeft}</b>日
          </span>
        )}
      </div>
      <div className="small">受付 {jpDate(p.filingStart)}〜{jpDate(p.filingEnd)}</div>

      <ol className="fc-steps">
        {p.steps.map((st, i) => (
          <li key={st.key} className={st.state}>
            <button type="button" onClick={goStep[st.key]} aria-label={`${st.label}：${st.detail}`}>
              <span className="fc-dot" aria-hidden>{st.state === 'done' ? '✓' : i + 1}</span>
              <span className="fc-label">{st.label}</span>
              <span className="fc-detail">{st.detail}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className={`fc-need ${need.kind}`}>
        <div className="fc-need-top">
          <span className={`badge ${badge.tone}`}>{badge.text}</span>
          <span className="small">{year}年のもうけ {yen(books.pl.income)}</span>
        </div>
        <b>{need.title}</b>
        {need.notes.length > 0 && (
          <Help label="？ くわしく">
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {need.notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
            <div style={{ marginTop: 8 }}>本業の会社で年末調整を受けている会社員の場合の目安です。最終的な判断は国税庁の案内や税務署で確認してください。</div>
          </Help>
        )}
      </div>
    </section>
  );
}

function ExpenseBreakdown({ pl, onPick }: { pl: ReturnType<typeof useBooks>['pl']; onPick: (account: string) => void }) {
  const items = expenseBreakdown(pl);
  if (items.length === 0) return <div className="card small">まだ経費の記録はありません。</div>;
  const max = Math.max(...items.map((i) => i.amount));
  return (
    <div className="card bd" aria-label="経費の内訳">
      <div className="bd-total">
        <span className="small">経費の合計</span>
        <b>{yen(pl.totalExpenses)}</b>
      </div>
      {items.map((it) => {
        const body = (
          <>
            <span className="bd-row">
              <span className="bd-label">{it.label}</span>
              <span className="bd-amt">{yen(it.amount)}<span className="bd-pct">{it.percent}%</span></span>
            </span>
            <span className="bd-bar"><i style={{ width: `${Math.max(2, (it.amount / max) * 100)}%` }} /></span>
          </>
        );
        return it.account ? (
          <button type="button" key={it.label} className="bd-item" onClick={() => onPick(it.account!)}>{body}</button>
        ) : (
          <div key={it.label} className="bd-item">{body}</div>
        );
      })}
    </div>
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
    actions.push({ text: `${prevYear}年分の確定申告の期間です`, sub: `${jpDate(filing.filingEnd)}まで。「手順と金額」を見ながら作成コーナーで申告しましょう`, button: '申告の準備へ', run: () => go('report'), tone: 'warn' });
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
      <div className="page-head">
        <span className="page-date">{dayLabel(today())}</span>
        <h1>ホーム</h1>
      </div>
      <FilingCard settings={settings} go={go} />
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
          <div className="sub">支払いや入金があったら「記録する」から入れましょう</div>
        </div>
      )}
      {actions.slice(1).map((a) => (
        <button key={a.text} className="card" style={{ width: '100%', textAlign: 'left', display: 'block' }} onClick={a.run}>
          {a.text} <span className="sub">›</span>
        </button>
      ))}

      <h2>{year}年のお金</h2>
      <div className="stat">
        <div><span>売上</span><b>{yen(books.pl.sales)}</b></div>
        <div><span>経費</span><b>{yen(books.pl.totalExpenses)}</b></div>
        <div><span>もうけ</span><b>{yen(books.pl.income)}</b></div>
      </div>
      <p className="small">もうけ＝売上−経費（青色申告特別控除の前）。税金の額は作成コーナーで計算されます。</p>

      <div className="sec-head">
        <h2>経費の内訳</h2>
        <button type="button" className="sec-link" onClick={() => go('list')}>明細を見る ›</button>
      </div>
      <ExpenseBreakdown pl={books.pl} onPick={(account) => go('list', { account, year })} />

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
        <div className="card small">{prevYear}年の記録がないため、まだ比べられません。「記録する」→「まとめて入力」で前年の分を入れると比べられます。</div>
      )}

      <button className="btn primary" onClick={() => go('input')}>＋ 支払い・入金を記録する</button>
    </div>
  );
}

import { useState } from 'react';
import { saveSettings, type AppSettings } from '../db/db';
import { getAccount } from '../domain/accounts';
import { ledger, usedAccounts, withholdingByPayer } from '../domain/reports';
import { journalCsv } from '../domain/csv';
import { getYearConfig, isYearConfigured } from '../domain/taxConfig';
import { useBooks } from './useBooks';
import { Seg, Help, num, jpDate, copyText, defaultFilingYear, type ToastState } from './common';
import { exportBackup, importBackup, saveFile, WrongPasswordError } from '../lib/backup';
import { SettingsPanel } from './SettingsPanel';
import { StatementsView, JournalView, LedgerView } from './BookViews';
import { CalendarPanel } from './CalendarPanel';

type View = 'guide' | 'books' | 'backup';

const THIS_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = [THIS_YEAR - 2, THIS_YEAR - 1, THIS_YEAR].filter((y) => y >= 2026);

function Row({ k, v, onCopy }: { k: string; v: number; onCopy: (t: string) => void }) {
  return (
    <div className="kv">
      <span className="k">{k}</span>
      <span className="v">{num(v)}</span>
      <button className="copy no-print" onClick={() => onCopy(String(Math.round(v)))} aria-label={`${k}をコピー`}>
        コピー
      </button>
    </div>
  );
}

export function ReportScreen({ settings, onToast }: { settings: AppSettings; onToast: (t: ToastState) => void }) {
  const [year, setYear] = useState(Math.max(2026, defaultFilingYear()));
  const [view, setView] = useState<View>('guide');
  const b = useBooks(year, settings);
  const cfg = getYearConfig(year);
  const blue = b.kind.kind === 'blue';
  const wh = withholdingByPayer(b.entries, year);
  const copy = async (t: string) => onToast({ text: (await copyText(t)) ? `${t} をコピーしました` : 'コピーできませんでした' });

  return (
    <div>
      <div className="row no-print" style={{ alignItems: 'center' }}>
        <h1 style={{ margin: '4px 0 12px' }}>申告</h1>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} style={{ flex: 'none', width: 'auto' }} aria-label="対象の年">
          {YEAR_OPTIONS.map((y) => (
            <option key={y} value={y}>{y}年分</option>
          ))}
        </select>
      </div>
      <div className="no-print" style={{ marginBottom: 16 }}>
        <Seg value={view} onChange={setView} options={[{ value: 'guide', label: '転記ガイド' }, { value: 'books', label: '帳簿' }, { value: 'backup', label: '保存・設定' }]} />
      </div>

      {view === 'guide' && (
        <div>
          {!isYearConfigured(year) && <div className="card warn small">{year}年分の税制設定はまだ確認されていません。控除額などが変わっていないか国税庁の資料で確認してください。</div>}
          <div className={`card ${b.kind.kind === 'unknown' ? 'warn' : ''}`}>
            <b>{year}年分は{blue ? '青色申告' : b.kind.kind === 'white' ? '白色申告' : '申告の種類が未確定'}</b>
            <div className="sub">{b.kind.reason}</div>
            {b.kind.kind === 'unknown' && <div className="sub">「保存・設定」で開業日と申請日を入力してください。</div>}
          </div>
          {b.unconfirmed > 0 && <div className="card warn small">確認待ちの記録が{b.unconfirmed}件あります。先に「一覧」で確定してください。</div>}

          <h2>申告の手順</h2>
          <ol className="stack" style={{ paddingLeft: 20 }}>
            <li>国税庁の<a href="https://www.keisan.nta.go.jp/" target="_blank" rel="noreferrer">確定申告書等作成コーナー</a>をSafariで開く（{jpDate(cfg.filingStart)}〜{jpDate(cfg.filingEnd)}が申告期間）</li>
            <li>「{blue ? '青色申告決算書' : '収支内訳書'}」を作成するほうを選ぶ</li>
            <li>下の金額を、同じ名前の欄に入れる（「コピー」で貼り付けできます）</li>
            <li>続けて確定申告書を作成し、本業の源泉徴収票の内容も入れる</li>
          </ol>
          <p className="small">金額は決算書の項目名で並べています。作成コーナーの画面の順番とは違う場合があります。</p>

          <h2>{blue ? '青色申告決算書（損益計算書）' : '収支内訳書'}</h2>
          <div className="card">
            <Row k="売上（収入）金額" v={b.pl.sales} onCopy={copy} />
            {b.pl.expenses.map((e) => (
              <Row key={e.account} k={e.name} v={e.amount} onCopy={copy} />
            ))}
            <Row k="経費の合計" v={b.pl.totalExpenses} onCopy={copy} />
            <Row k={blue ? '青色申告特別控除前の所得金額' : '所得金額（差引金額）'} v={b.pl.income} onCopy={copy} />
            {blue && (
              <>
                <Row k="青色申告特別控除額" v={b.deduction} onCopy={copy} />
                <Row k="所得金額" v={b.taxableIncome} onCopy={copy} />
              </>
            )}
          </div>
          {blue && (
            <div className="card small">
              控除額は{settings.filingMethod === 'etax' ? 'e-Taxで提出（最大65万円）' : settings.filingMethod === 'paper' ? '紙で提出（最大55万円）' : '提出方法が未定のため、紙で提出（最大55万円）'}として計算しています。
              <Help>e-Tax（マイナンバーカード方式またはID・パスワード方式）で提出すると最大65万円、紙で提出すると最大55万円です。「保存・設定」で提出方法を変えられます。</Help>
            </div>
          )}

          <h2>確定申告書（第一表・第二表）</h2>
          <p className="small">決算書を作った後、確定申告書の画面で次の欄に入れます。作成コーナーでは決算書の金額が自動で入ることもあるので、合っているか確認してください。</p>
          <div className="card">
            <Row k="収入金額等：事業（営業等）" v={b.pl.sales} onCopy={copy} />
            <Row k="所得金額等：事業（営業等）" v={blue ? b.taxableIncome : b.pl.income} onCopy={copy} />
            {wh.total > 0 && <Row k="源泉徴収税額（合計）" v={wh.total} onCopy={copy} />}
          </div>
          {wh.total > 0 ? (
            <>
              <h3>所得の内訳（源泉徴収された報酬）</h3>
              <p className="small">取引先ごとに入れます。所得の種類は「事業（営業等）」、種目は「報酬」などです。取引先から届く支払調書があれば、金額が合っているか見比べてください。</p>
              {wh.payers.map((p) => (
                <div className="card" key={p.client}>
                  <b>{p.client}</b>
                  <Row k="収入金額" v={p.paid} onCopy={copy} />
                  <Row k="源泉徴収税額" v={p.withheld} onCopy={copy} />
                </div>
              ))}
            </>
          ) : (
            <p className="small">報酬から源泉徴収された記録はありません。差し引かれた入金がある場合は、「入金された」で源泉徴収された税金を入れてください。</p>
          )}

          <h3>月別の売上</h3>
          <div className="card">
            {b.monthly.map((m) => (
              <Row key={m.month} k={`${m.month}月`} v={m.sales} onCopy={copy} />
            ))}
          </div>

          {blue && (
            <>
              <h3>貸借対照表（{year}年12月31日）</h3>
              <div className="card">
                {b.bs.assets.map((a) => (
                  <Row key={a.name} k={`資産：${a.name}`} v={a.amount} onCopy={copy} />
                ))}
                {b.bs.liabilitiesEquity.map((a) => (
                  <Row key={a.name} k={a.name} v={a.amount} onCopy={copy} />
                ))}
                <div className="kv small">
                  <span className="k">資産の合計／負債・資本の合計</span>
                  <span className="v">{num(b.bs.totalAssets)}／{num(b.bs.totalLiabilitiesEquity)}</span>
                </div>
                <div className="small">1月1日（期首）の欄は、元入金{b.bs.liabilitiesEquity[1].amount ? `（${num(b.bs.liabilitiesEquity[1].amount)}円）と売掛金` : 'も含め0円'}を入れます。</div>
              </div>
            </>
          )}

          <h2>提出前のチェック</h2>
          <div className="card">
            {[
              '本業の源泉徴収票の金額を入れた',
              '住民税の徴収方法で「自分で納付（普通徴収）」を選んだ（副業分の住民税が給与から天引きされないようにする）',
              'マイナンバー（12桁）を入れた',
              blue ? `提出方法を決めた（e-Taxなら控除65万円、紙なら55万円）` : '提出方法を決めた',
              '提出した申告書の控え（PDF）を保存した',
            ].map((t) => (
              <label className="check" key={t}>
                <input type="checkbox" />
                <span>{t}</span>
              </label>
            ))}
          </div>
          <p className="small">表示している金額は入力した記録から計算したものです。最終的な確認は、ご自身で行ってください。判断に迷うときは税務署の無料相談などを利用してください。</p>
        </div>
      )}

      {view === 'books' && <Books year={year} journals={b.journals} pl={b.pl} bs={b.bs} onToast={onToast} />}
      {view === 'backup' && (
        <div>
          <BackupPanel settings={settings} onToast={onToast} />
          <CalendarPanel settings={settings} onToast={onToast} />
          <SettingsPanel settings={settings} onToast={onToast} />
        </div>
      )}
    </div>
  );
}

function Books({ year, journals, pl, bs, onToast }: { year: number; journals: ReturnType<typeof useBooks>['journals']; pl: ReturnType<typeof useBooks>['pl']; bs: ReturnType<typeof useBooks>['bs']; onToast: (t: ToastState) => void }) {
  const [book, setBook] = useState<'journal' | 'ledger' | 'statements'>('statements');
  const accounts = usedAccounts(journals);
  const [account, setAccount] = useState(accounts[0] ?? 'uriage');

  return (
    <div>
      <div className="no-print stack" style={{ marginBottom: 12 }}>
        <Seg value={book} onChange={setBook} options={[{ value: 'statements', label: '決算書' }, { value: 'journal', label: '仕訳帳' }, { value: 'ledger', label: '元帳' }]} />
        <div className="row">
          <button className="btn" onClick={() => window.print()}>PDFにする（印刷）</button>
          <button className="btn" onClick={() => saveFile(new Blob([journalCsv(journals)], { type: 'text/csv' }), `仕訳帳_${year}.csv`).then(() => onToast({ text: 'CSVを書き出しました' }))}>
            CSVで保存
          </button>
        </div>
        <p className="small">PDFにするには、印刷画面で共有ボタンから「ファイルに保存」を選びます。</p>
      </div>

      {book === 'statements' && <div className="no-print"><StatementsView year={year} pl={pl} bs={bs} /></div>}
      {book === 'statements' && (
        <div className="card print-only">
          <h3>損益計算書（{year}年1月1日〜12月31日）</h3>
          <table className="book">
            <tbody>
              <tr><td>売上（収入）金額</td><td className="n">{num(pl.sales)}</td></tr>
              {pl.expenses.map((e) => (
                <tr key={e.account}><td>{e.name}</td><td className="n">{num(e.amount)}</td></tr>
              ))}
              <tr><td><b>経費計</b></td><td className="n"><b>{num(pl.totalExpenses)}</b></td></tr>
              <tr><td><b>差引金額</b></td><td className="n"><b>{num(pl.income)}</b></td></tr>
            </tbody>
          </table>
          <h3>貸借対照表（{year}年12月31日）</h3>
          <table className="book">
            <thead><tr><th>資産</th><th className="n">金額</th><th>負債・資本</th><th className="n">金額</th></tr></thead>
            <tbody>
              {[0, 1, 2].map((i) => (
                <tr key={i}>
                  <td>{bs.assets[i]?.name ?? ''}</td><td className="n">{bs.assets[i] ? num(bs.assets[i].amount) : ''}</td>
                  <td>{bs.liabilitiesEquity[i]?.name ?? ''}</td><td className="n">{bs.liabilitiesEquity[i] ? num(bs.liabilitiesEquity[i].amount) : ''}</td>
                </tr>
              ))}
              <tr><td><b>合計</b></td><td className="n"><b>{num(bs.totalAssets)}</b></td><td><b>合計</b></td><td className="n"><b>{num(bs.totalLiabilitiesEquity)}</b></td></tr>
            </tbody>
          </table>
        </div>
      )}

      {book === 'journal' && <div className="no-print"><JournalView journals={journals} /></div>}
      {book === 'journal' && (
        <div className="card scroll-x print-only">
          <h3>仕訳帳（{year}年）</h3>
          <table className="book">
            <thead><tr><th>日付</th><th>借方</th><th className="n">金額</th><th>貸方</th><th className="n">金額</th><th>摘要</th></tr></thead>
            <tbody>
              {journals.flatMap((j, i) => {
                const n = Math.max(j.debit.length, j.credit.length);
                return Array.from({ length: n }, (_, k) => (
                  <tr key={`${i}-${k}`}>
                    <td>{k === 0 ? j.date.slice(5).replace('-', '/') : ''}</td>
                    <td>{j.debit[k] ? getAccount(j.debit[k].account).name : ''}</td>
                    <td className="n">{j.debit[k] ? num(j.debit[k].amount) : ''}</td>
                    <td>{j.credit[k] ? getAccount(j.credit[k].account).name : ''}</td>
                    <td className="n">{j.credit[k] ? num(j.credit[k].amount) : ''}</td>
                    <td>{k === 0 ? j.memo : ''}</td>
                  </tr>
                ));
              })}
            </tbody>
          </table>
          {journals.length === 0 && <div className="sub">記録がありません</div>}
        </div>
      )}

      {book === 'ledger' && (
        <div className="no-print">
          <label className="field">
            <span>見る項目</span>
            <select value={account} onChange={(e) => setAccount(e.target.value)}>
              {accounts.map((a) => (
                <option key={a} value={a}>{getAccount(a).name}</option>
              ))}
            </select>
          </label>
          <LedgerView journals={journals} account={account} />
        </div>
      )}
      {book === 'ledger' && (
        <div className="card scroll-x print-only">
          <h3>総勘定元帳：{getAccount(account).name}（{year}年）</h3>
          <table className="book">
            <thead><tr><th>日付</th><th>相手科目</th><th>摘要</th><th className="n">借方</th><th className="n">貸方</th><th className="n">残高</th></tr></thead>
            <tbody>
              {ledger(journals, account).map((r, i) => (
                <tr key={i}>
                  <td>{r.date.slice(5).replace('-', '/')}</td><td>{r.counter}</td><td>{r.memo}</td>
                  <td className="n">{r.debit ? num(r.debit) : ''}</td><td className="n">{r.credit ? num(r.credit) : ''}</td><td className="n">{num(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function BackupPanel({ settings, onToast }: { settings: AppSettings; onToast: (t: ToastState) => void }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restorePw, setRestorePw] = useState('');

  async function doBackup() {
    setBusy(true);
    try {
      const blob = await exportBackup(pw);
      const d = new Date();
      const name = `副業帳簿_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.fkb`;
      await saveFile(blob, name);
      await saveSettings({ lastBackupAt: new Date().toISOString() });
      onToast({ text: 'バックアップを作りました' });
      setPw('');
      setPw2('');
    } finally {
      setBusy(false);
    }
  }

  async function doRestore() {
    if (!restoreFile) return;
    if (!window.confirm('今このiPhoneにあるデータは、バックアップの内容に置き換わります。よろしいですか？')) return;
    setBusy(true);
    try {
      const n = await importBackup(restoreFile, restorePw);
      onToast({ text: `${n}件の記録を復元しました` });
      setRestoreFile(null);
      setRestorePw('');
    } catch (e) {
      onToast({ text: e instanceof WrongPasswordError ? 'パスワードが違います' : (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2>バックアップ</h2>
      <div className="card">
        <div className="sub" style={{ marginBottom: 12 }}>
          データはこのiPhoneの中にしかありません。月に1回、iCloud Driveに保存してください。
          {settings.lastBackupAt && <><br />前回：{jpDate(settings.lastBackupAt.slice(0, 10))}</>}
        </div>
        <label className="field"><span>パスワード（8文字以上）</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></label>
        <label className="field"><span>もう一度</span><input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></label>
        <div className="hint" style={{ marginBottom: 12 }}>このパスワードを忘れると復元できません。メモしておいてください。</div>
        <button className="btn primary" disabled={busy || pw.length < 8 || pw !== pw2} onClick={doBackup}>
          バックアップを保存する
        </button>
        <div className="hint">保存画面で「ファイルに保存」→「iCloud Drive」を選びます。</div>
      </div>

      <h3>復元（機種変更のとき）</h3>
      <div className="card">
        <label className="field"><span>バックアップファイル</span><input type="file" accept=".fkb,application/octet-stream" onChange={(e) => setRestoreFile(e.target.files?.[0] ?? null)} /></label>
        <label className="field"><span>パスワード</span><input type="password" value={restorePw} onChange={(e) => setRestorePw(e.target.value)} /></label>
        <button className="btn" disabled={busy || !restoreFile || !restorePw} onClick={doRestore}>復元する</button>
      </div>
    </div>
  );
}

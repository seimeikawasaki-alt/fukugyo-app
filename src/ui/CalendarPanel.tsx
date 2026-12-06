import { useState } from 'react';
import type { AppSettings } from '../db/db';
import { buildIcs, deadlineEvents, MONTHLY_REMINDER_DAY } from '../domain/calendar';
import { Help, jpDate, today, type ToastState } from './common';

/**
 * カレンダー用ファイルを開く。
 * iPhone の Safari では「ダウンロード」→ ダウンロード一覧から開くと「カレンダーに追加」が出る。
 * 共有シートには「カレンダー」が出ないため、ここでは共有シートを使わない。
 */
function downloadIcs(ics: string, filename: string) {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function utcStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function CalendarPanel({ settings, onToast }: { settings: AppSettings; onToast: (t: ToastState) => void }) {
  const [monthly, setMonthly] = useState(true);
  const events = deadlineEvents({ today: today(), openDate: settings.openDate, applyDate: settings.applyDate, monthlyReminder: monthly });

  function save() {
    downloadIcs(buildIcs(events, utcStamp(new Date())), '副業帳簿_期限.ics');
    onToast({ text: 'カレンダー用のファイルを作りました' });
  }

  return (
    <div>
      <h2>期限をカレンダーに登録</h2>
      <div className="card stack">
        <p className="small" style={{ margin: 0 }}>
          このアプリからは通知を送れないため、期限をiPhoneのカレンダーに登録して、カレンダーから知らせてもらいます。
        </p>
        <ul className="stack" style={{ paddingLeft: 20, margin: 0 }}>
          {events.map((e) => (
            <li key={e.uid}>
              {e.monthlyCount ? `毎月${MONTHLY_REMINDER_DAY}日：${e.title}` : `${jpDate(e.date)}：${e.title}`}
            </li>
          ))}
        </ul>
        <label className="check">
          <input type="checkbox" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} />
          <span>毎月{MONTHLY_REMINDER_DAY}日に「先月分の記録を確認」も入れる（1年分）</span>
        </label>
        <button className="btn primary" onClick={save}>カレンダー用のファイルを作る</button>
        <Help label="？ 登録のしかた">
          ボタンを押して「ダウンロード」を選び、画面上のダウンロードの印（↓）からファイルを開くと「すべてを追加」が出ます。もう一度登録しても、同じ予定は上書きされます。設定で申請書の提出日を入れると、申請期限の予定は入らなくなります。
        </Help>
      </div>
    </div>
  );
}

import { useRef, useState } from 'react';
import type { AppSettings } from '../db/db';
import { ExpenseForm, InvoiceForm, PaymentForm } from './forms';
import { BulkInput } from './BulkInput';
import { RecurringScreen } from './RecurringScreen';
import type { ToastState } from './common';

type Mode = null | 'expense' | 'receipt' | 'paste' | 'invoice' | 'payment' | 'bulk' | 'recurring';

export function InputScreen({ settings, onToast }: { settings: AppSettings; onToast: (t: ToastState) => void }) {
  const [mode, setMode] = useState<Mode>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [text, setText] = useState('');
  // iPhone の Safari は、ボタンを押したその場で開かないとカメラを起動しない。
  // そのため入力画面に移る前に、このボタンからカメラを開き、撮った写真を入力画面に渡す
  const cameraRef = useRef<HTMLInputElement>(null);
  const done = (t?: ToastState) => {
    setMode(null);
    setPhoto(null);
    setText('');
    if (t) onToast(t);
  };

  if (mode) {
    const titles = { expense: '支払った', receipt: 'レシートから入力', paste: '文字から入力', invoice: '請求した', payment: '入金された', bulk: 'まとめて入力', recurring: '毎月の固定費' };
    return (
      <div>
        <div className="row no-print" style={{ alignItems: 'center', marginBottom: 8 }}>
          <button className="btn small-btn" style={{ flex: 'none' }} onClick={() => done()}>‹ 戻る</button>
          <h1 style={{ margin: 0 }}>{titles[mode]}</h1>
        </div>
        {(mode === 'expense' || mode === 'receipt' || mode === 'paste') && (
          <ExpenseForm settings={settings} onDone={done} initialPhoto={mode === 'receipt' ? photo ?? undefined : undefined} initialText={mode === 'paste' ? text : undefined} />
        )}
        {mode === 'invoice' && <InvoiceForm settings={settings} onDone={done} />}
        {mode === 'payment' && <PaymentForm settings={settings} onDone={done} />}
        {mode === 'bulk' && <BulkInput settings={settings} onToast={onToast} />}
        {mode === 'recurring' && <RecurringScreen onToast={onToast} />}
      </div>
    );
  }

  return (
    <div>
      <h1>記録する</h1>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setPhoto(f);
          setMode('receipt');
        }}
      />
      <h2 className="grp">お金を払った（経費）</h2>
      <div className="big-choice">
        <button className="btn" onClick={() => cameraRef.current?.click()}>
          <span className="icon">📷</span>
          <span>レシートを撮る<span className="desc">金額と日付を自動で読み取ります</span></span>
        </button>
        <button
          className="btn"
          onClick={async () => {
            // iPhone はボタンを押したその場でないとクリップボードを読めない
            let t = '';
            try {
              t = (await navigator.clipboard?.readText?.()) ?? '';
            } catch {
              // 読めなければ貼り付け欄を出す
            }
            setText(t.trim());
            setMode('paste');
          }}
        >
          <span className="icon">📋</span>
          <span>コピーした文字から<span className="desc">iPhoneの「テキスト認識」で読んだレシートの文字を使う（より正確）</span></span>
        </button>
        <button className="btn" onClick={() => setMode('expense')}>
          <span className="icon">💴</span>
          <span>支払った<span className="desc">交通費・スマホ代など副業の経費</span></span>
        </button>
        <button className="btn" onClick={() => setMode('recurring')}>
          <span className="icon">🔁</span>
          <span>毎月の固定費<span className="desc">スマホ代などを毎月自動で入れる</span></span>
        </button>
      </div>
      <h2 className="grp">お金をもらう（売上）</h2>
      <div className="big-choice">
        <button className="btn" onClick={() => setMode('invoice')}>
          <span className="icon">🧾</span>
          <span>請求した<span className="desc">取引先に請求書を出したとき</span></span>
        </button>
        <button className="btn" onClick={() => setMode('payment')}>
          <span className="icon">🏦</span>
          <span>入金された<span className="desc">報酬が振り込まれたとき</span></span>
        </button>
      </div>
      <h2 className="grp">過去の分</h2>
      <div className="big-choice">
        <button className="btn" onClick={() => setMode('bulk')}>
          <span className="icon">📅</span>
          <span>まとめて入力<span className="desc">過去の分を月ごとに続けて入れる</span></span>
        </button>
      </div>
      <p className="small" style={{ marginTop: 16 }}>紙のレシートは捨てずに7年間保管してください。</p>
    </div>
  );
}

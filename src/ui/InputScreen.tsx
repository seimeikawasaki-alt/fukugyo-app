import { useState } from 'react';
import type { AppSettings } from '../db/db';
import { ExpenseForm, InvoiceForm, PaymentForm } from './forms';
import { BulkInput } from './BulkInput';
import type { ToastState } from './common';

type Mode = null | 'expense' | 'receipt' | 'invoice' | 'payment' | 'bulk';

export function InputScreen({ settings, onToast }: { settings: AppSettings; onToast: (t: ToastState) => void }) {
  const [mode, setMode] = useState<Mode>(null);
  const done = (t?: ToastState) => {
    setMode(null);
    if (t) onToast(t);
  };

  if (mode) {
    const titles = { expense: '支払った', receipt: 'レシートから入力', invoice: '請求した', payment: '入金された', bulk: 'まとめて入力' };
    return (
      <div>
        <div className="row no-print" style={{ alignItems: 'center', marginBottom: 8 }}>
          <button className="btn small-btn" style={{ flex: 'none' }} onClick={() => setMode(null)}>‹ 戻る</button>
          <h1 style={{ margin: 0 }}>{titles[mode]}</h1>
        </div>
        {(mode === 'expense' || mode === 'receipt') && <ExpenseForm settings={settings} onDone={done} autoCapture={mode === 'receipt'} />}
        {mode === 'invoice' && <InvoiceForm settings={settings} onDone={done} />}
        {mode === 'payment' && <PaymentForm settings={settings} onDone={done} />}
        {mode === 'bulk' && <BulkInput settings={settings} onToast={onToast} />}
      </div>
    );
  }

  return (
    <div>
      <h1>入力</h1>
      <div className="big-choice">
        <button className="btn" onClick={() => setMode('receipt')}>
          <span className="icon">📷</span>
          <span>レシートを撮る<span className="desc">金額と日付を自動で読み取ります</span></span>
        </button>
        <button className="btn" onClick={() => setMode('expense')}>
          <span className="icon">💴</span>
          <span>支払った<span className="desc">交通費・スマホ代など副業の経費</span></span>
        </button>
        <button className="btn" onClick={() => setMode('invoice')}>
          <span className="icon">🧾</span>
          <span>請求した<span className="desc">取引先に請求書を出したとき</span></span>
        </button>
        <button className="btn" onClick={() => setMode('payment')}>
          <span className="icon">🏦</span>
          <span>入金された<span className="desc">報酬が振り込まれたとき</span></span>
        </button>
        <button className="btn" onClick={() => setMode('bulk')}>
          <span className="icon">📅</span>
          <span>まとめて入力<span className="desc">過去の分を月ごとに続けて入れる</span></span>
        </button>
      </div>
      <p className="small" style={{ marginTop: 16 }}>紙のレシートは捨てずに7年間保管してください。</p>
    </div>
  );
}

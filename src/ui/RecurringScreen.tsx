import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { applyRecurring, db, newId, nowIso } from '../db/db';
import { EXPENSE_ACCOUNTS, getAccount } from '../domain/accounts';
import { businessAmount } from '../domain/journal';
import { nextPayDate, type RecurringExpense } from '../domain/recurring';
import type { PayMethod } from '../domain/types';
import { AmountInput, Field, Help, Seg, jpDate, today, yen, type ToastState } from './common';

/** 固定費でよく使う項目 */
const FIXED_ACCOUNTS = ['tsushin', 'chidai', 'suido', 'shosho', 'tesuryo', 'kenshu'];

/** 毎月の固定費（スマホ代・ネット代・サブスクなど）の登録と一覧 */
export function RecurringScreen({ onToast }: { onToast: (t: ToastState) => void }) {
  const list = useLiveQuery(() => db.recurring.toArray(), [], []);
  const [editing, setEditing] = useState<RecurringExpense | 'new' | null>(null);
  const now = today();

  if (editing) {
    return (
      <RecurringForm
        initial={editing === 'new' ? undefined : editing}
        onDone={(t) => {
          setEditing(null);
          if (t) onToast(t);
        }}
      />
    );
  }

  const sorted = [...list].sort((a, b) => Number(b.active) - Number(a.active) || a.day - b.day);

  return (
    <div>
      <p style={{ marginTop: 0 }}>
        スマホ代やネット代など、毎月決まって払うものを登録しておくと、支払日が来たときに記録を自動で入れます。
      </p>
      <Help label="？ くわしく">
        アプリを開いたときに、支払日を過ぎた月の分をまとめて入れます。金額が月によって変わるものは「確認待ち」で入るので、明細を見て金額を直してから確定してください。締めた月には入れません。
      </Help>

      {sorted.length === 0 ? (
        <div className="card sub" style={{ marginTop: 12 }}>まだ登録はありません</div>
      ) : (
        <div className="list" style={{ marginTop: 12 }}>
          {sorted.map((t) => {
            const next = nextPayDate(t, now);
            return (
              <div className="item" key={t.id}>
                <span style={{ fontSize: 22 }} aria-hidden>🔁</span>
                <button className="main" onClick={() => setEditing(t)}>
                  <div className="title">{t.vendor}</div>
                  <div className="meta">
                    {getAccount(t.account).label}・毎月{t.day}日
                    {t.businessRatio < 100 ? `・副業分${t.businessRatio}%` : ''}
                  </div>
                  <div className="meta">{next ? `次は ${jpDate(next)}` : '止めています'}</div>
                </button>
                <div style={{ textAlign: 'right' }}>
                  <div className="amt">{t.fixedAmount ? '' : '約'}{yen(t.amount)}</div>
                  <span className={`badge ${t.active ? 'ok' : 'un'}`}>{t.active ? '自動で入れる' : '停止中'}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="stack" style={{ marginTop: 16 }}>
        <button type="button" className="btn primary" onClick={() => setEditing('new')}>
          ＋ 固定費を登録する
        </button>
      </div>
    </div>
  );
}

function RecurringForm({ initial, onDone }: { initial?: RecurringExpense; onDone: (t?: ToastState) => void }) {
  const now = today();
  const [vendor, setVendor] = useState(initial?.vendor ?? '');
  const [amount, setAmount] = useState<number | ''>(initial?.amount ?? '');
  const [account, setAccount] = useState(initial?.account ?? 'tsushin');
  const [payMethod, setPayMethod] = useState<PayMethod>(initial?.payMethod ?? 'card');
  const [ratio, setRatio] = useState(initial?.businessRatio ?? 100);
  const [day, setDay] = useState(initial?.day ?? 25);
  const [fixedAmount, setFixedAmount] = useState(initial?.fixedAmount ?? true);
  const [startMonth, setStartMonth] = useState(initial?.startMonth ?? now.slice(0, 7));
  const [active, setActive] = useState(initial?.active ?? true);
  const [showAll, setShowAll] = useState(false);

  const shared = ratio < 100;
  const accounts = showAll || !FIXED_ACCOUNTS.includes(account) ? EXPENSE_ACCOUNTS.map((a) => a.id) : FIXED_ACCOUNTS;
  const canSave = vendor.trim() !== '' && typeof amount === 'number' && amount > 0;

  const save = async () => {
    if (!canSave) return;
    const t: RecurringExpense = {
      id: initial?.id ?? newId(),
      vendor: vendor.trim(),
      amount: amount as number,
      account,
      payMethod,
      businessRatio: ratio,
      day,
      // 開始月を変えたら、その月から作り直す（作った記録は消さない。同じ月はIDが同じなので二重にならない）
      startMonth,
      lastMonth: initial && initial.startMonth === startMonth ? initial.lastMonth : undefined,
      fixedAmount,
      active,
      memo: initial?.memo ?? '',
      createdAt: initial?.createdAt ?? nowIso(),
      updatedAt: nowIso(),
    };
    await db.recurring.put(t);
    const n = await applyRecurring(now);
    onDone({ text: n > 0 ? `登録しました。支払日を過ぎた${n}件を入れました` : '登録しました' });
  };

  const remove = async () => {
    if (!initial) return;
    await db.recurring.delete(initial.id);
    onDone({ text: '登録を削除しました（入れた記録は残ります）', action: { label: '元に戻す', run: () => db.recurring.put(initial).then(() => undefined) } });
  };

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>{initial ? '固定費を変える' : '固定費を登録'}</h2>

      <Field label="支払先">
        <input type="text" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="例：ahamo、さくらのレンタルサーバ" />
      </Field>

      <Field label="毎月の金額">
        <AmountInput value={amount} onChange={setAmount} autoFocus={!initial} />
      </Field>

      <Field label="金額は毎月同じ？">
        <Seg
          value={fixedAmount ? 'y' : 'n'}
          onChange={(v) => setFixedAmount(v === 'y')}
          options={[{ value: 'y', label: '毎月同じ' }, { value: 'n', label: '月によって変わる' }]}
        />
        {!fixedAmount && <div className="hint">この金額で「確認待ち」として入ります。明細を見て直してから確定してください</div>}
      </Field>

      <Field label="毎月何日に払う？" hint="31日にすると、短い月は月末になります">
        <select value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="毎月の支払日">
          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>{d}日</option>
          ))}
        </select>
      </Field>

      <Field label="何に使った？">
        <div className="chips">
          {accounts.map((id) => {
            const a = getAccount(id);
            return (
              <button key={id} type="button" className={`chip ${account === id ? 'on' : ''}`} onClick={() => setAccount(id)}>
                {a.label}
                <span className="ex">{a.examples}</span>
              </button>
            );
          })}
        </div>
        {!showAll && FIXED_ACCOUNTS.includes(account) && (
          <button type="button" className="help" onClick={() => setShowAll(true)}>ほかの項目を見る</button>
        )}
      </Field>

      <Field label="払い方">
        <Seg value={payMethod} onChange={setPayMethod} options={[{ value: 'cash', label: '現金' }, { value: 'card', label: 'カード・引き落とし' }]} />
      </Field>

      <Field label="プライベートと兼用？">
        <Seg
          value={shared ? 'y' : 'n'}
          onChange={(v) => setRatio(v === 'y' ? 50 : 100)}
          options={[{ value: 'n', label: '副業だけで使う' }, { value: 'y', label: '兼用' }]}
        />
      </Field>
      {shared && (
        <Field label={`副業で使う割合：${ratio}%`} hint={amount ? `経費になるのは毎月 ${yen(businessAmount({ amount: amount as number, businessRatio: ratio }))}` : undefined}>
          <input type="range" min={10} max={90} step={10} value={ratio} onChange={(e) => setRatio(Number(e.target.value))} style={{ width: '100%', minHeight: 44 }} aria-label="副業で使う割合" />
        </Field>
      )}

      <Field label="いつの分から入れる？" hint="過去の月を選ぶと、その月からの分（最大12か月）をまとめて入れます">
        <input type="month" value={startMonth} max={now.slice(0, 7)} onChange={(e) => e.target.value && setStartMonth(e.target.value)} />
      </Field>

      {initial && (
        <Field label="自動で入れる">
          <Seg
            value={active ? 'y' : 'n'}
            onChange={(v) => setActive(v === 'y')}
            options={[{ value: 'y', label: '続ける' }, { value: 'n', label: '止める（解約したとき）' }]}
          />
        </Field>
      )}

      <div className="stack">
        <button type="button" className="btn primary" disabled={!canSave} onClick={save}>
          {initial ? '保存する' : '登録する'}
        </button>
        <button type="button" className="btn" onClick={() => onDone()}>
          やめる
        </button>
        {initial && (
          <button type="button" className="btn danger" onClick={remove}>
            この登録を削除
          </button>
        )}
      </div>
    </div>
  );
}

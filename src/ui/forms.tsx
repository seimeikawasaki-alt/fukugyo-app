import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, newId, nowIso, saveEntry, deleteEntry, learnRule, learnedRules, type AppSettings } from '../db/db';
import { EXPENSE_ACCOUNTS, getAccount } from '../domain/accounts';
import { suggestAccount } from '../domain/suggest';
import { expectedAdjustment, splitDifference, adjustmentPeriodFor, detectWithholding } from '../domain/invoiceAdjust';
import { businessAmount } from '../domain/journal';
import type { Entry, ExpenseEntry, InvoiceEntry, PaymentEntry, PayMethod } from '../domain/types';
import { AmountInput, Field, Seg, Help, today, yen, type ToastState } from './common';
import { readReceipt } from '../lib/ocr';
import { parseReceipt, type ParsedReceipt } from '../domain/receiptParse';
import { ocrOutcome, type OcrGuess, type OcrSource } from '../domain/ocrStats';

interface FormProps<T extends Entry> {
  initial?: T;
  settings: AppSettings;
  onDone: (toast?: ToastState) => void;
  /** 入力画面に来る前に撮ったレシートの写真（あれば開いた直後に読み取る） */
  initialPhoto?: File;
  /** 入力画面に来る前にコピーした文字（iPhone の文字認識など）。'' なら貼り付け欄を開く */
  initialText?: string;
}

const QUICK_ACCOUNTS = ['ryohi', 'tsushin', 'kaigi', 'settai', 'shomohin', 'shosho'];

function deleteButton(initial: Entry | undefined, onDone: (t?: ToastState) => void) {
  if (!initial) return null;
  return (
    <button
      type="button"
      className="btn danger"
      onClick={async () => {
        const before = await deleteEntry(initial.id);
        onDone({ text: '削除しました', action: before ? { label: '元に戻す', run: () => saveEntry(before) } : undefined });
      }}
    >
      この記録を削除
    </button>
  );
}

/** iPhone の文字認識でレシートの文字をコピーする方法 */
export function PasteHowTo() {
  return (
    <Help label="？ 文字のコピーのしかた">
      <b>写真から（いちばん手軽）</b>
      <ol style={{ margin: '4px 0 8px', paddingLeft: 20 }}>
        <li>iPhone のカメラでレシートを撮る</li>
        <li>写真アプリで開き、右下の「テキスト認識」ボタン（四角に線のマーク）を押す</li>
        <li>「すべてをコピー」を押す</li>
        <li>このアプリに戻って「記録する」→「コピーした文字から」（入力画面では「📋 貼り付け」）を押す</li>
      </ol>
      <b>ショートカットで1回にまとめる</b>
      <ol style={{ margin: '4px 0 8px', paddingLeft: 20 }}>
        <li>「ショートカット」アプリで新しいショートカットを作る</li>
        <li>「写真を撮る」「画像からテキストを抽出」「クリップボードにコピー」の順に追加する</li>
        <li>名前を「レシートを読む」などにして、ホーム画面に追加する</li>
      </ol>
      文字の読み取りは iPhone の中で行われ、外部には送られません。
    </Help>
  );
}

/** 支払った（経費） */
export function ExpenseForm({ initial, settings, onDone, initialPhoto, initialText }: FormProps<ExpenseEntry>) {
  const [amount, setAmount] = useState<number | ''>(initial?.amount ?? '');
  const [payMethod, setPayMethod] = useState<PayMethod>(initial?.payMethod ?? 'cash');
  const [vendor, setVendor] = useState(initial?.vendor ?? '');
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [date, setDate] = useState(initial?.date ?? today());
  const [account, setAccount] = useState<string | null>(initial?.account ?? null);
  const [accountTouched, setAccountTouched] = useState(!!initial);
  const [shared, setShared] = useState((initial?.businessRatio ?? 100) < 100);
  const [ratio, setRatio] = useState(initial?.businessRatio ?? 100);
  const [showAll, setShowAll] = useState(false);
  const [receiptId, setReceiptId] = useState(initial?.receiptId);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [ocrUsed, setOcrUsed] = useState(false);
  const [ocrError, setOcrError] = useState('');
  const [vendorChoices, setVendorChoices] = useState<string[]>([]);
  const [ocrText, setOcrText] = useState('');
  const [pasteOpen, setPasteOpen] = useState(initialText === '');
  const [pasted, setPasted] = useState('');
  // 読み取った値（保存時に、そのまま使えたかを数える）
  const guess = useRef<(OcrGuess & { source: OcrSource }) | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const learned = useLiveQuery(learnedRules, [], {});

  const suggested = useMemo(() => suggestAccount(`${vendor} ${memo}`, learned), [vendor, memo, learned]);

  // 候補が出たら、まだ選んでいなければ仮選択
  useEffect(() => {
    if (!accountTouched && suggested) setAccount(suggested);
  }, [suggested, accountTouched]);

  // スマホ代の按分を自動で
  useEffect(() => {
    if (!initial && account === 'tsushin' && settings.phoneEnabled && !accountTouched) {
      setShared(true);
      setRatio(settings.phoneRatio);
    }
  }, [account, settings, initial, accountTouched]);

  const startedPhoto = useRef<File | null>(null);
  useEffect(() => {
    if (initialPhoto && startedPhoto.current !== initialPhoto) {
      startedPhoto.current = initialPhoto;
      void onPhoto(initialPhoto);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPhoto]);

  const startedText = useRef(false);
  useEffect(() => {
    if (initialText && !startedText.current) {
      startedText.current = true;
      applyParsed(parseReceipt(initialText, Number(today().slice(0, 4))), 'text');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialText]);

  function applyParsed(r: ParsedReceipt, source: OcrSource) {
    if (r.amount) setAmount(r.amount);
    if (r.date) setDate(r.date);
    if (r.vendor) setVendor(r.vendor);
    setVendorChoices(r.vendorCandidates);
    setOcrText(r.text);
    setOcrUsed(true);
    setOcrError(!r.amount && !r.date ? 'うまく読み取れませんでした。金額と日付を入力してください' : '');
    guess.current = { source, amount: r.amount, date: r.date, vendor: r.vendor };
  }

  /** コピーした文字から読み取る（ボタンを押したその場でクリップボードを読む） */
  async function onPasteButton() {
    let text = '';
    try {
      text = (await navigator.clipboard?.readText?.()) ?? '';
    } catch {
      // 読めなかったら貼り付け欄を出す
    }
    if (text.trim()) {
      setPasteOpen(false);
      applyParsed(parseReceipt(text, Number(today().slice(0, 4))), 'text');
    } else setPasteOpen(true);
  }

  async function onPhoto(file: File) {
    setOcrError('');
    setOcrProgress(0);
    // 写真の保存に失敗しても、読み取りは続ける
    try {
      const id = newId();
      await db.receipts.put({ id, blob: file });
      setReceiptId(id);
    } catch (e) {
      console.error('レシート写真の保存に失敗', e);
    }
    try {
      const r = await readReceipt(file, setOcrProgress);
      applyParsed(r, 'camera');
      if (!r.amount && !r.date) setOcrError('うまく読み取れませんでした。金額と日付を入力してください（写真は保存されています）');
    } catch (e) {
      console.error('レシート読み取りに失敗', e);
      setOcrError(`読み取りに失敗しました。初回は通信が必要です。金額と日付を入力してください。（詳細：${e instanceof Error ? e.message : String(e)}）`);
    } finally {
      setOcrProgress(null);
    }
  }

  const canSave = amount !== '' && amount > 0 && !!account && !!date;
  const finalRatio = shared ? ratio : 100;

  async function save() {
    if (!canSave) return;
    const now = nowIso();
    const entry: ExpenseEntry = {
      id: initial?.id ?? newId(),
      kind: 'expense',
      date,
      amount: amount as number,
      payMethod,
      account: account!,
      vendor: vendor.trim(),
      memo: memo.trim(),
      businessRatio: finalRatio,
      receiptId,
      // 自動で選ばれた科目・読み取り結果は「未確認」にして後で見直してもらう
      status: accountTouched && !ocrUsed ? 'confirmed' : 'unconfirmed',
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    };
    await saveEntry(entry);
    if (entry.vendor && accountTouched) await learnRule(entry.vendor, entry.account);
    if (guess.current && !initial) {
      const { source, ...g } = guess.current;
      await db.ocrLog.add({ at: now, source, ...ocrOutcome(g, entry) }).catch((e) => console.error('読み取りの記録に失敗', e));
    }
    onDone({ text: entry.status === 'confirmed' ? '保存しました' : '保存しました（あとで「明細」で確認してください）' });
  }

  const accountsToShow = showAll ? EXPENSE_ACCOUNTS.map((a) => a.id) : [...new Set([...(suggested ? [suggested] : []), ...(account ? [account] : []), ...QUICK_ACCOUNTS])];

  return (
    <div>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && onPhoto(e.target.files[0])} />
      {!initial && (
        <div className="row" style={{ marginBottom: 16 }}>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            📷 {receiptId ? '撮り直す' : '撮って読む'}
          </button>
          <button type="button" className="btn" onClick={onPasteButton}>
            📋 貼り付け
          </button>
        </div>
      )}
      {initial && (
        <button type="button" className="btn" onClick={() => fileRef.current?.click()} style={{ marginBottom: 16 }}>
          📷 {receiptId ? 'レシートを撮り直す' : 'レシートを撮って自動入力'}
        </button>
      )}
      {pasteOpen && (
        <div className="card">
          <Field label="レシートの文字を貼り付け">
            <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="ここを長押しして「ペースト」" aria-label="レシートの文字" />
          </Field>
          <PasteHowTo />
          <div className="row" style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={() => setPasteOpen(false)}>閉じる</button>
            <button
              type="button"
              className="btn primary"
              disabled={!pasted.trim()}
              onClick={() => {
                applyParsed(parseReceipt(pasted, Number(today().slice(0, 4))), 'text');
                setPasteOpen(false);
              }}
            >
              読み取る
            </button>
          </div>
        </div>
      )}
      {ocrProgress !== null && (
        <div className="card">
          <div className="small">読み取り中…（この端末の中で処理しています）</div>
          <div className="progress"><div style={{ width: `${Math.round(ocrProgress * 100)}%` }} /></div>
        </div>
      )}
      {ocrError && <div className="card warn small">{ocrError}</div>}
      {ocrUsed && !ocrError && <div className="card good small">読み取った内容を入れました。合っているか確認してください。</div>}

      <Field label="いくら払った？">
        <AmountInput value={amount} onChange={setAmount} autoFocus={!initialPhoto && !initial} />
      </Field>

      <Field label="払い方">
        <Seg value={payMethod} onChange={setPayMethod} options={[{ value: 'cash', label: '現金' }, { value: 'card', label: 'カード' }]} />
      </Field>

      <Field label="どこで？（お店・相手）">
        <input type="text" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="例：JR東日本、ドトール" />
        {vendorChoices.length > 1 && (
          <div className="chips" style={{ marginTop: 8 }} aria-label="読み取った店名の候補">
            {vendorChoices.map((v) => (
              <button type="button" key={v} className={`chip ${v === vendor ? 'on' : ''}`} onClick={() => setVendor(v)}>{v}</button>
            ))}
          </div>
        )}
        {ocrText && (
          <Help label="？ 読み取った文字を見る">
            <span style={{ whiteSpace: 'pre-wrap' }}>{ocrText}</span>
          </Help>
        )}
      </Field>

      <Field label="何に使った？">
        <div className="chips">
          {accountsToShow.map((id) => {
            const a = getAccount(id);
            return (
              <button
                key={id}
                type="button"
                className={`chip ${account === id ? 'on' : ''}`}
                onClick={() => {
                  setAccount(id);
                  setAccountTouched(true);
                }}
              >
                {a.label}
                {suggested === id && !accountTouched ? '（候補）' : ''}
                <span className="ex">{a.examples}</span>
              </button>
            );
          })}
        </div>
        {!showAll && (
          <button type="button" className="help" onClick={() => setShowAll(true)}>
            ほかの項目を見る
          </button>
        )}
        {account && <div className="hint">決算書では「{getAccount(account).name}」になります</div>}
      </Field>

      <Field label="プライベートと兼用？">
        <Seg
          value={shared ? 'y' : 'n'}
          onChange={(v) => {
            setShared(v === 'y');
            if (v === 'y' && ratio === 100) setRatio(50);
          }}
          options={[{ value: 'n', label: '副業だけで使った' }, { value: 'y', label: '兼用' }]}
        />
      </Field>
      {shared && (
        <Field label={`副業で使った割合：${ratio}%`} hint={amount ? `経費になるのは ${yen(businessAmount({ amount: amount as number, businessRatio: ratio }))}` : undefined}>
          <input type="range" min={10} max={90} step={10} value={ratio} onChange={(e) => setRatio(Number(e.target.value))} style={{ width: '100%', minHeight: 44 }} aria-label="副業で使った割合" />
        </Field>
      )}

      <Field label="日付">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>

      <Field label="メモ（なくてもOK）">
        <input type="text" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="例：〇〇社へ訪問" />
      </Field>

      <div className="stack">
        <button type="button" className="btn primary" disabled={!canSave} onClick={save}>
          保存する
        </button>
        {deleteButton(initial, onDone)}
      </div>
    </div>
  );
}

/** 請求した */
export function InvoiceForm({ initial, settings, onDone }: FormProps<InvoiceEntry>) {
  const [amount, setAmount] = useState<number | ''>(initial?.amount ?? '');
  const [client, setClient] = useState(initial?.client ?? '');
  const [date, setDate] = useState(initial?.date ?? today());
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [adjTouched, setAdjTouched] = useState(!!initial);
  const [adjustment, setAdjustment] = useState<number | ''>(initial?.adjustment ?? 0);

  const rate = settings.adjustRateOverride ?? adjustmentPeriodFor(date)?.ratePercent ?? 0;
  useEffect(() => {
    if (adjTouched || !settings.useInvoiceAdjust) return;
    setAdjustment(amount === '' ? 0 : expectedAdjustment(amount, date, settings.adjustRateOverride));
  }, [amount, date, settings, adjTouched]);

  const canSave = amount !== '' && amount > 0 && !!date;

  async function save() {
    const now = nowIso();
    await saveEntry({
      id: initial?.id ?? newId(),
      kind: 'invoice',
      date,
      amount: amount as number,
      adjustment: adjustment === '' ? 0 : adjustment,
      client: client.trim(),
      memo: memo.trim(),
      status: 'confirmed',
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    });
    onDone({ text: '請求を記録しました。入金されたら「入金された」から選んでください' });
  }

  return (
    <div>
      <Field label="請求した金額（税込）">
        <AmountInput value={amount} onChange={setAmount} autoFocus={!initial} />
      </Field>
      <Field label="請求先">
        <input type="text" value={client} onChange={(e) => setClient(e.target.value)} placeholder="例：〇〇株式会社" />
      </Field>
      <Field label="請求した日（仕事をした月の末日など）">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      {settings.useInvoiceAdjust && (
        <Field
          label="差し引かれる金額（インボイス調整）"
          hint={
            <>
              目安は請求額の {rate}%。取引先との取り決めと違えば直してください。
              <Help label="？ なぜ差し引かれるの？">
                インボイス未登録の相手と取引すると、取引先は消費税の一部を差し引けません。その分を補うため、取引先との合意で請求額から一定割合を差し引くことがあります。法律で決まった減額ではありません。
              </Help>
            </>
          }
        >
          <AmountInput
            label="差し引かれる金額"
            value={adjustment}
            onChange={(v) => {
              setAdjustment(v);
              setAdjTouched(true);
            }}
          />
        </Field>
      )}
      {amount !== '' && (
        <div className="card small">
          売上として記録する金額：<b>{yen((amount as number) - (adjustment === '' ? 0 : adjustment))}</b>
        </div>
      )}
      <Field label="メモ（なくてもOK）">
        <input type="text" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="例：11月分 営業代行" />
      </Field>
      <div className="stack">
        <button type="button" className="btn primary" disabled={!canSave} onClick={save}>
          保存する
        </button>
        {deleteButton(initial, onDone)}
      </div>
    </div>
  );
}

/** 入金された */
export function PaymentForm({ initial, settings, onDone }: FormProps<PaymentEntry>) {
  const entries = useLiveQuery(() => db.entries.toArray(), [], [] as Entry[]);
  const invoices = useMemo(() => entries.filter((e): e is InvoiceEntry => e.kind === 'invoice'), [entries]);
  const unpaid = useMemo(() => {
    const paidIds = new Set<string>();
    for (const e of entries) if (e.kind === 'payment' && e.invoiceId && e.id !== initial?.id) paidIds.add(e.invoiceId);
    return invoices.filter((e) => !paidIds.has(e.id)).sort((a, b) => (a.date < b.date ? -1 : 1));
  }, [entries, invoices, initial]);

  const [invoiceId, setInvoiceId] = useState<string | 'none' | ''>(initial ? initial.invoiceId ?? 'none' : '');
  const [received, setReceived] = useState<number | ''>(initial?.received ?? '');
  const [billedInput, setBilledInput] = useState<number | ''>(initial?.billed ?? '');
  const [client, setClient] = useState(initial?.client ?? '');
  const [date, setDate] = useState(initial?.date ?? today());
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [touched, setTouched] = useState(!!initial);
  const [adjustment, setAdjustment] = useState<number | ''>(initial?.adjustment ?? 0);
  const [fee, setFee] = useState<number | ''>(initial?.fee ?? 0);
  const [withholding, setWithholding] = useState<number | ''>(initial?.withholding ?? 0);

  const invoice: InvoiceEntry | undefined = invoices.find((i) => i.id === (invoiceId || initial?.invoiceId));
  const linked = invoiceId !== 'none' && invoiceId !== '' && !!invoice;
  const billed = linked ? invoice!.amount : billedInput;

  useEffect(() => {
    if (touched || received === '') return;
    if (linked) {
      const diff = Math.max(0, invoice!.amount - invoice!.adjustment - received);
      const w = detectWithholding(invoice!.amount, diff);
      setAdjustment(invoice!.adjustment);
      setWithholding(w);
      setFee(diff - w);
    } else if (billed !== '') {
      const s = splitDifference(billed, received, date, settings.useInvoiceAdjust, settings.adjustRateOverride);
      setAdjustment(s.adjustment);
      setFee(s.fee);
      setWithholding(s.withholding);
    }
  }, [received, billed, linked, invoice, date, settings, touched]);

  const adj = adjustment === '' ? 0 : adjustment;
  const f = fee === '' ? 0 : fee;
  const wh = withholding === '' ? 0 : withholding;
  const balanced = billed !== '' && received !== '' && (received as number) + adj + f + wh === billed;
  const canSave = received !== '' && received > 0 && billed !== '' && balanced && invoiceId !== '';

  async function save() {
    const now = nowIso();
    await saveEntry({
      id: initial?.id ?? newId(),
      kind: 'payment',
      date,
      received: received as number,
      billed: billed as number,
      adjustment: adj,
      fee: f,
      withholding: wh,
      client: (linked ? invoice!.client : client).trim(),
      invoiceId: linked ? invoice!.id : undefined,
      memo: memo.trim(),
      status: 'confirmed',
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    });
    onDone({ text: '入金を記録しました' });
  }

  return (
    <div>
      <Field label="どの請求の入金？">
        <div className="stack">
          {unpaid.map((i) => (
            <button key={i.id} type="button" className={`btn ${invoiceId === i.id ? 'primary' : ''}`} style={{ justifyContent: 'space-between' }} onClick={() => setInvoiceId(i.id)}>
              <span>{i.client || '請求先未入力'}（{i.date.slice(5).replace('-', '/')}）</span>
              <span>{yen(i.amount)}</span>
            </button>
          ))}
          {initial?.invoiceId && invoice && !unpaid.includes(invoice) && (
            <button type="button" className="btn primary" style={{ justifyContent: 'space-between' }}>
              <span>{invoice.client}（{invoice.date.slice(5).replace('-', '/')}）</span>
              <span>{yen(invoice.amount)}</span>
            </button>
          )}
          <button type="button" className={`btn ${invoiceId === 'none' ? 'primary' : ''}`} onClick={() => setInvoiceId('none')}>
            請求を記録していない
          </button>
        </div>
      </Field>

      {invoiceId !== '' && (
        <>
          {!linked && (
            <>
              <Field label="請求した金額（税込）">
                <AmountInput label="請求した金額" value={billedInput} onChange={setBilledInput} />
              </Field>
              <Field label="入金元">
                <input type="text" value={client} onChange={(e) => setClient(e.target.value)} placeholder="例：〇〇株式会社" />
              </Field>
            </>
          )}
          <Field label="実際に振り込まれた金額" hint="通帳やアプリの入金額をそのまま入れてください">
            <AmountInput label="振り込まれた金額" value={received} onChange={setReceived} autoFocus={!initial} />
          </Field>

          {billed !== '' && received !== '' && (billed as number) !== received && (
            <div className="card">
              <div className="small" style={{ marginBottom: 8 }}>
                請求額との差 {yen((billed as number) - (received as number))} の内訳
              </div>
              {!linked && settings.useInvoiceAdjust && (
                <Field label="インボイス調整">
                  <AmountInput label="インボイス調整" value={adjustment} onChange={(v) => { setAdjustment(v); setTouched(true); }} />
                </Field>
              )}
              {linked && invoice!.adjustment > 0 && <div className="kv"><span className="k">インボイス調整（請求時に記録済み）</span><span className="v">{yen(invoice!.adjustment)}</span></div>}
              <Field label="源泉徴収された税金" hint="報酬から所得税が差し引かれた場合の金額です。支払調書や明細で確認できます">
                <AmountInput label="源泉徴収された税金" value={withholding} onChange={(v) => { setWithholding(v); setTouched(true); }} />
              </Field>
              {wh > 0 && (
                <div className="small" style={{ marginBottom: 8 }}>
                  源泉徴収された税金は経費ではなく、所得税の前払いです。確定申告で精算され、払いすぎていれば戻ってきます。
                </div>
              )}
              <Field label="振込手数料など">
                <AmountInput label="振込手数料" value={fee} onChange={(v) => { setFee(v); setTouched(true); }} />
              </Field>
              {!balanced && <div className="card warn small">内訳の合計が差額と合いません。金額を確認してください。</div>}
            </div>
          )}

          <Field label="入金日">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="メモ（なくてもOK）">
            <input type="text" value={memo} onChange={(e) => setMemo(e.target.value)} />
          </Field>
        </>
      )}
      <div className="stack">
        <button type="button" className="btn primary" disabled={!canSave} onClick={save}>
          保存する
        </button>
        {deleteButton(initial, onDone)}
      </div>
    </div>
  );
}

export function EntryForm({ entry, settings, onDone }: { entry: Entry; settings: AppSettings; onDone: (t?: ToastState) => void }) {
  if (entry.kind === 'expense') return <ExpenseForm initial={entry} settings={settings} onDone={onDone} />;
  if (entry.kind === 'invoice') return <InvoiceForm initial={entry} settings={settings} onDone={onDone} />;
  return <PaymentForm initial={entry} settings={settings} onDone={onDone} />;
}

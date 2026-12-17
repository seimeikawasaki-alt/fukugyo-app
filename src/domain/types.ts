export type EntryStatus = 'unconfirmed' | 'confirmed';
export type PayMethod = 'cash' | 'card';

interface EntryBase {
  id: string;
  date: string; // YYYY-MM-DD
  memo: string;
  status: EntryStatus;
  createdAt: string;
  updatedAt: string;
}

/** 経費の支払い */
export interface ExpenseEntry extends EntryBase {
  kind: 'expense';
  /** 支払った総額（税込） */
  amount: number;
  payMethod: PayMethod;
  account: string;
  vendor: string;
  /** 事業で使った割合（0〜100）。按分なしは100 */
  businessRatio: number;
  receiptId?: string;
  /** 毎月の固定費から自動で入れた記録なら、その固定費のID */
  recurringId?: string;
}

/** 請求（売上の計上） */
export interface InvoiceEntry extends EntryBase {
  kind: 'invoice';
  /** 税込請求額 */
  amount: number;
  /** 合意済みのインボイス調整（値引き）額。売上は amount − adjustment で計上 */
  adjustment: number;
  client: string;
}

/** 入金 */
export interface PaymentEntry extends EntryBase {
  kind: 'payment';
  /** 実際に振り込まれた額 */
  received: number;
  /** 請求額（請求登録と紐づく場合はその金額） */
  billed: number;
  /** インボイス調整の値引き額（請求登録と紐づく場合は請求側で計上済みのため参考値） */
  adjustment: number;
  /** 差し引かれた振込手数料 */
  fee: number;
  /** 取引先に差し引かれた源泉徴収税（所得税の前払い。確定申告で精算する）。古いデータには無い */
  withholding?: number;
  client: string;
  invoiceId?: string;
}

export type Entry = ExpenseEntry | InvoiceEntry | PaymentEntry;

export interface JournalLine {
  account: string;
  amount: number;
}

export interface JournalEntry {
  entryId: string;
  date: string;
  memo: string;
  debit: JournalLine[];
  credit: JournalLine[];
}

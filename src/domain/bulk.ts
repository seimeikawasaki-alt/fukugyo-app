import { suggestAccount } from './suggest';
import type { ExpenseEntry, PaymentEntry, PayMethod } from './types';

/** まとめて入力（過去の分を月ごとに連続入力）の1行 */
export interface BulkRow {
  kind: 'expense' | 'payment';
  month: string; // YYYY-MM
  day: number | '';
  amount: number | '';
  /** 内容（経費はお店・用途、入金は入金元） */
  text: string;
  /** 利用者が選んだ科目。未指定なら候補を使う */
  account?: string | null;
  payMethod?: PayMethod;
}

export interface BulkContext {
  id: string;
  now: string;
  learned?: Record<string, string>;
  phoneEnabled?: boolean;
  phoneRatio?: number;
}

export type BulkResult = { ok: true; entry: ExpenseEntry | PaymentEntry } | { ok: false; error: string };

/** 候補が見つからないときの科目（その他） */
export const FALLBACK_ACCOUNT = 'zappi';

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 月と日から YYYY-MM-DD を作る。存在しない日は null */
export function bulkDate(month: string, day: number | ''): string | null {
  if (day === '' || !Number.isInteger(day) || day < 1 || day > daysInMonth(month)) return null;
  return `${month}-${String(day).padStart(2, '0')}`;
}

/** 経費の科目：選んだもの → 候補 → その他 */
export function bulkAccount(text: string, chosen: string | null | undefined, learned: Record<string, string> = {}): string {
  return chosen || suggestAccount(text, learned) || FALLBACK_ACCOUNT;
}

/** 1行を取引データにする。科目を自分で選んでいない経費は「確認待ち」にする */
export function buildBulkEntry(row: BulkRow, ctx: BulkContext): BulkResult {
  const date = bulkDate(row.month, row.day);
  if (!date) return { ok: false, error: `日は1〜${daysInMonth(row.month)}で入れてください` };
  if (row.amount === '' || row.amount <= 0) return { ok: false, error: '金額を入れてください' };
  const text = row.text.trim();
  const base = { id: ctx.id, date, memo: '', createdAt: ctx.now, updatedAt: ctx.now };

  if (row.kind === 'payment') {
    // 請求額＝振込額として記録（差し引きのある入金は通常の「入金された」から入れる）
    return {
      ok: true,
      entry: { ...base, kind: 'payment', received: row.amount, billed: row.amount, adjustment: 0, fee: 0, client: text, status: 'confirmed' },
    };
  }

  const account = bulkAccount(text, row.account, ctx.learned);
  const phoneShare = account === 'tsushin' && ctx.phoneEnabled && ctx.phoneRatio ? ctx.phoneRatio : 100;
  return {
    ok: true,
    entry: {
      ...base,
      kind: 'expense',
      amount: row.amount,
      payMethod: row.payMethod ?? 'cash',
      account,
      vendor: text,
      businessRatio: phoneShare,
      status: row.account ? 'confirmed' : 'unconfirmed',
    },
  };
}

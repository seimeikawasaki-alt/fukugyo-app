import type { ExpenseEntry, PayMethod } from './types';

/**
 * 毎月の固定費（スマホ代・ネット代・家賃の事業分など）。
 * 登録しておくと、毎月の支払日が来たときに支払いの記録を自動で作る。
 */
export interface RecurringExpense {
  id: string;
  /** 支払先（例：ahamo） */
  vendor: string;
  amount: number;
  account: string;
  payMethod: PayMethod;
  /** 事業で使った割合（0〜100） */
  businessRatio: number;
  /** 毎月の支払日（1〜31。その月にない日は月末） */
  day: number;
  /** この月から作る（YYYY-MM） */
  startMonth: string;
  /** 最後に記録を作った月（YYYY-MM）。この月より後だけ作る */
  lastMonth?: string;
  /** 金額が毎月同じなら確定、変わるなら「確認待ち」で作る */
  fixedAmount: boolean;
  active: boolean;
  memo: string;
  createdAt: string;
  updatedAt: string;
}

/** さかのぼって作るのは最大この月数まで（入れ忘れていた期間が長すぎる場合の歯止め） */
export const MAX_CATCH_UP_MONTHS = 12;

const pad = (n: number) => String(n).padStart(2, '0');

export function addMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}

/** その月の支払日（月にない日は月末） */
export function payDate(month: string, day: number): string {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${pad(Math.min(Math.max(1, day), last))}`;
}

/**
 * 記録を作るべき月（支払日が今日までに来ていて、まだ作っていない月）。
 * 締めた月には作らない（その月は処理済みとして飛ばす）。
 * @returns months 作る月 / processedUpTo 処理済みにする最後の月
 */
export function dueMonths(t: RecurringExpense, today: string, closedMonths: string[]): { months: string[]; processedUpTo?: string } {
  if (!t.active) return { months: [] };
  const thisMonth = today.slice(0, 7);
  let from = t.lastMonth ? addMonth(t.lastMonth, 1) : t.startMonth;
  const earliest = addMonth(thisMonth, -(MAX_CATCH_UP_MONTHS - 1));
  if (from < earliest) from = earliest;
  const months: string[] = [];
  let processedUpTo: string | undefined;
  for (let m = from; m <= thisMonth; m = addMonth(m, 1)) {
    if (payDate(m, t.day) > today) break;
    processedUpTo = m;
    if (!closedMonths.includes(m)) months.push(m);
  }
  return { months, processedUpTo };
}

/** 次に記録を作る日（止めている場合は undefined） */
export function nextPayDate(t: RecurringExpense, today: string): string | undefined {
  if (!t.active) return undefined;
  let m = t.lastMonth ? addMonth(t.lastMonth, 1) : t.startMonth;
  if (m < today.slice(0, 7)) m = today.slice(0, 7);
  const d = payDate(m, t.day);
  return d >= today ? d : payDate(addMonth(m, 1), t.day);
}

/** 固定費から、その月の支払いの記録を作る。ID は固定費と月から決まるので、二重に作られない */
export function buildRecurringEntry(t: RecurringExpense, month: string, now: string): ExpenseEntry {
  return {
    id: `rec-${t.id}-${month}`,
    kind: 'expense',
    date: payDate(month, t.day),
    amount: t.amount,
    payMethod: t.payMethod,
    account: t.account,
    vendor: t.vendor,
    memo: t.memo || '毎月の固定費',
    businessRatio: t.businessRatio,
    status: t.fixedAmount ? 'confirmed' : 'unconfirmed',
    recurringId: t.id,
    createdAt: now,
    updatedAt: now,
  };
}

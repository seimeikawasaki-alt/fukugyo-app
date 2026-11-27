import { monthly } from './reports';
import type { JournalEntry } from './types';

/** 前年との比較（F13） */

export interface Totals {
  sales: number;
  expenses: number;
  /** もうけ＝売上−経費 */
  income: number;
}

export interface YearCompare {
  year: number;
  month: number; // 1〜12
  /** その月と前年同月 */
  thisMonth: Totals;
  lastYearMonth: Totals;
  /** 1月〜その月の合計と、前年の同じ期間 */
  toDate: Totals;
  lastYearToDate: Totals;
  /** 前年に記録が1件でもあるか */
  hasLastYear: boolean;
}

function sum(rows: { sales: number; expenses: number }[]): Totals {
  const sales = rows.reduce((s, r) => s + r.sales, 0);
  const expenses = rows.reduce((s, r) => s + r.expenses, 0);
  return { sales, expenses, income: sales - expenses };
}

export function compareWithLastYear(journals: JournalEntry[], year: number, month: number): YearCompare {
  const cur = monthly(journals, year);
  const prev = monthly(journals, year - 1);
  return {
    year,
    month,
    thisMonth: sum([cur[month - 1]]),
    lastYearMonth: sum([prev[month - 1]]),
    toDate: sum(cur.slice(0, month)),
    lastYearToDate: sum(prev.slice(0, month)),
    hasLastYear: journals.some((j) => j.date.startsWith(`${year - 1}-`)),
  };
}

/**
 * 前年からの増減率（%、整数に四捨五入）。
 * 前年が0以下（比べられない）のときは null。
 */
export function changePercent(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

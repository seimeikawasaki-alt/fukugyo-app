import { describe, expect, it } from 'vitest';
import { compareWithLastYear, changePercent } from './compare';
import type { JournalEntry } from './types';

const sale = (date: string, amount: number): JournalEntry => ({ entryId: date + amount, date, memo: '', debit: [{ account: 'nushikashi', amount }], credit: [{ account: 'uriage', amount }] });
const cost = (date: string, amount: number, account = 'ryohi'): JournalEntry => ({ entryId: date + amount, date, memo: '', debit: [{ account, amount }], credit: [{ account: 'nushikari', amount }] });

describe('前年との比較', () => {
  const journals = [
    sale('2025-03-25', 50000), sale('2025-11-25', 80000), cost('2025-11-10', 10000), sale('2025-12-25', 99999),
    sale('2026-03-25', 60000), sale('2026-11-25', 88000), cost('2026-11-10', 8000), cost('2026-01-05', 2000),
  ];

  it('同じ月と、1月からその月までの合計を前年と比べる', () => {
    const c = compareWithLastYear(journals, 2026, 11);
    expect(c.thisMonth).toEqual({ sales: 88000, expenses: 8000, income: 80000 });
    expect(c.lastYearMonth).toEqual({ sales: 80000, expenses: 10000, income: 70000 });
    expect(c.toDate).toEqual({ sales: 148000, expenses: 10000, income: 138000 });
    // 前年12月は期間外なので含めない
    expect(c.lastYearToDate).toEqual({ sales: 130000, expenses: 10000, income: 120000 });
    expect(c.hasLastYear).toBe(true);
  });

  it('前年の記録がなければ hasLastYear は false', () => {
    const c = compareWithLastYear(journals, 2025, 11);
    expect(c.hasLastYear).toBe(false);
    expect(c.lastYearToDate).toEqual({ sales: 0, expenses: 0, income: 0 });
  });

  it('インボイス調整の値引きは売上から引いて比べる', () => {
    const withAdj: JournalEntry = { entryId: 'a', date: '2026-11-30', memo: '', debit: [{ account: 'nushikashi', amount: 9727 }, { account: 'uriage', amount: 273 }], credit: [{ account: 'uriage', amount: 10000 }] };
    expect(compareWithLastYear([withAdj], 2026, 11).thisMonth.sales).toBe(9727);
  });

  it('増減率', () => {
    expect(changePercent(88000, 80000)).toBe(10);
    expect(changePercent(8000, 10000)).toBe(-20);
    expect(changePercent(1, 3)).toBe(-67);
    expect(changePercent(100, 0)).toBeNull();
    expect(changePercent(100, -50)).toBeNull();
  });
});

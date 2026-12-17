import { describe, expect, it } from 'vitest';
import { addMonth, buildRecurringEntry, dueMonths, nextPayDate, payDate, type RecurringExpense } from './recurring';

const t = (over: Partial<RecurringExpense> = {}): RecurringExpense => ({
  id: 'r1', vendor: 'ahamo', amount: 3300, account: 'tsushin', payMethod: 'card', businessRatio: 50, day: 25,
  startMonth: '2026-10', fixedAmount: true, active: true, memo: '', createdAt: '', updatedAt: '', ...over,
});

describe('毎月の固定費', () => {
  it('月の計算と、月にない日は月末', () => {
    expect(addMonth('2026-12', 1)).toBe('2027-01');
    expect(addMonth('2026-01', -1)).toBe('2025-12');
    expect(payDate('2027-02', 31)).toBe('2027-02-28');
    expect(payDate('2026-12', 31)).toBe('2026-12-31');
  });

  it('支払日が来た月だけ、開始月からまとめて作る', () => {
    expect(dueMonths(t(), '2026-12-17', [])).toEqual({ months: ['2026-10', '2026-11'], processedUpTo: '2026-11' });
    expect(dueMonths(t(), '2026-12-25', []).months).toEqual(['2026-10', '2026-11', '2026-12']);
  });

  it('作った月の次から。締めた月は作らずに飛ばす', () => {
    expect(dueMonths(t({ lastMonth: '2026-10' }), '2026-12-25', []).months).toEqual(['2026-11', '2026-12']);
    expect(dueMonths(t(), '2026-12-25', ['2026-11'])).toEqual({ months: ['2026-10', '2026-12'], processedUpTo: '2026-12' });
  });

  it('止めている固定費は作らない・さかのぼりは12か月まで', () => {
    expect(dueMonths(t({ active: false }), '2026-12-25', []).months).toEqual([]);
    const r = dueMonths(t({ startMonth: '2024-01', day: 1 }), '2026-12-17', []);
    expect(r.months[0]).toBe('2026-01');
    expect(r.months).toHaveLength(12);
  });

  it('次の支払日', () => {
    expect(nextPayDate(t({ lastMonth: '2026-11' }), '2026-12-17')).toBe('2026-12-25');
    expect(nextPayDate(t({ lastMonth: '2026-12' }), '2026-12-26')).toBe('2027-01-25');
    expect(nextPayDate(t({ active: false }), '2026-12-17')).toBeUndefined();
  });

  it('記録の中身：金額が毎月同じなら確定、変わるなら確認待ち。IDは月ごとに決まる', () => {
    const e = buildRecurringEntry(t(), '2026-11', 'now');
    expect(e).toMatchObject({ id: 'rec-r1-2026-11', date: '2026-11-25', amount: 3300, businessRatio: 50, status: 'confirmed', recurringId: 'r1', memo: '毎月の固定費' });
    expect(buildRecurringEntry(t({ fixedAmount: false }), '2026-11', 'now').status).toBe('unconfirmed');
  });
});

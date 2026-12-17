import { describe, expect, it } from 'vitest';
import { dayLabel, groupByDay } from './listGroup';
import { expenseBreakdown, type ProfitLoss } from './reports';

describe('一覧の日付見出し', () => {
  it('曜日つきの日付', () => {
    expect(dayLabel('2026-12-14')).toBe('12月14日（月）');
    expect(dayLabel('2027-01-01')).toBe('1月1日（金）');
  });
  it('日付ごとにまとめ、新しい日が先', () => {
    const g = groupByDay([{ date: '2026-12-01', id: 'a' }, { date: '2026-12-14', id: 'b' }, { date: '2026-12-01', id: 'c' }]);
    expect(g.map((x) => [x.date, x.items.map((i) => i.id)])).toEqual([
      ['2026-12-14', ['b']],
      ['2026-12-01', ['a', 'c']],
    ]);
  });
});

describe('経費の内訳', () => {
  const pl = (amounts: Record<string, number>): ProfitLoss => {
    const expenses = Object.entries(amounts).map(([account, amount]) => ({ account, name: account, amount }));
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
    return { sales: 0, expenses, totalExpenses, income: -totalExpenses };
  };

  it('多い順に、日常の言葉と割合で', () => {
    const r = expenseBreakdown(pl({ tsushin: 3000, ryohi: 6000, shomohin: 1000 }));
    expect(r).toEqual([
      { account: 'ryohi', label: '交通費', amount: 6000, percent: 60 },
      { account: 'tsushin', label: '通信費', amount: 3000, percent: 30 },
      { account: 'shomohin', label: '消耗品・備品', amount: 1000, percent: 10 },
    ]);
  });

  it('上位のあとは「その他の項目」にまとめる', () => {
    const r = expenseBreakdown(pl({ ryohi: 50, tsushin: 20, shomohin: 10, kaigi: 10, shosho: 5, tesuryo: 3, zappi: 2 }), 5);
    expect(r).toHaveLength(6);
    expect(r[5]).toEqual({ account: null, label: 'その他の項目（2件）', amount: 5, percent: 5 });
  });

  it('経費がなければ空', () => {
    expect(expenseBreakdown(pl({}))).toEqual([]);
  });
});

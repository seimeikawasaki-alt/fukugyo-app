import { describe, expect, it } from 'vitest';
import { filingNeed, filingProgress } from './filing';
import type { ExpenseEntry } from './types';

const base = { memo: '', createdAt: '', updatedAt: '' };
const exp = (date: string, status: 'confirmed' | 'unconfirmed' = 'confirmed'): ExpenseEntry => ({
  ...base, id: date + status, kind: 'expense', date, amount: 1000, payMethod: 'cash', account: 'ryohi', vendor: '', businessRatio: 100, status,
});

describe('申告が必要かの目安', () => {
  it('もうけが20万円を超えたら申告が必要な目安', () => {
    const r = filingNeed({ income: 200001, withheld: 0, blue: false });
    expect(r.kind).toBe('required');
  });
  it('20万円以下は住民税の申告が必要、あといくらで申告が必要になるか', () => {
    const r = filingNeed({ income: 150000, withheld: 0, blue: false });
    expect(r.kind).toBe('resident-only');
    expect(r.title).toBe('あと50,000円で確定申告が必要な目安に');
    expect(r.notes.join()).toContain('住民税の申告は必要');
  });
  it('20万円ちょうどは不要の側', () => {
    expect(filingNeed({ income: 200000, withheld: 0, blue: false }).kind).toBe('resident-only');
  });
  it('源泉徴収があれば、戻る可能性を伝える', () => {
    expect(filingNeed({ income: 90000, withheld: 10210, blue: false }).notes.join()).toContain('10,210円は、確定申告すると戻る可能性');
    expect(filingNeed({ income: 0, withheld: 1021, blue: false }).kind).toBe('no-income');
  });
});

describe('確定申告までの進み具合', () => {
  it('記録・確認・締めの状況と、受付開始までの日数', () => {
    const p = filingProgress({
      year: 2026,
      today: '2026-12-17',
      entries: [exp('2026-10-05'), exp('2026-11-03'), exp('2026-12-01', 'unconfirmed')],
      closedMonths: ['2026-10'],
    });
    expect(p.steps.map((s) => [s.key, s.state, s.detail])).toEqual([
      ['record', 'done', '3件'],
      ['check', 'current', '確認待ち1件'],
      // 12月はまだ終わっていないので締める対象は10月・11月
      ['close', 'todo', '1/2か月'],
      ['file', 'todo', '2/16から'],
    ]);
    expect(p.daysLeft).toBe(61);
    expect(p.inPeriod).toBe(false);
  });

  it('申告期間中は締め切りまでの日数', () => {
    const p = filingProgress({ year: 2026, today: '2027-03-01', entries: [exp('2026-05-01')], closedMonths: ['2026-05'] });
    expect(p.inPeriod).toBe(true);
    expect(p.daysLeft).toBe(14);
    expect(p.steps.map((s) => s.state)).toEqual(['done', 'done', 'done', 'current']);
  });

  it('記録がなければ最初の段階から', () => {
    const p = filingProgress({ year: 2026, today: '2026-06-01', entries: [], closedMonths: [] });
    expect(p.steps[0].state).toBe('current');
  });
});

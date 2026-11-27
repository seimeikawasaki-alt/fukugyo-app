import { describe, expect, it } from 'vitest';
import { buildBulkEntry, bulkDate, bulkAccount, daysInMonth, FALLBACK_ACCOUNT, type BulkRow } from './bulk';
import { toJournal, isBalanced } from './journal';

const ctx = { id: 'x1', now: '2026-11-27T00:00:00.000Z' };
const row = (p: Partial<BulkRow>): BulkRow => ({ kind: 'expense', month: '2026-01', day: 15, amount: 1000, text: '', ...p });

describe('まとめて入力', () => {
  it('月の日数（うるう年を含む）', () => {
    expect(daysInMonth('2026-01')).toBe(31);
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-04')).toBe(30);
  });

  it('存在しない日は日付にしない', () => {
    expect(bulkDate('2026-01', 5)).toBe('2026-01-05');
    expect(bulkDate('2026-02', 29)).toBeNull();
    expect(bulkDate('2026-04', 31)).toBeNull();
    expect(bulkDate('2026-01', 0)).toBeNull();
    expect(bulkDate('2026-01', '')).toBeNull();
  });

  it('日・金額が不正なら保存しない', () => {
    expect(buildBulkEntry(row({ day: 32 }), ctx)).toEqual({ ok: false, error: '日は1〜31で入れてください' });
    expect(buildBulkEntry(row({ month: '2026-02', day: 30 }), ctx)).toEqual({ ok: false, error: '日は1〜28で入れてください' });
    expect(buildBulkEntry(row({ amount: '' }), ctx).ok).toBe(false);
    expect(buildBulkEntry(row({ amount: 0 }), ctx).ok).toBe(false);
  });

  it('経費：内容から科目の候補を出し、確認待ちにする', () => {
    const r = buildBulkEntry(row({ text: ' JR 新宿→渋谷 ', amount: 210 }), ctx);
    expect(r.ok).toBe(true);
    if (!r.ok || r.entry.kind !== 'expense') throw new Error();
    expect(r.entry).toMatchObject({ date: '2026-01-15', amount: 210, account: 'ryohi', vendor: 'JR 新宿→渋谷', businessRatio: 100, status: 'unconfirmed', payMethod: 'cash' });
    expect(isBalanced(toJournal(r.entry)!)).toBe(true);
  });

  it('経費：候補がなければ「その他」、自分で選べば確定', () => {
    expect(bulkAccount('よくわからない店', null)).toBe(FALLBACK_ACCOUNT);
    expect(bulkAccount('よくわからない店', null, { よくわからない店: 'kenshu' })).toBe('kenshu');
    const r = buildBulkEntry(row({ text: 'JR', account: 'shomohin', payMethod: 'card' }), ctx);
    if (!r.ok || r.entry.kind !== 'expense') throw new Error();
    expect(r.entry).toMatchObject({ account: 'shomohin', status: 'confirmed', payMethod: 'card' });
  });

  it('経費：スマホ代は初期設定の割合で按分する', () => {
    const r = buildBulkEntry(row({ text: 'docomo', amount: 8000 }), { ...ctx, phoneEnabled: true, phoneRatio: 50 });
    if (!r.ok || r.entry.kind !== 'expense') throw new Error();
    expect(r.entry).toMatchObject({ account: 'tsushin', businessRatio: 50 });
    expect(toJournal(r.entry)!.debit[0].amount).toBe(4000);
  });

  it('入金：振込額をそのまま売上にする', () => {
    const r = buildBulkEntry(row({ kind: 'payment', text: 'A社', amount: 86399, day: 25 }), ctx);
    if (!r.ok || r.entry.kind !== 'payment') throw new Error();
    expect(r.entry).toMatchObject({ date: '2026-01-25', received: 86399, billed: 86399, adjustment: 0, fee: 0, client: 'A社', status: 'confirmed' });
    const j = toJournal(r.entry)!;
    expect(isBalanced(j)).toBe(true);
    expect(j.credit).toEqual([{ account: 'uriage', amount: 86399 }]);
  });
});

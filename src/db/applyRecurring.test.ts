import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyRecurring, db } from './db';
import { exportBackup, importBackup } from '../lib/backup';
import type { RecurringExpense } from '../domain/recurring';

const t: RecurringExpense = {
  id: 'r1', vendor: 'ahamo', amount: 3300, account: 'tsushin', payMethod: 'card', businessRatio: 50, day: 25,
  startMonth: '2026-10', fixedAmount: true, active: true, memo: '', createdAt: '', updatedAt: '',
};

describe('固定費の自動入力（端末内の保存）', () => {
  beforeEach(async () => {
    await Promise.all([db.entries.clear(), db.recurring.clear(), db.closedMonths.clear()]);
  });

  it('支払日が来た月の分を入れ、2回目は二重に入れない', async () => {
    await db.recurring.put(t);
    expect(await applyRecurring('2026-12-17')).toBe(2);
    expect(await applyRecurring('2026-12-17')).toBe(0);
    expect((await db.entries.toArray()).map((e) => e.date).sort()).toEqual(['2026-10-25', '2026-11-25']);
    expect((await db.recurring.get('r1'))?.lastMonth).toBe('2026-11');
    expect(await applyRecurring('2026-12-25')).toBe(1);
  });

  it('締めた月には入れない。消した記録は作り直さない', async () => {
    await db.closedMonths.put({ month: '2026-10', closedAt: '' });
    await db.recurring.put(t);
    expect(await applyRecurring('2026-12-17')).toBe(1);
    await db.entries.delete('rec-r1-2026-11');
    expect(await applyRecurring('2026-12-20')).toBe(0);
  });

  it('バックアップに固定費の登録も含まれる', async () => {
    await db.recurring.put(t);
    const file = await exportBackup('pw-123456');
    await db.recurring.clear();
    await importBackup(file, 'pw-123456');
    expect(await db.recurring.get('r1')).toMatchObject({ vendor: 'ahamo', amount: 3300 });
  });
});

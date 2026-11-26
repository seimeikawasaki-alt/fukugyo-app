import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db, saveEntry, saveSettings, getSettings } from '../db/db';
import { exportBackup, importBackup, WrongPasswordError } from './backup';
import type { ExpenseEntry } from '../domain/types';

const entry: ExpenseEntry = {
  id: 'x1', kind: 'expense', date: '2026-11-01', amount: 1280, payMethod: 'cash', account: 'ryohi', vendor: 'JR', memo: '',
  businessRatio: 100, status: 'confirmed', createdAt: '', updatedAt: '', receiptId: 'r1',
};

describe('バックアップと復元', () => {
  it('暗号化して書き出し、同じパスワードで元に戻せる', async () => {
    await saveSettings({ onboarded: true, phoneEnabled: true, phoneRatio: 40 });
    await saveEntry(entry);
    await db.receipts.put({ id: 'r1', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }) });

    const file = await exportBackup('correct-horse');
    const outer = JSON.parse(await file.text());
    expect(Object.keys(outer).sort()).toEqual(['data', 'iv', 'salt', 'v']); // 中身は暗号化されている
    expect(() => JSON.parse(atob(outer.data))).toThrow();

    await db.entries.clear();
    await db.receipts.clear();
    await expect(importBackup(file, 'wrong-password')).rejects.toBeInstanceOf(WrongPasswordError);

    expect(await importBackup(file, 'correct-horse')).toBe(1);
    expect(((await db.entries.get('x1')) as ExpenseEntry | undefined)?.vendor).toBe('JR');
    expect((await getSettings()).phoneRatio).toBe(40);
    const r = await db.receipts.get('r1');
    expect(new Uint8Array(await r!.blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('締め済みの月を直すと履歴が残る', async () => {
    await db.closedMonths.put({ month: '2026-11', closedAt: '' });
    await saveEntry({ ...entry, amount: 1500 });
    const logs = await db.auditLog.where('entryId').equals('x1').toArray();
    expect(logs.at(-1)?.before).toMatchObject({ amount: 1280 });
    expect(logs.at(-1)?.after).toMatchObject({ amount: 1500 });
  });
});

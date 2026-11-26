import Dexie, { type Table } from 'dexie';
import type { Entry } from '../domain/types';
import type { FilingMethod } from '../domain/blueReturn';
import { vendorKey } from '../domain/suggest';

export interface AppSettings {
  key: 'app';
  onboarded: boolean;
  disclaimerAccepted: boolean;
  openDate?: string;
  applyDate?: string;
  filingMethod: FilingMethod;
  phoneEnabled: boolean;
  phoneRatio: number;
  useInvoiceAdjust: boolean;
  /** 減額率の手動上書き（%）。未設定なら期間ごとの目安を使う */
  adjustRateOverride?: number;
  lastBackupAt?: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  key: 'app',
  onboarded: false,
  disclaimerAccepted: false,
  filingMethod: 'undecided',
  phoneEnabled: false,
  phoneRatio: 50,
  useInvoiceAdjust: false,
};

export interface Receipt {
  id: string;
  blob: Blob;
}

export interface Rule {
  key: string;
  account: string;
}

export interface ClosedMonth {
  month: string; // YYYY-MM
  closedAt: string;
}

export interface AuditLog {
  id?: number;
  at: string;
  action: 'update' | 'delete';
  entryId: string;
  before: Entry;
  after?: Entry;
}

class AppDB extends Dexie {
  settings!: Table<AppSettings, string>;
  entries!: Table<Entry, string>;
  receipts!: Table<Receipt, string>;
  rules!: Table<Rule, string>;
  closedMonths!: Table<ClosedMonth, string>;
  auditLog!: Table<AuditLog, number>;

  constructor() {
    super('fukugyo');
    this.version(1).stores({
      settings: 'key',
      entries: 'id, date, kind, status',
      receipts: 'id',
      rules: 'key',
      closedMonths: 'month',
      auditLog: '++id, entryId, at',
    });
  }
}

export const db = new AppDB();

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
export const nowIso = () => new Date().toISOString();

export async function getSettings(): Promise<AppSettings> {
  return { ...DEFAULT_SETTINGS, ...((await db.settings.get('app')) ?? {}) };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<void> {
  const cur = await getSettings();
  await db.settings.put({ ...cur, ...patch, key: 'app' });
}

export async function isClosed(date: string): Promise<boolean> {
  return !!(await db.closedMonths.get(date.slice(0, 7)));
}

/** 取引を保存。締め済みの月の既存取引を変えた場合は履歴を残す */
export async function saveEntry(entry: Entry): Promise<void> {
  await db.transaction('rw', db.entries, db.auditLog, db.closedMonths, async () => {
    const before = await db.entries.get(entry.id);
    if (before && ((await isClosed(before.date)) || (await isClosed(entry.date)))) {
      await db.auditLog.add({ at: nowIso(), action: 'update', entryId: entry.id, before, after: entry });
    }
    await db.entries.put({ ...entry, updatedAt: nowIso() });
  });
}

export async function deleteEntry(id: string): Promise<Entry | undefined> {
  return db.transaction('rw', db.entries, db.auditLog, db.closedMonths, async () => {
    const before = await db.entries.get(id);
    if (!before) return undefined;
    if (await isClosed(before.date)) {
      await db.auditLog.add({ at: nowIso(), action: 'delete', entryId: id, before });
    }
    await db.entries.delete(id);
    return before;
  });
}

export async function learnRule(vendor: string, account: string): Promise<void> {
  const key = vendorKey(vendor);
  if (key.length >= 2) await db.rules.put({ key, account });
}

export async function learnedRules(): Promise<Record<string, string>> {
  const rows = await db.rules.toArray();
  return Object.fromEntries(rows.map((r) => [r.key, r.account]));
}

/** 端末のストレージを消されにくくする（対応ブラウザのみ） */
export async function requestPersist(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

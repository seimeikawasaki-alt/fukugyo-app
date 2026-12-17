import { db, type AppSettings } from '../db/db';

/**
 * バックアップ：全テーブルを JSON にし、パスワードから作った鍵で AES-GCM 暗号化する。
 * 形式：{ v, salt, iv, data }（すべて base64）
 */

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 310_000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function blobToB64(blob: Blob): Promise<string> {
  return b64(await blob.arrayBuffer());
}

export async function exportBackup(password: string): Promise<Blob> {
  const receipts = await db.receipts.toArray();
  const payload = {
    app: 'fukugyo',
    exportedAt: new Date().toISOString(),
    settings: await db.settings.toArray(),
    entries: await db.entries.toArray(),
    rules: await db.rules.toArray(),
    closedMonths: await db.closedMonths.toArray(),
    auditLog: await db.auditLog.toArray(),
    recurring: await db.recurring.toArray(),
    receipts: await Promise.all(receipts.map(async (r) => ({ id: r.id, type: r.blob.type, data: await blobToB64(r.blob) }))),
  };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(payload)));
  const file = JSON.stringify({ v: 1, salt: b64(salt), iv: b64(iv), data: b64(cipher) });
  return new Blob([file], { type: 'application/octet-stream' });
}

export class WrongPasswordError extends Error {}

/** 復元：今のデータを消して、バックアップの内容に置き換える */
export async function importBackup(file: Blob, password: string): Promise<number> {
  const outer = JSON.parse(await file.text());
  if (outer.v !== 1) throw new Error('バックアップファイルの形式が違います');
  const key = await deriveKey(password, unb64(outer.salt));
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(outer.iv) }, key, unb64(outer.data));
  } catch {
    throw new WrongPasswordError('パスワードが違います');
  }
  const p = JSON.parse(dec.decode(plain));
  if (p.app !== 'fukugyo') throw new Error('このアプリのバックアップではありません');
  await db.transaction('rw', [db.settings, db.entries, db.rules, db.closedMonths, db.auditLog, db.receipts, db.recurring], async () => {
    await Promise.all([db.settings.clear(), db.entries.clear(), db.rules.clear(), db.closedMonths.clear(), db.auditLog.clear(), db.receipts.clear(), db.recurring.clear()]);
    await db.settings.bulkPut(p.settings as AppSettings[]);
    await db.entries.bulkPut(p.entries);
    await db.rules.bulkPut(p.rules);
    await db.closedMonths.bulkPut(p.closedMonths);
    await db.auditLog.bulkPut(p.auditLog);
    // 固定費は後から追加した表なので、古いバックアップには無い
    await db.recurring.bulkPut(p.recurring ?? []);
    await db.receipts.bulkPut(
      p.receipts.map((r: { id: string; type: string; data: string }) => ({ id: r.id, blob: new Blob([unb64(r.data)], { type: r.type }) })),
    );
  });
  return p.entries.length;
}

/** ファイルを保存（iPhone では共有シートから「ファイルに保存」→ iCloud Drive を選べる） */
export async function saveFile(blob: Blob, filename: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

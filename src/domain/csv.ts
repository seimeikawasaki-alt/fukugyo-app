import { getAccount } from './accounts';
import type { JournalEntry } from './types';

function cell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]): string {
  // Excel・Numbers で文字化けしないよう BOM を付ける
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** 仕訳帳CSV（1行1明細。複合仕訳は同じ番号で複数行） */
export function journalCsv(journals: JournalEntry[]): string {
  const rows: (string | number)[][] = [['番号', '日付', '借方科目', '借方金額', '貸方科目', '貸方金額', '摘要']];
  journals.forEach((j, i) => {
    const n = Math.max(j.debit.length, j.credit.length);
    for (let k = 0; k < n; k++) {
      const d = j.debit[k];
      const c = j.credit[k];
      rows.push([
        i + 1,
        j.date,
        d ? getAccount(d.account).name : '',
        d ? d.amount : '',
        c ? getAccount(c.account).name : '',
        c ? c.amount : '',
        k === 0 ? j.memo : '',
      ]);
    }
  });
  return toCsv(rows);
}

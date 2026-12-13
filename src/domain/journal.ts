import type { Entry, JournalEntry, ExpenseEntry } from './types';

/** 家事按分後の経費額（円未満切り捨て） */
export function businessAmount(e: Pick<ExpenseEntry, 'amount' | 'businessRatio'>): number {
  const ratio = Math.min(100, Math.max(0, e.businessRatio));
  return Math.floor((e.amount * ratio) / 100);
}

/** 取引から仕訳を生成する。金額0の行は出さない。 */
export function toJournal(e: Entry): JournalEntry | null {
  const nonZero = <T extends { amount: number }>(lines: T[]) => lines.filter((l) => l.amount !== 0);
  switch (e.kind) {
    case 'expense': {
      const amt = businessAmount(e);
      if (amt <= 0) return null;
      const memo = [e.vendor, e.memo, e.businessRatio < 100 ? `事業分${e.businessRatio}%` : '']
        .filter(Boolean)
        .join(' ');
      return {
        entryId: e.id,
        date: e.date,
        memo,
        debit: [{ account: e.account, amount: amt }],
        credit: [{ account: 'nushikari', amount: amt }],
      };
    }
    case 'invoice': {
      const net = e.amount - e.adjustment;
      if (net <= 0) return null;
      return {
        entryId: e.id,
        date: e.date,
        memo: [e.client, e.memo, '請求', e.adjustment ? `値引${e.adjustment}円` : ''].filter(Boolean).join(' '),
        debit: [{ account: 'urikake', amount: net }],
        credit: [{ account: 'uriage', amount: net }],
      };
    }
    case 'payment': {
      if (e.invoiceId) {
        // 売上と値引きは請求時に計上済み。入金で売掛金を消す
        return {
          entryId: e.id,
          date: e.date,
          memo: [e.client, e.memo, '入金'].filter(Boolean).join(' '),
          // 源泉徴収税は所得税の前払い（事業の経費ではない）ので、入金額と同じく事業主貸にする
          debit: nonZero([
            { account: 'nushikashi', amount: e.received + (e.withholding ?? 0) },
            { account: 'tesuryo', amount: e.fee },
          ]),
          credit: [{ account: 'urikake', amount: e.billed - e.adjustment }],
        };
      }
      return {
        entryId: e.id,
        date: e.date,
        memo: [e.client, e.memo, '入金'].filter(Boolean).join(' '),
        debit: nonZero([
          { account: 'nushikashi', amount: e.received + (e.withholding ?? 0) },
          { account: 'uriage', amount: e.adjustment },
          { account: 'tesuryo', amount: e.fee },
        ]),
        credit: [{ account: 'uriage', amount: e.billed }],
      };
    }
  }
}

export function toJournals(entries: Entry[]): JournalEntry[] {
  return entries
    .map(toJournal)
    .filter((j): j is JournalEntry => j !== null)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export function isBalanced(j: JournalEntry): boolean {
  const sum = (ls: { amount: number }[]) => ls.reduce((s, l) => s + l.amount, 0);
  return sum(j.debit) === sum(j.credit);
}

import { ALL_ACCOUNTS, EXPENSE_ACCOUNTS, getAccount } from './accounts';
import type { Entry, JournalEntry } from './types';

/** -0 を出さない符号反転 */
const neg = (n: number) => (n === 0 ? 0 : -n);

export interface LedgerRow {
  date: string;
  memo: string;
  counter: string; // 相手科目
  debit: number;
  credit: number;
  balance: number;
}

/** 科目ごとの借方合計−貸方合計 */
export function balances(journals: JournalEntry[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const j of journals) {
    for (const l of j.debit) m.set(l.account, (m.get(l.account) ?? 0) + l.amount);
    for (const l of j.credit) m.set(l.account, (m.get(l.account) ?? 0) - l.amount);
  }
  return m;
}

export function filterYear(journals: JournalEntry[], year: number): JournalEntry[] {
  return journals.filter((j) => j.date.startsWith(`${year}-`));
}

export interface ProfitLoss {
  sales: number;
  expenses: { account: string; name: string; amount: number }[];
  totalExpenses: number;
  /** 青色申告特別控除前の所得金額 */
  income: number;
}

export function profitLoss(journals: JournalEntry[]): ProfitLoss {
  const b = balances(journals);
  const sales = neg(b.get('uriage') ?? 0);
  const expenses = EXPENSE_ACCOUNTS.map((a) => ({ account: a.id, name: a.name, amount: b.get(a.id) ?? 0 })).filter(
    (e) => e.amount !== 0,
  );
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  return { sales, expenses, totalExpenses, income: sales - totalExpenses };
}

export interface BalanceSheet {
  assets: { name: string; amount: number }[];
  liabilitiesEquity: { name: string; amount: number }[];
  totalAssets: number;
  totalLiabilitiesEquity: number;
}

/**
 * 対象年の仕訳（期首の繰越を含む）。
 * この帳簿の作りでは、翌年に繰り越す資産は売掛金だけなので、
 * 期首に「売掛金 / 元入金」を前年末の売掛金残高で立てる。
 */
export function yearJournals(all: JournalEntry[], year: number): JournalEntry[] {
  const before = all.filter((j) => j.date < `${year}-01-01`);
  const carried = balances(before).get('urikake') ?? 0;
  const opening: JournalEntry[] =
    carried !== 0
      ? [
          {
            entryId: `opening-${year}`,
            date: `${year}-01-01`,
            memo: '前年からの繰越',
            debit: [{ account: 'urikake', amount: carried }],
            credit: [{ account: 'motoire', amount: carried }],
          },
        ]
      : [];
  return [...opening, ...filterYear(all, year)];
}

/** 期末の貸借対照表（yearJournals の結果を渡す） */
export function balanceSheet(journals: JournalEntry[]): BalanceSheet {
  const b = balances(journals);
  const pl = profitLoss(journals);
  const assets = [
    { name: '売掛金', amount: b.get('urikake') ?? 0 },
    { name: '事業主貸', amount: b.get('nushikashi') ?? 0 },
  ];
  const liabilitiesEquity = [
    { name: '事業主借', amount: neg(b.get('nushikari') ?? 0) },
    { name: '元入金', amount: neg(b.get('motoire') ?? 0) },
    { name: '青色申告特別控除前の所得金額', amount: pl.income },
  ];
  const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
  return { assets, liabilitiesEquity, totalAssets: sum(assets), totalLiabilitiesEquity: sum(liabilitiesEquity) };
}

/** 期首の元入金（yearJournals の繰越から） */
export function openingCapital(journals: JournalEntry[]): number {
  return neg(balances(journals).get('motoire') ?? 0);
}

/** 月別の売上・経費（決算書2ページ目の月別売上にも使う） */
export function monthly(journals: JournalEntry[], year: number): { month: number; sales: number; expenses: number }[] {
  const rows = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, sales: 0, expenses: 0 }));
  for (const j of filterYear(journals, year)) {
    const m = Number(j.date.slice(5, 7)) - 1;
    for (const l of j.credit) if (l.account === 'uriage') rows[m].sales += l.amount;
    for (const l of j.debit) {
      if (l.account === 'uriage') rows[m].sales -= l.amount;
      if (getAccount(l.account).type === 'expense') rows[m].expenses += l.amount;
    }
  }
  return rows;
}

/** 総勘定元帳 */
export function ledger(journals: JournalEntry[], account: string): LedgerRow[] {
  const type = getAccount(account).type;
  const debitNormal = type === 'asset' || type === 'expense';
  let balance = 0;
  const rows: LedgerRow[] = [];
  for (const j of journals) {
    const names = (ls: { account: string }[]) => ls.map((l) => getAccount(l.account).name).join('・');
    for (const l of j.debit) {
      if (l.account !== account) continue;
      balance += debitNormal ? l.amount : -l.amount;
      rows.push({ date: j.date, memo: j.memo, counter: names(j.credit), debit: l.amount, credit: 0, balance });
    }
    for (const l of j.credit) {
      if (l.account !== account) continue;
      balance += debitNormal ? -l.amount : l.amount;
      rows.push({ date: j.date, memo: j.memo, counter: names(j.debit), debit: 0, credit: l.amount, balance });
    }
  }
  return rows;
}

/** 元帳に1件以上出てくる科目 */
export function usedAccounts(journals: JournalEntry[]): string[] {
  const used = new Set<string>();
  for (const j of journals) for (const l of [...j.debit, ...j.credit]) used.add(l.account);
  return ALL_ACCOUNTS.filter((a) => used.has(a.id)).map((a) => a.id);
}

export interface PayerSummary {
  /** 支払者（取引先）の名前 */
  client: string;
  /** 源泉徴収される前の支払金額（請求額） */
  paid: number;
  /** 源泉徴収税額 */
  withheld: number;
}

/**
 * 確定申告書の「所得の内訳」用：源泉徴収された入金を取引先ごとにまとめる（入金日の年で集計）。
 */
export function withholdingByPayer(entries: Entry[], year: number): { payers: PayerSummary[]; total: number } {
  const map = new Map<string, PayerSummary>();
  for (const e of entries) {
    if (e.kind !== 'payment' || !e.date.startsWith(`${year}-`) || !e.withholding) continue;
    const client = e.client.trim() || '（名前なし）';
    const cur = map.get(client) ?? { client, paid: 0, withheld: 0 };
    cur.paid += e.billed;
    cur.withheld += e.withholding;
    map.set(client, cur);
  }
  const payers = [...map.values()].sort((a, b) => b.paid - a.paid);
  return { payers, total: payers.reduce((s, p) => s + p.withheld, 0) };
}

export interface BreakdownItem {
  /** 経費の項目。まとめた「その他」は null */
  account: string | null;
  label: string;
  amount: number;
  /** 経費の合計に対する割合（%、整数） */
  percent: number;
}

/** 経費の内訳（多い順に top 件、残りは「その他の項目」にまとめる） */
export function expenseBreakdown(pl: ProfitLoss, top = 5): BreakdownItem[] {
  const total = pl.totalExpenses;
  if (total <= 0) return [];
  const pct = (n: number) => Math.round((n / total) * 100);
  const sorted = [...pl.expenses].filter((e) => e.amount > 0).sort((a, b) => b.amount - a.amount);
  const items: BreakdownItem[] = sorted.slice(0, top).map((e) => ({ account: e.account, label: getAccount(e.account).label ?? e.name, amount: e.amount, percent: pct(e.amount) }));
  const rest = sorted.slice(top).reduce((s, e) => s + e.amount, 0);
  if (rest > 0) items.push({ account: null, label: `その他の項目（${sorted.length - top}件）`, amount: rest, percent: pct(rest) });
  return items;
}

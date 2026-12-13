import { describe, expect, it } from 'vitest';
import { toJournals, toJournal, isBalanced, businessAmount } from './journal';
import { profitLoss, balanceSheet, yearJournals, monthly, ledger, openingCapital, withholdingByPayer } from './reports';
import { expectedAdjustment, splitDifference, adjustmentPeriodFor, withholdingTax, detectWithholding } from './invoiceAdjust';
import { judgeReturnKind, blueDeduction, firstBlueYear, addMonths, rollWeekend } from './blueReturn';
import { suggestAccount, vendorKey } from './suggest';
import { parseReceipt, parseAmount, parseDate } from './receiptParse';
import { journalCsv } from './csv';
import type { Entry, ExpenseEntry, PaymentEntry, InvoiceEntry } from './types';

const base = { memo: '', status: 'confirmed' as const, createdAt: '', updatedAt: '' };
let seq = 0;
const exp = (date: string, amount: number, account: string, businessRatio = 100, vendor = ''): ExpenseEntry => ({
  ...base, id: `e${++seq}`, kind: 'expense', date, amount, payMethod: 'cash', account, vendor, businessRatio,
});
const pay = (date: string, billed: number, adjustment: number, fee: number, invoiceId?: string): PaymentEntry => ({
  ...base, id: `p${++seq}`, kind: 'payment', date, billed, adjustment, fee, received: billed - adjustment - fee, client: 'A社', invoiceId,
});
const inv = (id: string, date: string, amount: number, adjustment: number): InvoiceEntry => ({
  ...base, id, kind: 'invoice', date, amount, adjustment, client: 'A社',
});

/**
 * 正解データ：友人の想定に近い1年分
 * - 1〜11月：毎月 税込88,000円を請求し入金（1〜9月は1.82%、10〜11月は2.73%の値引き）。11月だけ振込手数料440円
 * - 12月：88,000円を請求（値引き2,402円）、入金は翌年1月
 * - 経費：スマホ代 月8,000円×事業50%、交通費 計30,000円、打ち合わせ 5,000円
 */
function goldenEntries(): Entry[] {
  const entries: Entry[] = [];
  for (let m = 1; m <= 11; m++) {
    const date = `2026-${String(m).padStart(2, '0')}-25`;
    const adj = m <= 9 ? 1601 : 2402;
    entries.push(pay(date, 88000, adj, m === 11 ? 440 : 0));
    entries.push(exp(`2026-${String(m).padStart(2, '0')}-10`, 8000, 'tsushin', 50, 'docomo'));
  }
  entries.push(exp('2026-12-10', 8000, 'tsushin', 50, 'docomo'));
  entries.push(exp('2026-04-02', 12000, 'ryohi'));
  entries.push(exp('2026-08-19', 18000, 'ryohi'));
  entries.push(exp('2026-06-05', 5000, 'kaigi'));
  entries.push(inv('inv-dec', '2026-12-25', 88000, 2402));
  entries.push(pay('2027-01-20', 88000, 2402, 0, 'inv-dec'));
  return entries;
}

describe('正解データ（2026年分）', () => {
  const all = toJournals(goldenEntries());
  const y2026 = yearJournals(all, 2026);

  it('すべての仕訳の貸借が一致する', () => {
    expect(all.every(isBalanced)).toBe(true);
  });

  it('損益計算書', () => {
    const pl = profitLoss(y2026);
    expect(pl.sales).toBe(1_034_385);
    expect(pl.totalExpenses).toBe(83_440);
    expect(pl.income).toBe(950_945);
    expect(pl.expenses.find((e) => e.account === 'tsushin')?.amount).toBe(48_000);
    expect(pl.expenses.find((e) => e.account === 'tesuryo')?.amount).toBe(440);
  });

  it('貸借対照表が一致する', () => {
    const bs = balanceSheet(y2026);
    expect(bs.assets).toEqual([
      { name: '売掛金', amount: 85_598 },
      { name: '事業主貸', amount: 948_347 },
    ]);
    expect(bs.totalAssets).toBe(1_033_945);
    expect(bs.totalLiabilitiesEquity).toBe(1_033_945);
  });

  it('青色申告特別控除（e-Tax 65万円／紙 55万円）', () => {
    expect(blueDeduction(2026, 'blue', 'etax', 950_945)).toBe(650_000);
    expect(blueDeduction(2026, 'blue', 'paper', 950_945)).toBe(550_000);
    expect(blueDeduction(2026, 'white', 'etax', 950_945)).toBe(0);
    expect(blueDeduction(2026, 'blue', 'etax', 300_000)).toBe(300_000);
  });

  it('月別売上', () => {
    const rows = monthly(all, 2026);
    expect(rows[0].sales).toBe(86_399);
    expect(rows[11].sales).toBe(85_598);
    expect(rows[10].expenses).toBe(4_440);
  });

  it('2027年は売掛金を繰り越し、入金で消える', () => {
    const y2027 = yearJournals(all, 2027);
    expect(openingCapital(y2027)).toBe(85_598);
    const bs = balanceSheet(y2027);
    expect(bs.assets.find((a) => a.name === '売掛金')?.amount).toBe(0);
    expect(bs.totalAssets).toBe(bs.totalLiabilitiesEquity);
    expect(profitLoss(y2027).sales).toBe(0);
  });

  it('総勘定元帳の残高', () => {
    const rows = ledger(y2026, 'tsushin');
    expect(rows.length).toBe(12);
    expect(rows.at(-1)?.balance).toBe(48_000);
  });

  it('CSVに全明細が出る', () => {
    const csv = journalCsv(y2026);
    expect(csv.startsWith('﻿番号,日付')).toBe(true);
    expect(csv).toContain('通信費,4000,事業主借,4000');
  });
});

describe('家事按分', () => {
  it('円未満切り捨て', () => {
    expect(businessAmount({ amount: 7980, businessRatio: 30 })).toBe(2394);
    expect(businessAmount({ amount: 1000, businessRatio: 0 })).toBe(0);
  });
});

describe('インボイス調整', () => {
  it('期間ごとの減額率', () => {
    expect(adjustmentPeriodFor('2026-09-30')?.ratePercent).toBe(1.82);
    expect(adjustmentPeriodFor('2026-10-01')?.ratePercent).toBe(2.73);
    expect(adjustmentPeriodFor('2031-10-01')?.ratePercent).toBe(9.09);
    expect(adjustmentPeriodFor('2023-01-01')).toBeNull();
  });
  it('11万円の請求で3,003円（2026年10月以降の2.73%）', () => {
    expect(expectedAdjustment(110000, '2026-10-15')).toBe(3003);
    expect(expectedAdjustment(110000, '2026-10-15', 2.73)).toBe(3003);
  });
  it('差額を値引きと手数料に分ける', () => {
    expect(splitDifference(88000, 85158, '2026-11-25', true)).toEqual({ adjustment: 2402, fee: 440, withholding: 0 });
    expect(splitDifference(88000, 87560, '2026-11-25', false)).toEqual({ adjustment: 0, fee: 440, withholding: 0 });
    expect(splitDifference(88000, 88000, '2026-11-25', true)).toEqual({ adjustment: 0, fee: 0, withholding: 0 });
  });
});

describe('青色／白色の判定', () => {
  it('3月15日までの申請はその年から青色', () => {
    expect(judgeReturnKind(2026, '2020-04-01', '2026-03-10').kind).toBe('blue');
  });
  it('開業から2か月以内の申請はその年から青色', () => {
    expect(judgeReturnKind(2026, '2026-05-10', '2026-07-10').kind).toBe('blue');
  });
  it('期限を過ぎた申請は翌年から青色', () => {
    const r = judgeReturnKind(2026, '2025-06-01', '2026-04-01');
    expect(r.kind).toBe('white');
    expect(r.firstBlueYear).toBe(2027);
    expect(judgeReturnKind(2027, '2025-06-01', '2026-04-01').kind).toBe('blue');
  });
  it('開業から2か月を過ぎた申請は翌年から', () => {
    expect(firstBlueYear('2026-05-10', '2026-07-21')).toBe(2027);
  });
  it('1月15日以前の開業は3月15日が期限', () => {
    expect(firstBlueYear('2026-01-05', '2026-03-13')).toBe(2026);
  });
  it('期限が土日なら翌月曜まで', () => {
    expect(rollWeekend('2026-03-15')).toBe('2026-03-16'); // 2026-03-15 は日曜
    expect(firstBlueYear('2020-01-01', '2026-03-16')).toBe(2026);
  });
  it('月末の加算', () => {
    expect(addMonths('2026-12-31', 2)).toBe('2027-02-28');
  });
  it('未入力は不明', () => {
    expect(judgeReturnKind(2026).kind).toBe('unknown');
  });
});

describe('勘定科目の候補', () => {
  it('内蔵キーワード', () => {
    expect(suggestAccount('ENEOS 渋谷SS')).toBe('ryohi');
    expect(suggestAccount('ドトールコーヒー')).toBe('kaigi');
    expect(suggestAccount('au料金')).toBe('tsushin');
    expect(suggestAccount('ラウンジ')).toBeNull();
  });
  it('学習したルールを優先', () => {
    const learned = { [vendorKey('スターバックス')]: 'settai' };
    expect(suggestAccount('スターバックス', learned)).toBe('settai');
  });
});

describe('レシート読み取り', () => {
  const sample = `ドトールコーヒーショップ\n渋谷店\nTEL 03-1234-5678\n2026年11月3日(火) 10:21\nブレンドM 350\nジャーマンドック 380\n小計 ¥730\n合計 ¥730\nお預り ¥1,000\nお釣り ¥270`;
  it('日付・金額・店名', () => {
    expect(parseReceipt(sample, 2026)).toMatchObject({ date: '2026-11-03', amount: 730, vendor: 'ドトールコーヒー' });
  });
  it('全角や令和表記', () => {
    expect(parseDate('令和８年１２月１日', 2026)).toBe('2026-12-01');
    expect(parseAmount('合計　￥１２，３４０')).toBe(12340);
  });
});

describe('源泉徴収', () => {
  it('税額：100万円以下は10.21%、超える部分は20.42%（円未満切り捨て）', () => {
    expect(withholdingTax(100000)).toBe(10210);
    expect(withholdingTax(55555)).toBe(5672);
    expect(withholdingTax(1_500_000)).toBe(102100 + 102100);
  });

  it('差額が源泉徴収税（＋振込手数料）なら分けて入れる', () => {
    // 10万円の請求、源泉 10,210円 を引かれて 89,790円 入金
    expect(splitDifference(100000, 89790, '2026-11-25', false)).toEqual({ adjustment: 0, fee: 0, withholding: 10210 });
    // さらに振込手数料 440円
    expect(splitDifference(100000, 89350, '2026-11-25', false)).toEqual({ adjustment: 0, fee: 440, withholding: 10210 });
    // 請求書で消費税を分けて書いた場合（税抜 10万円 → 源泉 10,210円）
    expect(splitDifference(110000, 99790, '2026-11-25', false)).toEqual({ adjustment: 0, fee: 0, withholding: 10210 });
  });

  it('振込手数料だけの差額は源泉徴収にしない', () => {
    expect(splitDifference(3000, 2670, '2026-11-25', false)).toEqual({ adjustment: 0, fee: 330, withholding: 0 });
    expect(detectWithholding(100000, 5000)).toBe(0);
  });

  it('源泉徴収税は経費にせず、売上は請求額のまま', () => {
    const inv: InvoiceEntry = { ...base, id: 'i1', kind: 'invoice', date: '2026-10-31', amount: 100000, adjustment: 0, client: 'B社' };
    const pay: PaymentEntry = { ...base, id: 'p1', kind: 'payment', date: '2026-11-30', billed: 100000, received: 89350, adjustment: 0, fee: 440, withholding: 10210, client: 'B社', invoiceId: 'i1' };
    const pl = profitLoss(toJournals([inv, pay]));
    expect(pl.sales).toBe(100000);
    expect(pl.totalExpenses).toBe(440);
    const j = toJournal(pay)!;
    expect(j.debit.reduce((s, l) => s + l.amount, 0)).toBe(j.credit.reduce((s, l) => s + l.amount, 0));
  });

  it('確定申告書の「所得の内訳」用に取引先ごとにまとめる', () => {
    const p = (id: string, date: string, client: string, billed: number, withholding: number): PaymentEntry => ({ ...base, id, kind: 'payment', date, billed, received: billed - withholding, adjustment: 0, fee: 0, withholding, client });
    const r = withholdingByPayer([p('a', '2026-03-31', 'B社', 100000, 10210), p('b', '2026-04-30', 'B社', 50000, 5105), p('c', '2026-05-31', 'C社', 30000, 0), p('d', '2025-12-31', 'B社', 10000, 1021)], 2026);
    expect(r.payers).toEqual([{ client: 'B社', paid: 150000, withheld: 15315 }]);
    expect(r.total).toBe(15315);
  });
});

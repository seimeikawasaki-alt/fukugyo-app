/**
 * 年度別の税制設定。毎年12〜1月に国税庁の資料を見て更新する。
 * ここ以外に税の数値を書かないこと。
 */

export interface AdjustmentPeriod {
  /** この日以降（含む）に適用。YYYY-MM-DD */
  from: string;
  /** 税込請求額に対する減額率（%） */
  ratePercent: number;
  /** 取引先が仕入税額控除できる割合（参考表示用） */
  deductiblePercent: number;
}

/**
 * インボイス未登録事業者との取引で、取引先が控除できない消費税分を
 * 合意により値引きする場合の目安（法律上の義務ではない）。
 * 減額率 = 10/110 × (1 − 控除割合)
 */
export const INVOICE_ADJUSTMENT_PERIODS: AdjustmentPeriod[] = [
  { from: '2023-10-01', ratePercent: 1.82, deductiblePercent: 80 },
  { from: '2026-10-01', ratePercent: 2.73, deductiblePercent: 70 },
  { from: '2028-10-01', ratePercent: 4.55, deductiblePercent: 50 },
  { from: '2030-10-01', ratePercent: 6.36, deductiblePercent: 30 },
  { from: '2031-10-01', ratePercent: 9.09, deductiblePercent: 0 },
];

/**
 * 報酬・料金の源泉徴収税率（復興特別所得税を含む。2037年分まで）。
 * 1回の支払いが100万円以下の部分は 10.21%、超える部分は 20.42%。
 */
export const WITHHOLDING = {
  ratePercent: 10.21,
  threshold: 1_000_000,
  overRatePercent: 20.42,
};

/**
 * 会社員（年末調整を受けている人）の副業で、所得税の確定申告が原則いらない所得の上限（この金額以下なら不要の目安）。
 * 住民税の申告はこの金額以下でも必要。
 */
export const SIDE_INCOME_NO_FILING_LIMIT = 200_000;

export interface YearConfig {
  year: number;
  /** 確定申告の期間 */
  filingStart: string;
  filingEnd: string;
  /** 青色申告特別控除 */
  blueDeductionEtax: number;
  blueDeductionPaper: number;
}

export const YEAR_CONFIGS: Record<number, YearConfig> = {
  2026: {
    year: 2026,
    filingStart: '2027-02-16',
    filingEnd: '2027-03-15',
    blueDeductionEtax: 650000,
    blueDeductionPaper: 550000,
  },
};

export function getYearConfig(year: number): YearConfig {
  const c = YEAR_CONFIGS[year];
  if (c) return c;
  // 未登録の年は直近の設定を流用し、期限だけ機械的にずらす（要更新の目印）
  const latest = Math.max(...Object.keys(YEAR_CONFIGS).map(Number));
  const base = YEAR_CONFIGS[latest];
  return {
    ...base,
    year,
    filingStart: `${year + 1}-02-16`,
    filingEnd: `${year + 1}-03-15`,
  };
}

export function isYearConfigured(year: number): boolean {
  return year in YEAR_CONFIGS;
}

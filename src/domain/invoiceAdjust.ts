import { INVOICE_ADJUSTMENT_PERIODS, WITHHOLDING, type AdjustmentPeriod } from './taxConfig';

/** 日付に対応する減額率の期間を返す（2023-10-01より前は null） */
export function adjustmentPeriodFor(date: string, periods = INVOICE_ADJUSTMENT_PERIODS): AdjustmentPeriod | null {
  let found: AdjustmentPeriod | null = null;
  for (const p of periods) {
    if (date >= p.from) found = p;
  }
  return found;
}

/** 税込請求額に対する目安の値引き額（円未満切り捨て） */
export function expectedAdjustment(billed: number, date: string, ratePercentOverride?: number): number {
  const rate = ratePercentOverride ?? adjustmentPeriodFor(date)?.ratePercent ?? 0;
  return Math.floor((billed * rate) / 100);
}

/** 源泉徴収税額（円未満切り捨て）。100万円を超える部分は高い税率 */
export function withholdingTax(base: number, w = WITHHOLDING): number {
  if (base <= 0) return 0;
  const low = Math.min(base, w.threshold);
  const high = Math.max(0, base - w.threshold);
  return Math.floor((low * w.ratePercent + high * w.overRatePercent) / 100);
}

/** 振込手数料として自然な範囲。残りが0円か、この範囲なら「源泉徴収＋振込手数料」とみなす */
const MIN_FEE = 100;
const MAX_FEE = 1000;

/**
 * 差額が源泉徴収らしいか調べ、らしければ税額を返す。
 * 源泉徴収の対象額は、税込の請求額か、消費税を除いた額（請求書で消費税を分けて書いた場合）のどちらか。
 */
export function detectWithholding(billed: number, diff: number): number {
  const bases = [billed, Math.round((billed * 100) / 110)];
  let best = 0;
  let bestRest = Infinity;
  for (const b of bases) {
    const w = withholdingTax(b);
    const rest = diff - w;
    if (w > 0 && (rest === 0 || (rest >= MIN_FEE && rest <= MAX_FEE)) && rest < bestRest) {
      best = w;
      bestRest = rest;
    }
  }
  return best;
}

export interface PaymentSplit {
  adjustment: number;
  fee: number;
  withholding: number;
}

/**
 * 請求額と入金額の差額を、源泉徴収税・インボイス調整・振込手数料に分ける（利用者が画面で修正できる）。
 * 1. 差額が源泉徴収の税額（＋手数料程度）に合えば源泉徴収税とみなす
 * 2. 残りのうち目安の値引き額までをインボイス調整、残りを手数料とみなす
 */
export function splitDifference(billed: number, received: number, date: string, useAdjustment: boolean, ratePercentOverride?: number): PaymentSplit {
  const diff = billed - received;
  if (diff <= 0) return { adjustment: 0, fee: 0, withholding: 0 };
  const withholding = detectWithholding(billed, diff);
  const rest = diff - withholding;
  if (!useAdjustment) return { adjustment: 0, fee: rest, withholding };
  const expected = expectedAdjustment(billed, date, ratePercentOverride);
  const adjustment = Math.min(rest, expected);
  return { adjustment, fee: rest - adjustment, withholding };
}

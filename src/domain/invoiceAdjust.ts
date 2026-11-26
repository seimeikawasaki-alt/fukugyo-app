import { INVOICE_ADJUSTMENT_PERIODS, type AdjustmentPeriod } from './taxConfig';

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

export interface PaymentSplit {
  adjustment: number;
  fee: number;
}

/**
 * 請求額と入金額の差額を、インボイス調整と振込手数料に分ける。
 * 差額のうち目安の値引き額までを調整、残りを手数料とみなす（利用者が画面で修正できる）。
 */
export function splitDifference(billed: number, received: number, date: string, useAdjustment: boolean, ratePercentOverride?: number): PaymentSplit {
  const diff = billed - received;
  if (diff <= 0) return { adjustment: 0, fee: 0 };
  if (!useAdjustment) return { adjustment: 0, fee: diff };
  const expected = expectedAdjustment(billed, date, ratePercentOverride);
  const adjustment = Math.min(diff, expected);
  return { adjustment, fee: diff - adjustment };
}

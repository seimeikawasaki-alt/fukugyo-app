import { getYearConfig } from './taxConfig';

export type FilingMethod = 'etax' | 'paper' | 'undecided';

/** YYYY-MM-DD に月を足す（月末をはみ出す場合はその月の末日） */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const total = m - 1 + months;
  const ny = y + Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** 土日なら翌月曜にずらす（祝日は考慮しない） */
export function rollWeekend(date: string): string {
  const dt = new Date(`${date}T00:00:00Z`);
  const dow = dt.getUTCDay();
  const add = dow === 6 ? 2 : dow === 0 ? 1 : 0;
  dt.setUTCDate(dt.getUTCDate() + add);
  return dt.toISOString().slice(0, 10);
}

/** 申請した年の申請期限 */
export function applicationDeadline(openDate: string, applyYear: number): string {
  const openedThisYearLate = openDate >= `${applyYear}-01-16` && openDate <= `${applyYear}-12-31`;
  const raw = openedThisYearLate ? addMonths(openDate, 2) : `${applyYear}-03-15`;
  return rollWeekend(raw);
}

/** 何年分から青色になるか */
export function firstBlueYear(openDate: string, applyDate: string): number {
  const y = Number(applyDate.slice(0, 4));
  return applyDate <= applicationDeadline(openDate, y) ? y : y + 1;
}

export type ReturnKind = 'blue' | 'white' | 'unknown';

export interface ReturnKindResult {
  kind: ReturnKind;
  /** 画面に出す説明 */
  reason: string;
  firstBlueYear?: number;
}

export function judgeReturnKind(year: number, openDate?: string, applyDate?: string): ReturnKindResult {
  if (!applyDate) {
    return { kind: 'unknown', reason: '青色申告承認申請書の提出日が未入力です' };
  }
  const open = openDate ?? '1900-01-01';
  const first = firstBlueYear(open, applyDate);
  if (year >= first) {
    return { kind: 'blue', reason: `${first}年分から青色申告です`, firstBlueYear: first };
  }
  return {
    kind: 'white',
    reason: `申請期限（${applicationDeadline(open, Number(applyDate.slice(0, 4)))}）を過ぎているため、${year}年分は白色申告、${first}年分から青色申告です`,
    firstBlueYear: first,
  };
}

/** 青色申告特別控除額（控除前所得が上限） */
export function blueDeduction(year: number, kind: ReturnKind, method: FilingMethod, incomeBeforeDeduction: number): number {
  if (kind !== 'blue') return 0;
  const cfg = getYearConfig(year);
  const max = method === 'etax' ? cfg.blueDeductionEtax : cfg.blueDeductionPaper;
  return Math.max(0, Math.min(max, incomeBeforeDeduction));
}

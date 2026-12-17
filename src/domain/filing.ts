import { SIDE_INCOME_NO_FILING_LIMIT, getYearConfig } from './taxConfig';
import type { Entry } from './types';

/**
 * ホームに出す「確定申告までの進み具合」と「申告が必要かの目安」。
 * 個別の税務判断はしない。会社員の副業を前提にした目安として示す。
 */

export type FilingNeedKind = 'required' | 'resident-only' | 'no-income';

export interface FilingNeed {
  kind: FilingNeedKind;
  /** 短い見出し */
  title: string;
  /** 補足（上から大事な順） */
  notes: string[];
}

export function filingNeed(opts: { income: number; withheld: number; blue: boolean }): FilingNeed {
  const { income, withheld, blue } = opts;
  const limit = SIDE_INCOME_NO_FILING_LIMIT;
  const notes: string[] = [];
  if (income > limit) {
    if (withheld > 0) notes.push(`源泉徴収された${withheld.toLocaleString('ja-JP')}円は、申告で精算されます（払いすぎなら戻ります）`);
    if (blue) notes.push('青色申告の控除は、期限内に申告すると受けられます');
    return { kind: 'required', title: '確定申告が必要な目安です', notes };
  }
  if (income <= 0) {
    if (withheld > 0) notes.push(`源泉徴収された${withheld.toLocaleString('ja-JP')}円は、申告すると戻る可能性があります`);
    return { kind: 'no-income', title: 'まだもうけは出ていません', notes };
  }
  notes.push(`もうけが${(limit / 10000).toLocaleString('ja-JP')}万円以下なら所得税の確定申告は不要の場合がありますが、住民税の申告は必要です（お住まいの市区町村へ）`);
  if (withheld > 0) notes.push(`源泉徴収された${withheld.toLocaleString('ja-JP')}円は、確定申告すると戻る可能性があります`);
  notes.push('医療費控除やふるさと納税などで確定申告をする場合は、副業の分も含めて申告が必要です');
  return { kind: 'resident-only', title: `あと${(limit - income).toLocaleString('ja-JP')}円で確定申告が必要な目安に`, notes };
}

export type StepState = 'done' | 'current' | 'todo';

export interface ProgressStep {
  key: 'record' | 'check' | 'close' | 'file';
  label: string;
  detail: string;
  state: StepState;
}

export interface FilingProgress {
  /** 対象の年分 */
  year: number;
  steps: ProgressStep[];
  /** 申告期間中か */
  inPeriod: boolean;
  /** 受付開始まで（期間前）または締め切りまで（期間中）の日数。締め切り後は null */
  daysLeft: number | null;
  filingStart: string;
  filingEnd: string;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** 今日から見て、締めるべき月（終わった月）の最後。対象年が終わっていれば12 */
function lastFinishedMonth(year: number, today: string): number {
  const ty = Number(today.slice(0, 4));
  if (ty > year) return 12;
  if (ty < year) return 0;
  return Number(today.slice(5, 7)) - 1;
}

export function filingProgress(opts: { year: number; today: string; entries: Entry[]; closedMonths: string[] }): FilingProgress {
  const { year, today, entries, closedMonths } = opts;
  const cfg = getYearConfig(year);
  const yearEntries = entries.filter((e) => e.date.startsWith(`${year}-`));
  const unconfirmed = yearEntries.filter((e) => e.status === 'unconfirmed').length;

  const last = lastFinishedMonth(year, today);
  const months = new Set(yearEntries.map((e) => e.date.slice(0, 7)).filter((m) => Number(m.slice(5)) <= last));
  const closed = [...months].filter((m) => closedMonths.includes(m)).length;

  const inPeriod = today >= cfg.filingStart && today <= cfg.filingEnd;
  const daysLeft = today < cfg.filingStart ? daysBetween(today, cfg.filingStart) : inPeriod ? daysBetween(today, cfg.filingEnd) : null;

  const recordDone = yearEntries.length > 0;
  const checkDone = recordDone && unconfirmed === 0;
  const closeDone = recordDone && closed === months.size && last === 12;

  const steps: ProgressStep[] = [
    { key: 'record', label: '記録', detail: `${yearEntries.length}件`, state: recordDone ? 'done' : 'current' },
    { key: 'check', label: '確認', detail: unconfirmed ? `確認待ち${unconfirmed}件` : recordDone ? '確認済み' : '—', state: checkDone ? 'done' : 'todo' },
    { key: 'close', label: '月の締め', detail: months.size ? `${closed}/${months.size}か月` : recordDone ? '月末に' : '—', state: closeDone ? 'done' : 'todo' },
    { key: 'file', label: '申告', detail: inPeriod ? '受付中' : daysLeft !== null ? `${Number(cfg.filingStart.slice(5, 7))}/${Number(cfg.filingStart.slice(8))}から` : '期限後', state: 'todo' },
  ];
  // 最初の「まだ」の段階を「いまここ」にする
  const firstTodo = steps.find((s) => s.state !== 'done');
  if (firstTodo) firstTodo.state = 'current';

  return { year, steps, inPeriod, daysLeft, filingStart: cfg.filingStart, filingEnd: cfg.filingEnd };
}

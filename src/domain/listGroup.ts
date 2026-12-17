/** 一覧の見出し用：記録を日付ごとにまとめる */

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

/** 2026-12-14 → 12月14日（月） */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${m}月${d}日（${WEEK[w]}）`;
}

export interface DayGroup<T> {
  date: string;
  label: string;
  items: T[];
}

/** 新しい日付が先。同じ日の中は渡された順のまま */
export function groupByDay<T extends { date: string }>(items: T[]): DayGroup<T>[] {
  const map = new Map<string, T[]>();
  for (const it of items) map.set(it.date, [...(map.get(it.date) ?? []), it]);
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([date, list]) => ({ date, label: dayLabel(date), items: list }));
}

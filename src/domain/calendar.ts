import { getYearConfig } from './taxConfig';
import { applicationDeadline } from './blueReturn';

/**
 * 期限をカレンダーに登録するためのファイル（.ics）を作る。
 * サーバーを持たないため、通知は端末のカレンダーアプリに任せる。
 */

export interface CalendarEvent {
  /** 同じ予定を入れ直したときに重ならないよう、毎回同じ値にする */
  uid: string;
  /** 終日の予定の日付 YYYY-MM-DD */
  date: string;
  title: string;
  description: string;
  /** 予定の日の何日前の朝9時に知らせるか（0 = 当日） */
  alertDaysBefore: number[];
  /** 毎月くり返す回数（指定しなければ1回だけ） */
  monthlyCount?: number;
}

export interface DeadlineOptions {
  /** 今日 YYYY-MM-DD */
  today: string;
  openDate?: string;
  applyDate?: string;
  /** 毎月の記録確認のリマインダーを入れるか */
  monthlyReminder: boolean;
}

/** 毎月のリマインダーの日（何日に知らせるか） */
export const MONTHLY_REMINDER_DAY = 5;

/** 今日から見て、次に申告する年分（申告期限がまだ過ぎていない最初の年） */
export function nextFilingYear(today: string): number {
  const y = Number(today.slice(0, 4));
  return getYearConfig(y - 1).filingEnd >= today ? y - 1 : y;
}

/** 今日以降で最初の青色申告承認申請書の期限 */
export function nextApplicationDeadline(today: string, openDate?: string): { date: string; firstYear: number } {
  const y = Number(today.slice(0, 4));
  const open = openDate ?? '1900-01-01';
  for (const year of [y, y + 1]) {
    const date = applicationDeadline(open, year);
    if (date >= today) return { date, firstYear: year };
  }
  // ここには来ない（翌年の期限は必ず今日より後）
  return { date: applicationDeadline(open, y + 1), firstYear: y + 1 };
}

/** 今日以降で最初の「毎月◯日」 */
function nextMonthlyDate(today: string, day: number): string {
  const [y, m, d] = today.split('-').map(Number);
  const dd = String(day).padStart(2, '0');
  if (d <= day) return `${y}-${String(m).padStart(2, '0')}-${dd}`;
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, '0')}-${dd}`;
}

export function deadlineEvents(opts: DeadlineOptions): CalendarEvent[] {
  const year = nextFilingYear(opts.today);
  const cfg = getYearConfig(year);
  const events: CalendarEvent[] = [];

  if (cfg.filingStart >= opts.today) {
    events.push({
      uid: `filing-start-${year}`,
      date: cfg.filingStart,
      title: `${year}年分の確定申告の受付が始まります`,
      description: '副業帳簿の「申告」で転記ガイドを開き、作成コーナーで申告書を作りましょう。',
      alertDaysBefore: [0],
    });
  }
  events.push({
    uid: `filing-end-${year}`,
    date: cfg.filingEnd,
    title: `${year}年分の確定申告の締め切り`,
    description: '今日が提出の締め切りです。まだの場合は副業帳簿の「申告」から準備を進めてください。',
    alertDaysBefore: [7, 1],
  });

  if (!opts.applyDate) {
    const app = nextApplicationDeadline(opts.today, opts.openDate);
    events.push({
      uid: `blue-apply-${app.firstYear}`,
      date: app.date,
      title: '青色申告承認申請書の提出期限（目安）',
      description: `この日までに税務署へ出すと、${app.firstYear}年分から青色申告にできる目安です。出したら副業帳簿の設定に提出日を入れてください。`,
      alertDaysBefore: [14, 3],
    });
  }

  if (opts.monthlyReminder) {
    events.push({
      uid: 'monthly-check',
      date: nextMonthlyDate(opts.today, MONTHLY_REMINDER_DAY),
      title: '副業帳簿：先月分の記録を確認',
      description: '先月の支払い・請求・入金の入れ忘れがないか確認し、「一覧」で確定と月の締めをしましょう。',
      alertDaysBefore: [0],
      monthlyCount: 12,
    });
  }
  return events;
}

/** iCalendar の文字列で使えない文字を逃がす */
export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

/** 1行75バイトを超えないよう折り返す（日本語は1文字3バイトなので文字の途中で切らない） */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    // 2行目以降は先頭の空白1バイトを含めて75バイト
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + b > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const compact = (date: string) => date.replace(/-/g, '');

function nextDay(date: string): string {
  const dt = new Date(`${date}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

/** 終日の予定の開始（0時）から見た「◯日前の朝9時」 */
function alarmTrigger(daysBefore: number): string {
  if (daysBefore === 0) return 'PT9H';
  if (daysBefore === 1) return '-PT15H';
  return `-P${daysBefore - 1}DT15H`;
}

/**
 * @param stamp 作成日時（UTC）。YYYYMMDDTHHMMSSZ
 */
export function buildIcs(events: CalendarEvent[], stamp: string): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//fukugyo-app//deadlines//JA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@fukugyo-app`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(e.date))}`,
      `SUMMARY:${escapeText(e.title)}`,
      `DESCRIPTION:${escapeText(e.description)}`,
      'TRANSP:TRANSPARENT',
    );
    if (e.monthlyCount) lines.push(`RRULE:FREQ=MONTHLY;COUNT=${e.monthlyCount}`);
    for (const d of e.alertDaysBefore) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(e.title)}`, `TRIGGER:${alarmTrigger(d)}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

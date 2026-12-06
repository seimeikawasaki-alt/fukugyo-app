import { describe, expect, it } from 'vitest';
import { buildIcs, deadlineEvents, escapeText, foldLine, nextApplicationDeadline, nextFilingYear } from './calendar';

const STAMP = '20261206T000000Z';

describe('期限のカレンダー登録', () => {
  it('次に申告する年分：3月15日までは前年分、過ぎたら今年分', () => {
    expect(nextFilingYear('2027-03-15')).toBe(2026);
    expect(nextFilingYear('2027-03-16')).toBe(2027);
    expect(nextFilingYear('2026-12-06')).toBe(2026);
  });

  it('申告の受付開始と締め切りを入れる（日付は taxConfig から）', () => {
    const ev = deadlineEvents({ today: '2026-12-06', applyDate: '2026-02-01', monthlyReminder: false });
    expect(ev.map((e) => [e.uid, e.date])).toEqual([
      ['filing-start-2026', '2027-02-16'],
      ['filing-end-2026', '2027-03-15'],
    ]);
    expect(ev[1].alertDaysBefore).toEqual([7, 1]);
  });

  it('受付が始まった後は締め切りだけ', () => {
    const ev = deadlineEvents({ today: '2027-02-20', applyDate: '2026-02-01', monthlyReminder: false });
    expect(ev.map((e) => e.uid)).toEqual(['filing-end-2026']);
  });

  it('申請書を出していなければ申請期限を入れる', () => {
    // 11月20日開業 → 2か月後の1月20日（水）まで。今年分から青色にできる
    expect(nextApplicationDeadline('2026-12-06', '2026-11-20')).toEqual({ date: '2027-01-20', firstYear: 2026 });
    // 前から開業していて今年の3月15日を過ぎた → 来年の3月15日（2027年は月曜）
    expect(nextApplicationDeadline('2026-12-06', '2025-04-01')).toEqual({ date: '2027-03-15', firstYear: 2027 });
    const ev = deadlineEvents({ today: '2026-12-06', openDate: '2025-04-01', monthlyReminder: false });
    expect(ev.find((e) => e.uid === 'blue-apply-2027')?.date).toBe('2027-03-15');
  });

  it('毎月のリマインダーは次の5日から12回', () => {
    const ev = deadlineEvents({ today: '2026-12-06', applyDate: '2026-02-01', monthlyReminder: true });
    const m = ev.find((e) => e.uid === 'monthly-check')!;
    expect(m.date).toBe('2027-01-05');
    expect(m.monthlyCount).toBe(12);
    expect(deadlineEvents({ today: '2026-12-05', applyDate: '2026-02-01', monthlyReminder: true }).find((e) => e.uid === 'monthly-check')!.date).toBe('2026-12-05');
  });

  it('ファイルの形式：終日の予定・通知・くり返し・改行はCRLF', () => {
    const ics = buildIcs(deadlineEvents({ today: '2026-12-06', applyDate: '2026-02-01', monthlyReminder: true }), STAMP);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/\n/);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270315\r\nDTEND;VALUE=DATE:20270316');
    // 7日前と前日の朝9時
    expect(ics).toContain('TRIGGER:-P6DT15H');
    expect(ics).toContain('TRIGGER:-PT15H');
    expect(ics).toContain('TRIGGER:PT9H');
    expect(ics).toContain('RRULE:FREQ=MONTHLY;COUNT=12');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
  });

  it('専門用語を使わない', () => {
    const ics = buildIcs(deadlineEvents({ today: '2026-12-06', monthlyReminder: true }), STAMP);
    const text = ics.replace(/\r\n /g, '');
    for (const w of ['借方', '貸方', '仕訳', '事業主借', '事業主貸']) expect(text).not.toContain(w);
  });

  it('記号を逃がす', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });

  it('長い行は75バイト以内で、文字の途中で切らずに折り返す', () => {
    const line = 'DESCRIPTION:' + 'あ'.repeat(60);
    const folded = foldLine(line);
    const enc = new TextEncoder();
    for (const part of folded.split('\r\n')) expect(enc.encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').map((p, i) => (i === 0 ? p : p.slice(1))).join('')).toBe(line);
  });
});

import { describe, expect, it } from 'vitest';
import { ocrOutcome, summarizeOcr, type OcrLog } from './ocrStats';
import { parseReceipt } from './receiptParse';

describe('読み取りの当たり具合', () => {
  const saved = { amount: 1280, date: '2026-12-10', vendor: 'ドトールコーヒー' };

  it('そのまま・直した・読み取れなかったを見分ける', () => {
    expect(ocrOutcome({ amount: 1280, date: '2026-12-10', vendor: 'ドトール コーヒー' }, saved)).toEqual({ amount: 'hit', date: 'hit', vendor: 'hit' });
    expect(ocrOutcome({ amount: 1230, date: '2026-12-01', vendor: 'ド卜ール' }, saved)).toEqual({ amount: 'fixed', date: 'fixed', vendor: 'fixed' });
    expect(ocrOutcome({}, saved)).toEqual({ amount: 'missed', date: 'missed', vendor: 'missed' });
  });

  it('店名を消して保存したら、当たりにしない', () => {
    expect(ocrOutcome({ vendor: '領収書' }, { ...saved, vendor: '' }).vendor).toBe('fixed');
  });

  it('読み取り方ごとに割合を出す', () => {
    const l = (source: OcrLog['source'], amount: OcrLog['amount'], vendor: OcrLog['vendor']): OcrLog => ({ at: '', source, amount, date: 'hit', vendor });
    const r = summarizeOcr([l('camera', 'hit', 'fixed'), l('camera', 'fixed', 'missed'), l('camera', 'hit', 'hit'), l('text', 'hit', 'hit')]);
    expect(r.camera).toEqual({ count: 3, amount: 67, date: 100, vendor: 33 });
    expect(r.text).toEqual({ count: 1, amount: 100, date: 100, vendor: 100 });
    expect(summarizeOcr([])).toEqual({});
  });
});

describe('コピーした文字（iPhone の文字認識）から読み取る', () => {
  // 文字認識の結果は、文字の大きさがなく行ごとの文字だけになる
  const live = ['ドトールコーヒーショップ', '渋谷店', 'TEL 03-1234-5678', '2026年12月10日(木) 10:21', 'ブレンドM 2点', '¥660', '小計', '¥1,320', '(内消費税等 ¥120)', '合計', '¥1,320', 'お預り', '¥2,000', 'お釣り', '¥680'].join('\n');

  it('金額・日付・店名が入る', () => {
    expect(parseReceipt(live, 2026)).toMatchObject({ amount: 1320, date: '2026-12-10', vendor: 'ドトールコーヒー' });
  });
});

import { describe, expect, it } from 'vitest';
import { findKnownStore, normalizeOcrText, parseReceipt, vendorCandidates } from './receiptParse';

describe('レシートの店名', () => {
  it('1文字ずつ入る空白を取る（金額の区切りの空白も）', () => {
    expect(normalizeOcrText('ロ ー ソ ン 新 宿 店\n合 計 ¥1, 280')).toBe('ローソン新宿店\n合計 ¥1,280');
    // 英数字どうしの空白は残す
    expect(normalizeOcrText('ENEOS 渋谷 SS')).toBe('ENEOS 渋谷 SS');
  });

  it('ロゴが読めなくても、よく使われるお店の名前が文中にあれば正式名で入れる', () => {
    const text = '@#%\n株式会社ローソン\n東京都品川区大崎1-11-2\nTEL 03-0000-0000\n合計 ¥540';
    expect(parseReceipt(text, 2026).vendor).toBe('ローソン');
  });

  it('読み間違い（長音が「一」、1文字違い）でも見つける', () => {
    expect(findKnownStore(['フアミリ一マ一ト'])).toBe('ファミリーマート');
    expect(findKnownStore(['セブンーイレブン 渋谷店'])).toBe('セブン-イレブン');
    expect(findKnownStore(['マツモトキヨツ'])).toBe('マツモトキヨシ');
  });

  it('短い名前は行の先頭だけ（ライオンをイオンにしない）', () => {
    expect(findKnownStore(['ライオン歯磨'])).toBeUndefined();
    expect(findKnownStore(['イオン品川シーサイド店'])).toBe('イオン');
  });

  it('知らないお店は「◯◯店」の前の行や会社名から', () => {
    const text = '|| ;\n喫茶 みどり\n駅前店\n〒150-0001 東京都渋谷区1-2-3\nTEL 03-1111-2222\n2026年11月5日 14:02\nブレンド 480\nお茶_128\nサンド1280\n合計 ¥480';
    expect(vendorCandidates(text)).toEqual(['喫茶みどり', '駅前店']);
    expect(vendorCandidates('有限会社 山田文具\n領収書\n合計 1,100円')[0]).toBe('有限会社山田文具');
  });

  it('記号ばかりの行・住所・日付・定型文は店名にしない', () => {
    const text = '"| ア( ;:\n23 mm 加\n領収書\n2026/11/05 12:00\n東京都新宿区西新宿2-8-1\nいらっしゃいませ\n合計 ¥300';
    expect(vendorCandidates(text)).toEqual([]);
    expect(parseReceipt(text, 2026).vendor).toBeUndefined();
  });

  it('候補は最大3つで、読み取った文字も返す', () => {
    const r = parseReceipt('セ ブ ン - イ レ ブ ン\n品川駅前店\n株式会社 セブン-イレブン・ジャパン\n合計 ¥1,000', 2026);
    expect(r.vendor).toBe('セブン-イレブン');
    expect(r.vendorCandidates.length).toBeLessThanOrEqual(3);
    expect(r.text).toContain('セブン-イレブン');
    expect(r.amount).toBe(1000);
  });
});

import { describe, expect, it } from 'vitest';
import { amountFromLines, findKnownStore, fixDigits, normalizeOcrText, parseAmount, parseReceipt, vendorCandidates, vendorFromLines } from './receiptParse';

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

describe('文字の大きさを使った推定', () => {
  const L = (text: string, height = 20, confidence?: number) => ({ text, height, confidence });

  it('領収書：宛名（様）は使わず、「金額」の後の大きな文字を店名にする', () => {
    const lines = [L('領収書', 40), L('山田太郎 様', 26), L('金額 ¥12,345-', 34), L('但し お品代として', 20), L('上記正に領収いたしました', 18), L('有限会社 みどり商店', 36), L('東京都中野区中野1-2-3', 18), L('TEL 03-1234-5678', 18)];
    const r = parseReceipt(lines.map((l) => l.text).join('\n'), 2026, lines);
    expect(r.vendor).toBe('有限会社みどり商店');
    expect(r.vendorCandidates).not.toContain('山田太郎 様');
    expect(r.vendorCandidates.some((v) => v.includes('但し'))).toBe(false);
    expect(r.amount).toBe(12345);
  });

  it('大きな文字の行を店名の候補の上位にする', () => {
    const lines = [L('ご来店ありがとうございます', 18), L('お好み焼き さくら', 44), L('本日のおすすめ', 20), L('合計 ¥2,400', 24)];
    expect(vendorFromLines(lines)[0]).toBe('お好み焼きさくら');
  });

  it('認識の確からしさが低い行は下げる', () => {
    const lines = [L('ア゙ヲヰ', 40, 20), L('cafe ことり', 30, 90), L('合計 ¥500', 20)];
    expect(vendorFromLines(lines)[0]).toBe('cafe ことり');
  });

  it('「合計」だけの行なら次の行の金額を使う', () => {
    const lines = [L('コーヒー 480'), L('ケーキ 520'), L('小計 ¥1,000'), L('合計'), L('¥1,080', 36), L('お預り ¥2,000'), L('お釣り ¥920')];
    expect(amountFromLines(lines)).toBe(1080);
  });

  it('言葉がなくても、¥付きの大きな数字を合計にする', () => {
    const lines = [L('ブレンド 480'), L('¥ 1,280-', 40), L('2026年11月3日 12:00'), L('TEL 03-1234-5678')];
    expect(amountFromLines(lines)).toBe(1280);
  });

  it('(税込) や 円 が付いていても読む・日付や電話番号は金額にしない', () => {
    expect(parseAmount('合計 ¥1,280(税込)')).toBe(1280);
    expect(parseAmount('お買上計 3,300円')).toBe(3300);
    expect(parseAmount('2026年11月3日\nTEL 03-1234-5678\n商品 500')).toBeUndefined();
  });

  it('数字の読み間違い（O→0、l→1）を直す', () => {
    expect(fixDigits('合計 ¥1,O8O')).toBe('合計 ¥1,080');
    expect(fixDigits('合計 ¥l,280')).toBe('合計 ¥1,280');
    expect(parseAmount('合計 ¥2,5OO')).toBe(2500);
  });
});

import { KNOWN_STORES } from './stores';

/** OCRで読み取ったレシートの文字列から、日付・合計金額・店名を推定する */

/** 読み取った1行。height は文字の高さ（px）。大きな文字ほど店名や合計金額である可能性が高い */
export interface OcrLine {
  text: string;
  height: number;
  /** 認識の確からしさ 0〜100 */
  confidence?: number;
}

export interface ParsedReceipt {
  date?: string;
  amount?: number;
  vendor?: string;
  /** 店名の候補（よさそうな順）。画面で選び直せるようにする */
  vendorCandidates: string[];
  /** ならした後の読み取り結果（確認用） */
  text: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

function validDate(y: number, m: number, d: number): string | undefined {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function parseDate(text: string, fallbackYear: number): string | undefined {
  const t = text.normalize('NFKC');
  // 2026年11月3日 / 2026/11/03 / 2026-11-03 / 2026.11.03
  let m = t.match(/(20\d{2})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})/);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  // 令和8年11月3日 / R8.11.3
  m = t.match(/(?:令和|R)\s*(\d{1,2})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})/i);
  if (m) return validDate(2018 + +m[1], +m[2], +m[3]);
  // 26/11/03（2桁年）
  m = t.match(/(?<!\d)(\d{2})\/(\d{1,2})\/(\d{1,2})(?!\d)/);
  if (m) return validDate(2000 + +m[1], +m[2], +m[3]);
  // 11月3日
  m = t.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (m) return validDate(fallbackYear, +m[1], +m[2]);
  return undefined;
}

function toNumber(s: string): number {
  return Number(s.replace(/[,，.\s]/g, ''));
}

/** 数字の近くの読み間違い（O→0、l・I・|→1）を直す */
export function fixDigits(line: string): string {
  let prev = '';
  let cur = line;
  // 「5OO」のように続くときのため、変わらなくなるまでくり返す
  while (cur !== prev) {
    prev = cur;
    cur = cur
      .replace(/(?<=[\d,¥\\])[Oo]|[Oo](?=[\d,]\d)/g, '0')
      .replace(/(?<=[\d,¥\\])[lI|]|[lI|](?=[\d,]\d)/g, '1');
  }
  return cur;
}

const TOTAL_WORD = /(合計|総計|総額|お買上|お買い上げ|ご請求|請求額|領収金額|お支払|支払金額|ご利用金額|税込計|金額|計)/;
const NOT_TOTAL = /(小計|お預|預り|預かり|釣|おつり|ポイント|対象|内税|外税|税額|消費税|税率|割引|値引|単価|数量|点数|\d点|電話|tel|fax|登録|no\.|番号|〒|会員|カード番号)/i;
const MONEY = /([¥\\])?\s*(\d{1,3}(?:[,.]\d{3})+|\d+)\s*(円|-|ー|也|※)?/g;

/** 行の高さの中央値（大きな文字かどうかの基準） */
function medianHeight(lines: OcrLine[]): number {
  const hs = lines.filter((l) => l.text.replace(/\s/g, '').length >= 2).map((l) => l.height).sort((x, y) => x - y);
  return hs.length ? hs[Math.floor(hs.length / 2)] || 1 : 1;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * 合計金額を推定する。行ごとに点数を付けて、いちばん高いものを選ぶ。
 * - 「合計」「金額」などの言葉がある行（言葉だけの行なら次の行）
 * - ¥ や 円・「-」（領収書の「¥12,345-」）が付いている
 * - 文字が大きい
 * 小計・お預り・お釣り・税額・日付・電話番号などの数字は使わない。
 */
export function amountFromLines(raw: OcrLine[]): number | undefined {
  const lines = raw.map((l) => ({ ...l, text: fixDigits(normalizeOcrText(l.text)) }));
  const med = medianHeight(lines);
  let best: { score: number; value: number } | undefined;
  let keywordPending = false;
  for (const l of lines) {
    const t = l.text;
    const isTotal = TOTAL_WORD.test(t) && !NOT_TOTAL.test(t);
    const skip = NOT_TOTAL.test(t) || DATE.test(t) || /\d{2,4}-\d{2,4}-\d{3,4}/.test(t) || /T\d{13}/.test(t);
    const nums = skip ? [] : [...t.matchAll(MONEY)].map((m) => ({ value: toNumber(m[2]), marked: !!(m[1] || m[3]) }));
    for (const n of nums) {
      if (!(n.value > 0 && n.value < 10_000_000)) continue;
      let score = 0;
      if (isTotal) score += 50;
      else if (keywordPending) score += 40;
      if (n.marked) score += 15;
      score += clamp(20 * (l.height / med - 1), -10, 30);
      if (n.value < 10 && !isTotal) score -= 10;
      if (!best || score > best.score || (score === best.score && n.value > best.value)) best = { score, value: n.value };
    }
    // 「合計」だけの行なら、金額は次の行にあることが多い
    keywordPending = isTotal && nums.length === 0;
  }
  return best && best.score >= 15 ? best.value : undefined;
}

export function parseAmount(text: string): number | undefined {
  return amountFromLines(text.split(/\r?\n/).map((t) => ({ text: t, height: 1 })));
}

/**
 * OCR の結果をならす。日本語の認識では「ロ ー ソ ン」のように1文字ずつ空白が入るため、
 * 日本語の文字どうしの間の空白を取り、「1, 280」のような金額の区切りの空白も取る。
 */
export function normalizeOcrText(text: string): string {
  const jp = '[\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef]';
  return text
    .normalize('NFKC')
    .replace(new RegExp(`(?<=${jp})[ \\t]+(?=${jp})`, 'g'), '')
    .replace(/(\d)[ \t]*,[ \t]*(\d{3})(?!\d)/g, '$1,$2')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .join('\n');
}

/** 照合用のキー：空白・記号・長音（読み違えやすい「ー」「一」「-」）を除き、小文字にする */
function matchKey(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\-‐‑–—―ー一ｰ~〜・.,'"’`()[\]「」『』【】|/\\:;!?*_=+]/g, '');
}

/** 長さの同じ部分と比べて、違う文字が limit 個以下の所があるか */
function fuzzyIncludes(hay: string, needle: string, limit: number): boolean {
  if (hay.includes(needle)) return true;
  if (limit === 0) return false;
  const a = [...hay];
  const b = [...needle];
  for (let i = 0; i + b.length <= a.length; i++) {
    let diff = 0;
    for (let j = 0; j < b.length && diff <= limit; j++) if (a[i + j] !== b[j]) diff++;
    if (diff <= limit) return true;
  }
  return false;
}

/** 読み取った文字の中から、よく使われるお店の名前を探す */
export function findKnownStore(lines: string[]): string | undefined {
  const keys = lines.map((l) => matchKey(l).replace(/(株式会社|有限会社|合同会社|\(株\)|\(有\))/g, '').replace(/^(株|有)/, '')).filter(Boolean);
  for (const store of KNOWN_STORES) {
    for (const alias of [store.name, ...(store.aliases ?? [])]) {
      const k = matchKey(alias);
      const len = [...k].length;
      // 短い名前は行の先頭と一致したときだけ（「ライオン」の中の「イオン」などを避ける）
      if (len <= 3) {
        if (keys.some((line) => line.startsWith(k))) return store.name;
        continue;
      }
      const limit = len >= 7 ? 2 : len >= 4 && /[^ -~]/.test(k) ? 1 : 0;
      if (keys.some((line) => fuzzyIncludes(line, k, limit))) return store.name;
    }
  }
  return undefined;
}

const NOT_VENDOR =
  /(領収|レシート|receipt|但し|但|上記|として|合計|小計|お預|預り|釣|円|様|ありがと|いらっしゃ|毎度|またのご|登録番号|電話|tel|fax|〒|お買上|お買い上げ|消費税|税込|税抜|対象|点数|現金|クレジット|担当|レジ|責|no\.|http|www|@|ポイント|会員|カード|返品|交換|保管)/i;
const ADDRESS = /(都|道|府|県).{0,6}(市|区|町|村)|\d+[-−]\d+/;
const DATE = /\d{1,4}\s*[年/.]\s*\d{1,2}\s*[月/.]|\d{1,2}:\d{2}/;
const CORP = /(株式会社|有限会社|合同会社|\(株\)|\(有\))/;

/** 店名らしい行か（記号ばかりの読み間違い・住所・日付・定型文を除く） */
function looksLikeName(line: string): boolean {
  const chars = [...line.replace(/\s/g, '')];
  if (chars.length < 2 || chars.length > 25) return false;
  if (NOT_VENDOR.test(line) || ADDRESS.test(line) || DATE.test(line)) return false;
  // 「ブレンド 480」のように末尾が値段の行は品物
  if (/(?:[^0-9A-Za-z]\d{2,}|\d{3,})[\d,]*円?$/.test(line)) return false;
  const good = chars.filter((c) => /[ぁ-んァ-ヶー一-龠々a-zA-Z0-9&・]/.test(c)).length;
  const letters = chars.filter((c) => /[ぁ-んァ-ヶ一-龠々a-zA-Z]/.test(c)).length;
  // 数字だけの行や、読み間違いで記号が多い行は除く
  // 日本語が2文字以上か、3文字以上続く英字がある（「23 mm 加」のような読み間違いを除く）
  const jpChars = chars.filter((c) => /[ぁ-んァ-ヶ一-龠々]/.test(c)).length;
  const wordy = jpChars >= 2 || /[a-zA-Z]{3,}/.test(line);
  return wordy && letters >= 2 && good / chars.length >= 0.8;
}

const tidy = (s: string) => s.replace(/^[^ぁ-んァ-ヶ一-龠々a-zA-Z0-9(]+|[^ぁ-んァ-ヶー一-龠々a-zA-Z0-9)]+$/g, '').slice(0, 30);

/**
 * 店名の候補（よさそうな順、最大3つ）。行ごとに点数を付ける。
 * - よく使われるお店の名前が見つかれば最優先
 * - 文字が大きい（店名や支払い先は大きく印刷されることが多い）
 * -「領収書」や「金額」の行の後にある
 * - 会社名（株式会社など）、「◯◯店」や電話番号の前の行
 * 「◯◯様」の行は宛名（自分の名前）なので使わない。
 */
export function vendorFromLines(raw: OcrLine[]): string[] {
  const lines = raw.map((l) => ({ ...l, text: normalizeOcrText(l.text) })).filter((l) => l.text.length >= 2);
  const med = medianHeight(lines);
  const scores = new Map<string, number>();
  const add = (name: string | undefined, score: number) => {
    const t = name && tidy(name);
    if (!t || [...t].length < 2) return;
    scores.set(t, Math.max(scores.get(t) ?? -Infinity, score));
  };

  const known = findKnownStore(lines.map((l) => l.text));
  if (known) add(known, 1000);

  let anchor = -99; // 「領収書」「金額」「合計」の行の位置
  lines.forEach((l, i) => {
    const t = l.text;
    if (/(領収|金額|合計|但し|但)/.test(t)) anchor = i;
    const corp = CORP.test(t) && !ADDRESS.test(t) && [...t].length <= 30;
    if (!corp && !looksLikeName(t)) return;
    if (/様$/.test(t)) return;
    let score = 0;
    score += clamp(25 * (l.height / med - 1), -15, 40);
    if (corp) score += 30;
    if (i - anchor >= 1 && i - anchor <= 3) score += 15;
    if (i < 8) score += 5;
    const next = lines.slice(i + 1, i + 3).map((x) => x.text);
    if (next.some((n) => /\S{1,12}店$/.test(n) || /(tel|電話)/i.test(n))) score += 15;
    if (/\S{1,12}店$/.test(t)) score -= 5;
    if (l.confidence !== undefined && l.confidence < 50) score -= 15;
    add(corp ? t.replace(/\s+/g, ' ') : t, score);
  });

  return [...scores.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([name]) => name);
}

export function vendorCandidates(text: string): string[] {
  return vendorFromLines(text.split(/\r?\n/).map((t) => ({ text: t, height: 1 })));
}

export function parseVendor(text: string): string | undefined {
  return vendorCandidates(text)[0];
}

/**
 * @param lines 行ごとの文字の大きさが分かるときは渡す（店名・合計金額の推定に使う）
 */
export function parseReceipt(text: string, fallbackYear: number, lines?: OcrLine[]): ParsedReceipt {
  const t = normalizeOcrText(text);
  const ls = lines?.length ? lines : text.split(/\r?\n/).map((x) => ({ text: x, height: 1 }));
  const candidates = vendorFromLines(ls);
  return { date: parseDate(t, fallbackYear), amount: amountFromLines(ls), vendor: candidates[0], vendorCandidates: candidates, text: t };
}

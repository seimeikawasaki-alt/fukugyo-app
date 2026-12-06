import { KNOWN_STORES } from './stores';

/** OCRで読み取ったレシートの文字列から、日付・合計金額・店名を推定する */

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

export function parseAmount(text: string): number | undefined {
  const lines = text.normalize('NFKC').split(/\r?\n/);
  const money = /[¥\\]?\s*(\d{1,3}(?:[,.]\d{3})+|\d+)\s*円?/g;
  // 合計らしい行を優先（小計・お預り・お釣りは除く）
  const totalLine = /(合計|総計|お買上|お買い上げ|ご請求|請求額|税込計|計)/;
  const exclude = /(小計|お預|預り|預かり|釣|おつり|ポイント|対象|内消費税|消費税等|税率)/;
  for (const line of lines) {
    if (!totalLine.test(line) || exclude.test(line)) continue;
    const nums = [...line.matchAll(money)].map((m) => toNumber(m[1])).filter((n) => n > 0 && n < 10_000_000);
    if (nums.length) return Math.max(...nums);
  }
  // 見つからなければ ¥ 付きの最大値
  const yen = [...text.normalize('NFKC').matchAll(/[¥\\]\s*(\d{1,3}(?:,\d{3})+|\d+)/g)].map((m) => toNumber(m[1]));
  return yen.length ? Math.max(...yen) : undefined;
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
  /(領収|レシート|receipt|合計|小計|お預|預り|釣|円|様|ありがと|いらっしゃ|毎度|またのご|登録番号|電話|tel|fax|〒|お買上|お買い上げ|消費税|税込|税抜|対象|点数|現金|クレジット|担当|レジ|責|no\.|http|www|@|ポイント|会員|カード|返品|交換|保管)/i;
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
 * 店名の候補（よさそうな順、最大3つ）。
 * 1. よく使われるお店の名前 / 2. 会社名（株式会社など） / 3.「◯◯店」の前の行や電話番号の前の行 / 4. 上のほうの店名らしい行
 */
export function vendorCandidates(text: string): string[] {
  const lines = normalizeOcrText(text).split('\n').filter((l) => l.length >= 2);
  const out: string[] = [];
  const add = (s?: string) => {
    const t = s && tidy(s);
    if (t && [...t].length >= 2 && !out.includes(t)) out.push(t);
  };

  add(findKnownStore(lines));
  for (const l of lines) {
    if (CORP.test(l) && !ADDRESS.test(l) && [...l].length <= 30) add(l.replace(/\s+/g, ' '));
  }
  lines.forEach((l, i) => {
    const isBranch = /\S{1,12}店$/.test(l) && looksLikeName(l);
    const isTel = /(tel|電話)/i.test(l);
    if (!isBranch && !isTel) return;
    for (let j = i - 1; j >= Math.max(0, i - 2); j--) {
      if (looksLikeName(lines[j]) && !/店$/.test(lines[j])) {
        add(lines[j]);
        break;
      }
    }
    if (isBranch) add(l);
  });
  for (const l of lines.slice(0, 8)) if (looksLikeName(l)) add(l);
  return out.slice(0, 3);
}

export function parseVendor(text: string): string | undefined {
  return vendorCandidates(text)[0];
}

export function parseReceipt(text: string, fallbackYear: number): ParsedReceipt {
  const t = normalizeOcrText(text);
  const candidates = vendorCandidates(t);
  return { date: parseDate(t, fallbackYear), amount: parseAmount(t), vendor: candidates[0], vendorCandidates: candidates, text: t };
}

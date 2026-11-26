/** OCRで読み取ったレシートの文字列から、日付・合計金額・店名を推定する */

export interface ParsedReceipt {
  date?: string;
  amount?: number;
  vendor?: string;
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

export function parseVendor(text: string): string | undefined {
  const lines = text
    .normalize('NFKC')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);
  for (const line of lines.slice(0, 5)) {
    if (/領収|レシート|receipt|\d{2,}[-/]\d|tel|電話|〒/i.test(line)) continue;
    if (/[ぁ-んァ-ヶ一-龠a-zA-Z]/.test(line)) return line.slice(0, 30);
  }
  return undefined;
}

export function parseReceipt(text: string, fallbackYear: number): ParsedReceipt {
  return { date: parseDate(text, fallbackYear), amount: parseAmount(text), vendor: parseVendor(text) };
}

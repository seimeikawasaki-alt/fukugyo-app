/**
 * レシート読み取りの「当たり具合」を端末の中だけで数える。
 * 読み取った値と、利用者が最終的に保存した値を比べる（外部には送らない）。
 */

/** camera：アプリのカメラで読み取り / text：iPhone の文字認識などでコピーした文字から読み取り */
export type OcrSource = 'camera' | 'text';

export interface OcrGuess {
  amount?: number;
  date?: string;
  vendor?: string;
}

/** hit：そのまま使えた / fixed：直した / missed：読み取れなかった */
export type OcrResult = 'hit' | 'fixed' | 'missed';

export interface OcrLog {
  id?: number;
  at: string;
  source: OcrSource;
  amount: OcrResult;
  date: OcrResult;
  vendor: OcrResult;
}

/** 店名の比べ方：空白・大文字小文字・全角半角の違いは同じとみなす */
const norm = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

function judge<T>(guess: T | undefined, saved: T, same: (a: T, b: T) => boolean): OcrResult {
  if (guess === undefined || guess === '') return 'missed';
  return same(guess, saved) ? 'hit' : 'fixed';
}

export function ocrOutcome(guess: OcrGuess, saved: { amount: number; date: string; vendor: string }): Omit<OcrLog, 'id' | 'at' | 'source'> {
  return {
    amount: judge(guess.amount, saved.amount, (a, b) => a === b),
    date: judge(guess.date, saved.date, (a, b) => a === b),
    // 店名を空のまま保存した場合は、読み取れた店名が使われなかった＝直したとみなす
    vendor: judge(guess.vendor, saved.vendor, (a, b) => norm(a) === norm(b) && norm(b) !== ''),
  };
}

export interface OcrRate {
  count: number;
  /** そのまま使えた割合（%、整数） */
  amount: number;
  date: number;
  vendor: number;
}

export function summarizeOcr(logs: OcrLog[]): Partial<Record<OcrSource, OcrRate>> {
  const out: Partial<Record<OcrSource, OcrRate>> = {};
  for (const source of ['camera', 'text'] as const) {
    const ls = logs.filter((l) => l.source === source);
    if (!ls.length) continue;
    const rate = (k: 'amount' | 'date' | 'vendor') => Math.round((ls.filter((l) => l[k] === 'hit').length / ls.length) * 100);
    out[source] = { count: ls.length, amount: rate('amount'), date: rate('date'), vendor: rate('vendor') };
  }
  return out;
}

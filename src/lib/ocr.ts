import { parseReceipt, type OcrLine, type ParsedReceipt } from '../domain/receiptParse';

/** 長辺の上限。レシートの小さな文字が潰れないよう大きめにする（大きすぎると iPhone でメモリが足りなくなる） */
const MAX_EDGE = 2400;

/**
 * 読み取りやすい画像にする：縮小 → 白黒 → 明るさの幅を広げる（薄い印字・暗い写真の補正）
 * 二値化（白か黒かに分ける）は認識側で行うので、ここではしない。
 */
async function prepare(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = img.data;
  const gray = new Uint8ClampedArray(px.length / 4);
  const hist = new Uint32Array(256);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const g = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    gray[j] = g;
    hist[gray[j]]++;
  }
  // 暗いほう・明るいほうの端 1% を除いた範囲を 0〜255 に広げる
  const cut = gray.length * 0.01;
  let lo = 0;
  let hi = 255;
  let acc = hist[lo];
  while (lo < 255 && acc < cut) acc += hist[++lo];
  acc = hist[hi];
  while (hi > 0 && acc < cut) acc += hist[--hi];
  const range = Math.max(1, hi - lo);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const v = ((gray[j] - lo) * 255) / range;
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return new Promise((res) => canvas.toBlob((b) => res(b ?? file), 'image/jpeg', 0.92));
}

/**
 * 端末内で文字認識する（画像は外部に送らない）。
 * worker・core・日本語の認識データはアプリに同梱したもの（tesseract/）を使い、外部CDNには接続しない。
 * 同梱ファイルは初回表示時に sw.js が端末へ保存するので、機内モードでも動く。
 */
export async function readReceipt(file: Blob, onProgress: (p: number) => void): Promise<ParsedReceipt> {
  const { createWorker } = await import('tesseract.js');
  const base = new URL('tesseract/', document.baseURI).href;
  const worker = await createWorker('jpn', 1, {
    workerPath: `${base}worker.min.js`,
    corePath: base,
    langPath: base,
    workerBlobURL: false,
    // 認識データは sw.js のキャッシュから読むので、IndexedDB への二重保存はしない
    cacheMethod: 'none',
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress(m.progress);
    },
  });
  try {
    const img = await prepare(file);
    // blocks：行ごとの位置と大きさも受け取る（大きな文字を店名・合計金額の手がかりにする）
    const { data } = await worker.recognize(img, {}, { text: true, blocks: true });
    const lines: OcrLine[] = (data.blocks ?? []).flatMap((b) =>
      b.paragraphs.flatMap((p) =>
        p.lines.map((l) => ({
          text: l.text.trim(),
          height: l.rowAttributes?.rowHeight || l.bbox.y1 - l.bbox.y0,
          confidence: l.confidence,
        })),
      ),
    );
    return parseReceipt(data.text, new Date().getFullYear(), lines);
  } finally {
    await worker.terminate();
  }
}

import { parseReceipt, type ParsedReceipt } from '../domain/receiptParse';

/** 画像を縮小して OCR を速くする（長辺 1600px） */
async function downscale(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  if (scale === 1) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob((b) => res(b ?? file), 'image/jpeg', 0.85));
}

/**
 * 端末内で文字認識する（画像は外部に送らない）。
 * 初回だけ日本語の認識データ（約数MB）を読み込むため通信が必要。
 */
export async function readReceipt(file: Blob, onProgress: (p: number) => void): Promise<ParsedReceipt> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('jpn', 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress(m.progress);
    },
  });
  try {
    const img = await downscale(file);
    const { data } = await worker.recognize(img);
    return parseReceipt(data.text, new Date().getFullYear());
  } finally {
    await worker.terminate();
  }
}

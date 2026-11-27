import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import type { Plugin } from 'vite';

/**
 * オフライン対応のためのビルド設定。
 * 1. レシート読み取り（tesseract.js）の worker・core・日本語認識データを tesseract/ に同梱する
 *    （外部CDNから読み込まない）
 * 2. dist のすべてのファイル一覧を sw.js に書き込み、初回表示時に端末へ保存させる
 */

const require = createRequire(import.meta.url);
const pkgDir = (name: string) => dirname(require.resolve(`${name}/package.json`));

/** 同梱するファイル：公開時のパス → 元ファイル */
function ocrAssets(): Record<string, string> {
  const tess = pkgDir('tesseract.js');
  const core = pkgDir('tesseract.js-core');
  const jpn = pkgDir('@tesseract.js-data/jpn');
  // OEM 1（LSTM のみ）で使う core。端末の対応状況（SIMD など）で1つが選ばれる
  const cores = ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'];
  return {
    'tesseract/worker.min.js': join(tess, 'dist/worker.min.js'),
    ...Object.fromEntries(cores.map((f) => [`tesseract/${f}`, join(core, f)])),
    'tesseract/jpn.traineddata.gz': join(jpn, '4.0.0_best_int/jpn.traineddata.gz'),
  };
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function offline(): Plugin {
  let outDir = 'dist';
  return {
    name: 'fukugyo-offline',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    // 開発サーバーでも同じパスで配信する
    configureServer(server) {
      const assets = ocrAssets();
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0].replace(/^\//, '');
        const file = assets[path];
        if (!file) return next();
        res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const [fileName, file] of Object.entries(ocrAssets())) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
      }
    },
    // 書き出し後、sw.js に保存対象の一覧と版（中身から計算）を埋め込む
    writeBundle() {
      const swPath = join(outDir, 'sw.js');
      const files = walk(outDir)
        .map((p) => relative(outDir, p).split('\\').join('/'))
        .filter((f) => f !== 'sw.js' && !f.endsWith('.map'))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const list = ['./', ...files.map((f) => `./${f}`)];
      const sw = readFileSync(swPath, 'utf8')
        .replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('self.__PRECACHE__', JSON.stringify(list));
      writeFileSync(swPath, sw);
    },
  };
}

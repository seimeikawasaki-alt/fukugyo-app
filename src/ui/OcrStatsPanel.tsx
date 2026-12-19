import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { summarizeOcr, type OcrSource } from '../domain/ocrStats';
import { Help } from './common';

const NAMES: Record<OcrSource, string> = { camera: 'カメラ', text: '貼り付け' };

/** レシート読み取りの当たり具合（端末の中で数えたもの） */
export function OcrStatsPanel() {
  const logs = useLiveQuery(() => db.ocrLog.toArray(), [], []);
  const sum = summarizeOcr(logs);
  const sources = (Object.keys(NAMES) as OcrSource[]).filter((s) => sum[s]);

  return (
    <>
      <h3>レシート読み取りの当たり具合</h3>
      <div className="card">
        {sources.length === 0 ? (
          <div className="small">まだ記録がありません。レシートを読み取って保存すると、直さずに使えた割合がここに出ます。</div>
        ) : (
          <table className="ocr-rate">
            <thead>
              <tr><th>読み取り方</th><th>金額</th><th>日付</th><th>店名</th></tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s}>
                  <th>{NAMES[s]}<span>{sum[s]!.count}回</span></th>
                  <td>{sum[s]!.amount}%</td>
                  <td>{sum[s]!.date}%</td>
                  <td>{sum[s]!.vendor}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Help label="？ この数字について">
          読み取った金額・日付・店名を、直さずにそのまま保存できた割合です。「カメラ」はこのアプリで撮って読んだもの、「貼り付け」はiPhoneのテキスト認識などでコピーした文字から読んだものです。新しく入れた記録だけを数え、この端末の中だけに残します（外部には送りません）。
          {logs.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <button type="button" className="copy" onClick={() => db.ocrLog.clear()}>数えた記録を消す</button>
            </div>
          )}
        </Help>
      </div>
    </>
  );
}

import { useEffect, useState } from 'react';
import { saveSettings, requestPersist, type AppSettings } from '../db/db';
import { judgeReturnKind, type FilingMethod } from '../domain/blueReturn';
import { adjustmentPeriodFor } from '../domain/invoiceAdjust';
import { Field, Seg, Help, today, type ToastState } from './common';
import { OcrStatsPanel } from './OcrStatsPanel';

export function FilingMethodHelp() {
  return (
    <Help>
      青色申告の控除は、e-Taxで提出すると最大65万円、紙で提出すると最大55万円です。e-Taxには、マイナンバーカード（iPhoneで読み取り）か、税務署で発行するID・パスワードが必要です。カードは申請から受け取りまで1か月ほどかかることがあります。
    </Help>
  );
}

export function SettingsPanel({ settings, onToast }: { settings: AppSettings; onToast: (t: ToastState) => void }) {
  const [s, setS] = useState(settings);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => setS(settings), [settings]);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const year = new Date().getFullYear();
  const kind = judgeReturnKind(year, s.openDate, s.applyDate);
  const set = (patch: Partial<AppSettings>) => setS({ ...s, ...patch });

  async function save() {
    await saveSettings(s);
    onToast({ text: '設定を保存しました' });
  }

  return (
    <div>
      <h2>設定</h2>
      <div className="card">
        <Field label="開業届に書いた開業日">
          <input type="date" value={s.openDate ?? ''} max={today()} onChange={(e) => set({ openDate: e.target.value || undefined })} />
        </Field>
        <Field label="青色申告承認申請書を出した日" hint="控えの受付印か、e-Taxの受信通知で確認できます">
          <input type="date" value={s.applyDate ?? ''} max={today()} onChange={(e) => set({ applyDate: e.target.value || undefined })} />
        </Field>
        <div className={`card ${kind.kind === 'unknown' ? 'warn' : 'good'} small`}>{year}年分：{kind.kind === 'blue' ? '青色申告' : kind.kind === 'white' ? '白色申告' : '未確定'}（{kind.reason}）</div>

        <Field label="申告書の出し方">
          <Seg<FilingMethod>
            value={s.filingMethod}
            onChange={(v) => set({ filingMethod: v })}
            options={[{ value: 'etax', label: 'e-Tax' }, { value: 'paper', label: '紙' }, { value: 'undecided', label: '未定' }]}
          />
        </Field>
        <FilingMethodHelp />

        <Field label="スマホ代を経費にする">
          <Seg value={s.phoneEnabled ? 'y' : 'n'} onChange={(v) => set({ phoneEnabled: v === 'y' })} options={[{ value: 'y', label: 'する' }, { value: 'n', label: 'しない' }]} />
        </Field>
        {s.phoneEnabled && (
          <Field label={`スマホを副業で使う割合：${s.phoneRatio}%`} hint="使った時間などから、ご自身で決めてください">
            <input type="range" min={10} max={90} step={10} value={s.phoneRatio} onChange={(e) => set({ phoneRatio: Number(e.target.value) })} style={{ width: '100%', minHeight: 44 }} aria-label="スマホを副業で使う割合" />
          </Field>
        )}

        <Field label="取引先から請求額の一部を差し引かれている（インボイス調整）">
          <Seg value={s.useInvoiceAdjust ? 'y' : 'n'} onChange={(v) => set({ useInvoiceAdjust: v === 'y' })} options={[{ value: 'y', label: 'はい' }, { value: 'n', label: 'いいえ' }]} />
        </Field>
        {s.useInvoiceAdjust && (
          <Field label="差し引かれる割合（%）" hint={`空欄なら時期ごとの目安を使います（今日は ${adjustmentPeriodFor(today())?.ratePercent ?? 0}%）`}>
            <input
              inputMode="decimal"
              value={s.adjustRateOverride ?? ''}
              placeholder="目安を使う"
              onChange={(e) => {
                const v = e.target.value.normalize('NFKC').replace(/[^\d.]/g, '');
                set({ adjustRateOverride: v === '' ? undefined : Number(v) });
              }}
            />
          </Field>
        )}
        <button className="btn primary" onClick={save}>設定を保存</button>
      </div>

      <OcrStatsPanel />

      <h3>このアプリについて</h3>
      <div className="card small stack">
        <div>データはこのiPhoneの中だけに保存され、外部には送信されません。</div>
        <div>
          データの保護：{persisted ? '有効（自動で消されにくい状態です）' : '未設定'}{' '}
          {!persisted && (
            <button className="copy" onClick={async () => setPersisted(await requestPersist())}>有効にする</button>
          )}
        </div>
        <div>計算結果の最終的な確認は、ご自身で行ってください。個別の税務相談には対応していません。</div>
        <button
          className="btn small-btn"
          onClick={async () => {
            await saveSettings({ onboarded: false });
          }}
        >
          最初の設定をやり直す
        </button>
      </div>
    </div>
  );
}

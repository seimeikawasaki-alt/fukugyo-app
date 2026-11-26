import { useState } from 'react';
import { saveSettings, requestPersist, type AppSettings } from '../db/db';
import { judgeReturnKind, type FilingMethod } from '../domain/blueReturn';
import { Field, Seg, today } from './common';
import { FilingMethodHelp } from './SettingsPanel';

/** 初回の設定。1画面1問で、どれも「あとで」にできる */
export function Wizard({ settings }: { settings: AppSettings }) {
  const [step, setStep] = useState(settings.disclaimerAccepted ? 1 : 0);
  const [s, setS] = useState(settings);
  const set = (patch: Partial<AppSettings>) => setS({ ...s, ...patch });
  const total = 6;
  const year = new Date().getFullYear();
  const kind = judgeReturnKind(year, s.openDate, s.applyDate);

  const next = async () => {
    if (step === total - 1) {
      await requestPersist();
      await saveSettings({ ...s, onboarded: true, disclaimerAccepted: true });
      return;
    }
    setStep(step + 1);
  };

  const Nav = ({ canNext = true, nextLabel = '次へ', skip = true }: { canNext?: boolean; nextLabel?: string; skip?: boolean }) => (
    <div className="stack" style={{ marginTop: 24 }}>
      <button className="btn primary" disabled={!canNext} onClick={next}>{nextLabel}</button>
      {skip && <button className="btn" onClick={() => setStep(step + 1)}>あとで設定する</button>}
      {step > 1 && <button className="help" onClick={() => setStep(step - 1)}>‹ 戻る</button>}
    </div>
  );

  return (
    <div className="app">
      <div className="steps" aria-label={`${step + 1} / ${total}`}>
        {Array.from({ length: total }, (_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}
      </div>

      {step === 0 && (
        <div>
          <h1>副業の帳簿アプリへようこそ</h1>
          <div className="card stack">
            <div>📒 支払いや入金を記録すると、確定申告に必要な帳簿と決算書の数字を自動で作ります。</div>
            <div>🔒 データはこのiPhoneの中だけに保存されます。外部には送信しません。</div>
            <div>✅ 計算結果の最終的な確認はご自身で行ってください。このアプリは個別の税務相談には対応していません。</div>
          </div>
          <div className="stack" style={{ marginTop: 24 }}>
            <button className="btn primary" onClick={() => { set({ disclaimerAccepted: true }); setStep(1); }}>わかりました。はじめる</button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div>
          <h1>開業日はいつですか？</h1>
          <p className="sub">開業届に書いた日付です。</p>
          <Field label="開業日">
            <input type="date" value={s.openDate ?? ''} max={today()} onChange={(e) => set({ openDate: e.target.value || undefined })} />
          </Field>
          <Nav canNext={!!s.openDate} />
        </div>
      )}

      {step === 2 && (
        <div>
          <h1>青色申告の申請書はいつ出しましたか？</h1>
          <p className="sub">「青色申告承認申請書」の控えの受付印か、e-Taxの受信通知で確認できます。</p>
          <Field label="提出した日">
            <input type="date" value={s.applyDate ?? ''} max={today()} onChange={(e) => set({ applyDate: e.target.value || undefined })} />
          </Field>
          {s.applyDate && (
            <div className={`card ${kind.kind === 'blue' ? 'good' : 'warn'}`}>
              <b>{year}年分は{kind.kind === 'blue' ? '青色申告' : '白色申告'}です</b>
              <div className="sub">{kind.reason}</div>
            </div>
          )}
          <Nav canNext={!!s.applyDate} />
        </div>
      )}

      {step === 3 && (
        <div>
          <h1>申告書はどう出しますか？</h1>
          <p className="sub">あとから変えられます。</p>
          <Seg<FilingMethod> value={s.filingMethod} onChange={(v) => set({ filingMethod: v })} options={[{ value: 'etax', label: 'e-Tax' }, { value: 'paper', label: '紙' }, { value: 'undecided', label: 'まだ決めていない' }]} />
          <FilingMethodHelp />
          <Nav skip={false} />
        </div>
      )}

      {step === 4 && (
        <div>
          <h1>スマホ代を経費にしますか？</h1>
          <p className="sub">副業でも使っているスマホなら、使った割合の分だけ経費にできます。</p>
          <Seg value={s.phoneEnabled ? 'y' : 'n'} onChange={(v) => set({ phoneEnabled: v === 'y' })} options={[{ value: 'y', label: 'する' }, { value: 'n', label: 'しない' }]} />
          {s.phoneEnabled && (
            <Field label={`副業で使う割合：${s.phoneRatio}%`} hint="使った時間などから、ご自身で決めてください">
              <input type="range" min={10} max={90} step={10} value={s.phoneRatio} onChange={(e) => set({ phoneRatio: Number(e.target.value) })} style={{ width: '100%', minHeight: 44, marginTop: 16 }} aria-label="副業で使う割合" />
            </Field>
          )}
          <Nav skip={false} />
        </div>
      )}

      {step === 5 && (
        <div>
          <h1>報酬から差し引かれている金額はありますか？</h1>
          <p className="sub">インボイス未登録のため、取引先との取り決めで請求額の一部（2026年10月からは2.73%が目安）を差し引かれている場合は「ある」を選んでください。</p>
          <Seg value={s.useInvoiceAdjust ? 'y' : 'n'} onChange={(v) => set({ useInvoiceAdjust: v === 'y' })} options={[{ value: 'y', label: 'ある' }, { value: 'n', label: 'ない' }]} />
          <div className="card small" style={{ marginTop: 24 }}>
            <b>ホーム画面に追加してください</b>
            <div>Safariの共有ボタン（□に↑）→「ホーム画面に追加」。アプリのように使えて、データも消えにくくなります。</div>
          </div>
          <Nav skip={false} nextLabel="はじめる" />
        </div>
      )}
    </div>
  );
}

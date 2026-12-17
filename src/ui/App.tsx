import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { applyRecurring, getSettings } from '../db/db';
import { Home } from './Home';
import { InputScreen } from './InputScreen';
import { ListScreen } from './ListScreen';
import { ReportScreen } from './ReportScreen';
import { Wizard } from './Wizard';
import { Toast, today, type ToastState } from './common';

export type Tab = 'home' | 'input' | 'list' | 'report';

/** 一覧を開くときの絞り込み */
export interface ListOpts {
  filter?: 'unconfirmed';
  month?: string;
  /** 経費の項目で絞り込む（year の1年分） */
  account?: string;
  year?: number;
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'ホーム', icon: '🏠' },
  { id: 'input', label: '記録する', icon: '✏️' },
  { id: 'list', label: '明細', icon: '📋' },
  { id: 'report', label: '確定申告', icon: '📄' },
];

export default function App() {
  const settings = useLiveQuery(getSettings);
  const [tab, setTab] = useState<Tab>('home');
  const [listOpts, setListOpts] = useState<ListOpts & { key: number }>({ key: 0 });
  const [toast, setToast] = useState<ToastState | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  // 毎月の固定費：アプリを開いたとき・iPhoneで画面に戻ってきたときに、支払日が来た分を入れる
  useEffect(() => {
    const run = () =>
      applyRecurring(today())
        .then((n) => n > 0 && setToast({ text: `毎月の固定費を${n}件入れました` }))
        .catch((e) => console.error('固定費の自動入力に失敗', e));
    run();
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  if (!settings) return null;
  if (!settings.onboarded) return <Wizard settings={settings} />;

  const go = (t: Tab, opts?: ListOpts) => {
    if (t === 'list') setListOpts({ ...opts, key: Date.now() });
    setTab(t);
    window.scrollTo(0, 0);
  };

  return (
    <>
      <main className="app">
        {tab === 'home' && <Home settings={settings} go={go} />}
        {tab === 'input' && <InputScreen settings={settings} onToast={setToast} />}
        {tab === 'list' && <ListScreen key={listOpts.key} settings={settings} onToast={setToast} initialFilter={listOpts.filter} initialMonth={listOpts.month} initialAccount={listOpts.account} accountYear={listOpts.year} />}
        {tab === 'report' && <ReportScreen settings={settings} onToast={setToast} />}
      </main>
      <nav className="tabbar" aria-label="メニュー">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)}>
            <span className="ti" aria-hidden>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
      <Toast toast={toast} onDone={clearToast} />
    </>
  );
}

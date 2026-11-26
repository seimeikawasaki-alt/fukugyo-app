# CLAUDE.md — 副業確定申告サポートツール

設計は docs/design.md、要件は要件定義書（https://claude.ai/artifact/4moTqz7Lq5pAeHPzo5Zs8t）を参照。

## 必ず守ること
- 取引データ・個人情報を外部に送信しない（外部API・解析ツール・AIに送らない）。保存は端末内の IndexedDB のみ
- 税の数値（減額率・控除額・期限）は `src/domain/taxConfig.ts` の年度別設定に書く。コードに直接書かない
- 計算ロジックは `src/domain/` の純粋関数にし、必ず vitest のテストを付ける。`npm test` が通らない変更はしない
- 画面の文言に会計の専門用語（借方・貸方・仕訳・事業主借など）を出さない。日常の言葉で書く
- 個別の税務判断を断定しない。勘定科目は「候補」として示し、確定は利用者が行う
- タップ領域は 44px 以上、本文 17px 以上。iPhone 片手操作を前提に主要ボタンは画面下側

## コマンド
- `npm run dev` 開発サーバー
- `npm test` テスト
- `npm run build` 本番ビルド（dist/ を静的ホスティングに置く）

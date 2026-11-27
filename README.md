# 副業帳簿（副業確定申告サポートツール）

iPhone の Safari で使う、副業の記帳から確定申告の準備までを行う Web アプリ（PWA）です。
データはすべて端末の中に保存され、外部には送信しません。

- 要件定義書：https://claude.ai/artifact/4moTqz7Lq5pAeHPzo5Zs8t
- 設計書：[docs/design.md](docs/design.md)
- 開発ルール（Claude Code 用）：[CLAUDE.md](CLAUDE.md)

## できること（第1段階）
- 初期設定ウィザード（開業日・申請日から青色／白色を自動判定、提出方法、スマホ代の按分、インボイス調整）
- 支払い・請求・入金の入力（会計用語なし）、レシート撮影で金額・日付を読み取り（端末内OCR）
- 勘定科目の候補表示と学習、確認待ち → 確定、月次締め（締め後の修正は履歴に残る）
- 損益計算書・貸借対照表・仕訳帳・総勘定元帳の自動作成、PDF（印刷）・CSV書き出し
- 作成コーナーへの転記ガイド（コピーボタン付き）、提出前チェックリスト
- 暗号化バックアップ（iCloud Drive に保存）と復元

## Mac で動かす
```bash
npm install
npm run dev      # http://localhost:5173 で確認
npm test         # 計算ロジックのテスト（正解データとの突合を含む）
npm run build    # dist/ に公開用ファイルを作成
```

同じWi-FiのiPhoneから試すときは `npm run dev -- --host` を実行し、表示された `http://192.168.x.x:5173` を開きます
（ホーム画面への追加・オフライン動作・カメラは https で公開したときに使えます）。

## 無料で公開する（GitHub Pages）
`.github/workflows/deploy.yml` を用意済みです。
1. GitHub に新しいリポジトリを作り、このフォルダを main ブランチに push する
2. リポジトリの Settings → Pages → Source で「GitHub Actions」を選ぶ
3. 以後は push するたびに テスト → ビルド → 公開 が自動で行われる
4. 表示された URL を友達に送り、Safari で開いて「ホーム画面に追加」してもらう

Claude Code での続きの進め方は [HANDOFF.md](HANDOFF.md) を参照。

## まだ確認できていないこと
- レシート読み取り：認識データ（約14MB）はアプリに同梱し、初回表示時に端末へ保存します（外部への通信なし）。実機（iPhone）での精度と速度は未検証です
- iPhone 実機での動作（ホーム画面追加・カメラ・共有シートからの保存）
- 2027年分以降の税制設定（`src/domain/taxConfig.ts` を毎年更新）

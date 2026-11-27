# Claude Code への引き継ぎ

## 現状（2026-11-27）
- 第1段階（MVP）の実装は完了。`npm test` 26件すべて成功、`npm run build` 成功（このMacで確認済み）
- 設計：docs/design.md ／ ルール：CLAUDE.md ／ 要件定義書：https://claude.ai/artifact/4moTqz7Lq5pAeHPzo5Zs8t
- GitHub Pages 自動公開の設定：.github/workflows/deploy.yml（main に push すると テスト→ビルド→公開）

## 2026-11-27 Claude Code での作業結果
- 公開URL：https://seimeikawasaki-alt.github.io/fukugyo-app/ （リポジトリ：https://github.com/seimeikawasaki-alt/fukugyo-app 、main に push で自動公開）
- 課題1〜4は実装済み（`npm test` 37件成功）。いずれも iPhone 実機での確認は未実施
  - OCR データは `vite-plugin-offline.ts` がビルド時に `dist/tesseract/` へ同梱し、`sw.js` が初回表示時に一式を端末へ保存する
  - まとめて入力：入力タブ →「まとめて入力」（`src/ui/BulkInput.tsx`、計算は `src/domain/bulk.ts`）
  - 前年比較：ホーム下部（計算は `src/domain/compare.ts`）

## 始め方
```bash
cd ~/Desktop/ポートフォリオ作成/07_税務管理/fukugyo-app
npm install
claude
```
起動したら、下の「最初に渡す指示」を貼り付ける。

## 最初に渡す指示（コピーして貼り付け）
```
HANDOFF.md と CLAUDE.md と docs/design.md を読んで、次の順に進めてください。
1つ終わるごとに npm test と npm run build が通ることを確認し、私に結果を報告してから次へ進んでください。

1. GitHub に公開リポジトリ fukugyo-app を作り（gh コマンド）、main に push して GitHub Pages を有効化する。公開URLを教えて
2. レシート読み取りの認識データ（tesseract.js の worker・core・jpn.traineddata）を外部CDNから読まず dist に同梱する。初回からオフラインで動き、外部への通信がなくなるようにする
3. 2026年1月からの取引をまとめて入れられる「まとめて入力」画面を作る（月ごとに日付・金額・内容を連続入力）
4. 前年との比較（F13）をホームに追加する
```

## 残っている課題（優先順）
| No | 内容 | 完了の条件 |
| --- | --- | --- |
| 1 | GitHub Pages で公開 | iPhone の Safari で開けて「ホーム画面に追加」できる |
| 2 | OCR データの同梱 | 機内モードでもレシート読み取りが動く |
| 3 | まとめて入力（過去分） | 1か月分を3分以内で入力できる |
| 4 | 前年比較 | ホームに前年同月比が出る |
| 5 | iPhone 実機テスト | 下のチェックリストがすべてOK |
| 6 | 転記ガイドの並び替え | 2026年分の作成コーナー公開後（2027年1月頃）、画面の順番に合わせる |
| 7 | 期限の通知（F11） | サーバーなしで実現するため、カレンダー登録用ファイル（.ics）の書き出しで代替する案を検討 |

## iPhone 実機テストのチェックリスト
- [ ] Safari で開き「ホーム画面に追加」→ アイコンから起動できる
- [ ] 初期設定ウィザードを最後まで進められる
- [ ] レシートを撮影して金額・日付が入る（紙のレシート5枚で精度を確認）
- [ ] 機内モードでも入力・一覧・申告画面が動く
- [ ] バックアップを「ファイルに保存」→ iCloud Drive に保存できる
- [ ] そのファイルから復元できる
- [ ] 帳簿の「PDFにする」で PDF を保存できる
- [ ] 文字サイズを大きくした設定でも画面が崩れない

## 注意
- このフォルダには独自の .git があり、親フォルダ（ポートフォリオ作成）のリポジトリの中に入れ子になっている。
  単独のリポジトリとして GitHub に公開する場合は、親リポジトリの .gitignore に `07_税務管理/fukugyo-app/` を追加するとよい
- 税の数値は src/domain/taxConfig.ts だけで管理する。2027年分は2026年12月〜2027年1月に国税庁の資料で更新する

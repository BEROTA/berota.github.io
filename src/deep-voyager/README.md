# ディープ・ボイジャー（BEROTA サイト版）

星を周回する探査機をクリック・タップ・スペースキーで射出する 2D 宇宙ゲーム。
元は kei-games 用（Keikei-Games/kei-games の external-games/deep-voyager、0496307b）。

## kei-games 版との違い

- 大会、観戦、Discord ランキング、ランチャー連携、名前の横のバッジを削除
- 記録（上位 10 件）、探索図鑑、音量はブラウザの localStorage に保存
- 盤面のシードはブラウザの乱数で決定
- 左上は「← BEROTA」でサイトのトップへ

## ビルド

Node.js 22.12 以降。このフォルダで実行。

```sh
npm ci
npm test
npm run build
```

`npm run build` の出力先は `../../games/deep-voyager/`（公開されるファイル）。
`src/verify.ts` は記録の再計算で、テストだけが使用。

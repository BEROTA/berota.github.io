// BEROTA サイト（berota.jp）の games/deep-voyager へ静的ファイルを出力。
// 開発・プレビューは、このPC内からだけ接続できる待ち受けにする。
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5193, strictPort: true, host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  build: { outDir: '../../games/deep-voyager', emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});

import { defineConfig } from 'vite';

// 開発サーバーは自分の PC からだけ見えるようにする（外には公開しない）
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5184 },
  preview: { host: '127.0.0.1' },
  build: { chunkSizeWarningLimit: 5000 },
});

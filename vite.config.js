import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// 読み込み画面の題字を、ページにじかに埋め込む（開いてすぐ出すため）
const inlineLogo = {
  name: 'inline-logo',
  transformIndexHtml(html) {
    const svg = readFileSync(new URL('./src/pusher/art/logo.svg', import.meta.url), 'utf8').trim();
    const uri = 'data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
    return html.replace('<style>', () => `<style>\n      :root { --logo: url("${uri}"); }`);
  },
};

// 開発サーバーは自分の PC からだけ見えるようにする（外には公開しない）
export default defineConfig({
  base: './',
  plugins: [inlineLogo],
  server: { host: '127.0.0.1', port: 5184 },
  preview: { host: '127.0.0.1' },
  build: { chunkSizeWarningLimit: 5000 },
});

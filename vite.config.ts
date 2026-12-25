import { defineConfig } from 'vite';
import { offline } from './tools/offline.ts';

export default defineConfig({
  // GitHub Pages serves the game from /<repo>/. Without this every asset fails on the live link.
  base: '/prismwatch-15/',
  plugins: [offline()],
  server: { port: 5178, watch: { ignored: ['**/.worktrees/**', '**/.claude/**'] } },
  preview: { port: 4178, strictPort: true },
  // Phaser is one large file on its own, loaded after the page shows.
  build: { chunkSizeWarningLimit: 1900 },
});

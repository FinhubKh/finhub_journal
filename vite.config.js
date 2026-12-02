import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { aiDevApiPlugin } from './vite-ai-api.mjs'
import { authDevApiPlugin } from './vite-auth-api.mjs'
import { bridgeDevApiPlugin } from './vite-bridge-api.mjs'
import { marketDevApiPlugin } from './vite-market-api.mjs'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), aiDevApiPlugin(), authDevApiPlugin(), bridgeDevApiPlugin(), marketDevApiPlugin()],
  test: {
    // Worktrees of parallel sessions live in .claude/worktrees: don't run their copies of the tests.
    exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/klinecharts')) return 'kline';
          if (id.includes('node_modules/chart.js')) return 'chart';
          if (id.includes('node_modules/react-router')) return 'router';
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) return 'react';
          if (id.includes('node_modules/react-toastify')) return 'toast';
        },
      },
    },
  },
})

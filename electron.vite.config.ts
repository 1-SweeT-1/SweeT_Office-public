import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    define: {
      'process.env.SWEET_TEST_HOOKS': JSON.stringify(process.env.SWEET_TEST_HOOKS === '1' ? '1' : '0'),
    },
    build: {
      entry: 'src/main/index.ts',
      outDir: 'out/main',
      sourcemap: true,
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      entry: 'src/preload/index.ts',
      outDir: 'out/preload',
      sourcemap: true,
    },
  },
  renderer: {
    plugins: [
      react(),
      {
        name: 'dev-csp',
        transformIndexHtml(html, ctx) {
          if (ctx.server) {
            return html.replace(
              "connect-src 'none'",
              "connect-src 'self' ws://localhost:* http://localhost:*"
            );
          }
          return html;
        },
      },
    ],
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
        '@shared': resolve(__dirname, 'src/shared'),
      },
    },
    build: {
      entry: 'src/renderer/index.html',
      outDir: 'out/renderer',
      sourcemap: false,
    },
  },
});
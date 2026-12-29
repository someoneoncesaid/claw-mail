import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Electron loads the built page from file://, where Chromium refuses to run
// type="module" scripts, so the bundle is emitted as one classic IIFE script.
const classicScript = {
  name: 'claw-classic-script',
  enforce: 'post',
  transformIndexHtml: html => html.replace(/<script type="module" crossorigin /g, '<script defer '),
}

export default defineConfig({
  root: 'renderer',
  base: './',
  plugins: [react(), classicScript],
  resolve: {
    dedupe: ['react', 'react-dom', '@ui-sdk/react', '@ui-sdk/core'],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome130',
    modulePreload: false,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'assets/app.js',
        assetFileNames: 'assets/app[extname]',
      },
    },
  },
})

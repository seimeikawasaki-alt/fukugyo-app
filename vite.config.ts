import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { offline } from './vite-plugin-offline.ts';

// base './' にしておくと GitHub Pages などのサブフォルダでも動く
export default defineConfig({
  base: './',
  plugins: [react(), offline()],
  test: { environment: 'node', testTimeout: 20000 },
});

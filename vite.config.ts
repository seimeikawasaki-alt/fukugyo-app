import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// base './' にしておくと GitHub Pages などのサブフォルダでも動く
export default defineConfig({
  base: './',
  plugins: [react()],
  test: { environment: 'node', testTimeout: 20000 },
});

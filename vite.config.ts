import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 공부하면 용돈줌 v1.8 — Vite + React + TS + Tailwind
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/study-allowance-pwa/',
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
  preview: {
    port: 4173,
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
  },
});

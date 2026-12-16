import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // "@/x" → "src/x" (also set in tsconfig.app.json paths).
  resolve: { alias: { '@': '/src' } },
  server: { port: 5180, proxy: { '/api': 'http://localhost:8180', '/uploads': 'http://localhost:8180' } },
});

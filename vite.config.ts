import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';
export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), 'VITE_'));
  const worker = mode === 'worker' || mode === 'backend' || mode === 'staging';
  return { plugins: [react(), ...(worker ? cloudflare() : [])], server: { proxy: worker ? undefined : { '/api': 'http://127.0.0.1:8787' } }, build: { rollupOptions: { output: { manualChunks: { firebase: ['firebase/app', 'firebase/auth'] } } } } };
});

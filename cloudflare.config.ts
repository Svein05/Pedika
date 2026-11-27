import { bindings, defineConfig } from 'cf/config';
export default defineConfig(({ mode }) => ({ worker: {
  name: 'pedika', entrypoint: './worker/index.ts', compatibilityDate: '2026-11-26',
  workersDev: true,
  assets: { notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*'] },
  env: { DB: bindings.d1({ name: 'pedika-db', id: mode === 'backend' ? '00000000-0000-4000-8000-000000000001' : process.env.CLOUDFLARE_D1_ID || undefined }), ASSETS: bindings.assets(), FIREBASE_PROJECT_ID: bindings.text(process.env.VITE_FIREBASE_PROJECT_ID || '') },
  observability: { enabled: true, logs: { enabled: true, headSamplingRate: 0.1 }, traces: { enabled: true, headSamplingRate: 0.01 } },
} }));

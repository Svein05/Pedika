import { bindings, defineConfig } from 'cf/config';
// Stable names and explicit IDs prevent preview deployments from sharing production data.
const databases = {
  staging: { name: 'pedika-development-db', id: '8f41d8b8-1131-43c8-930a-db4c457cb458' },
  production: { name: 'pedika-production-db', id: '418df065-a77e-4c90-b88c-fbfb58771a3b' },
};
export default defineConfig(({ mode }) => {
  const development = mode === 'staging' || mode === 'backend';
  const database = mode === 'backend'
    ? { name: 'pedika-local-db', id: '00000000-0000-4000-8000-000000000001' }
    : databases[development ? 'staging' : 'production'];
  return { worker: {
  name: development ? 'pedika-development' : 'pedika-production', entrypoint: './worker/index.ts', compatibilityDate: '2026-11-26',
  workersDev: true,
  assets: { notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*'] },
  env: { DB: bindings.d1(database), ASSETS: bindings.assets(), FIREBASE_PROJECT_ID: bindings.text(process.env.VITE_FIREBASE_PROJECT_ID || '') },
  observability: { enabled: true, logs: { enabled: true, headSamplingRate: 0.1 }, traces: { enabled: true, headSamplingRate: 0.01 } },
} };
});

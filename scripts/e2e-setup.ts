import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import reserveBrowser from './browser-budget.ts';

/** The Playwright webServer option would start a build before globalSetup acquires the lock. */
export default async function startQA() {
  const release = await reserveBrowser();
  try {
    execFileSync(process.execPath, [resolve('node_modules/typescript/bin/tsc'), '--noEmit'], { stdio: 'inherit' });
    const { build, preview } = await import('vite');
    await build({ mode: 'qa', logLevel: 'warn' });
    const server = await preview({ mode: 'qa', logLevel: 'warn', preview: { host: '127.0.0.1', port: 4173, strictPort: true } });
    return async () => {
      try { await server.close(); } finally { await release(); }
    };
  } catch (error) {
    await release();
    throw error;
  }
}

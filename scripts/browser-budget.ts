import { createServer } from 'node:net';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// Playwright enables the CPU fallback by default, even without explicit launch flags.
export const browserOptions = {
  ignoreDefaultArgs: ['--enable-unsafe-swiftshader'],
  args: ['--enable-gpu', '--disable-software-rasterizer', '--renderer-process-limit=2',
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
};

/** A process-owned lock shared by Vitest, Playwright, the performance suite and screenshot tours.
 * The OS releases a Windows pipe even if the runner is interrupted. */
export default async function reserveBrowser() {
  const lock = createServer((socket) => socket.destroy());
  const name = process.platform === 'win32' ? '\\\\.\\pipe\\dao-vang-browser-test'
    : join(tmpdir(), `dao-vang-browser-${process.getuid?.() ?? 'test'}.sock`);
  await new Promise<void>((resolve, reject) => {
    lock.once('error', (error: NodeJS.ErrnoException) => reject(error.code === 'EADDRINUSE'
      ? new Error('Another Đào Vàng browser test is running. Finish it before starting another.') : error));
    lock.listen(name, resolve);
  });
  lock.unref();
  return async () => { await new Promise<void>((resolve) => lock.close(() => resolve())); };
}

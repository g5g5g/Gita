import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function start() {
  // 1. Build main & preload TypeScript once before launching
  await new Promise((resolve, reject) => {
    const tsc = spawn(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['tsc', '-p', 'tsconfig.electron.json'],
      { cwd: rootDir, stdio: 'inherit', shell: process.platform === 'win32' }
    );
    tsc.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`tsc exited with code ${code}`))
    );
  });

  // 2. Start Vite dev server
  const server = await createServer({
    configFile: path.join(rootDir, 'vite.config.ts'),
  });
  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const devUrl = `http://127.0.0.1:${port}`;
  console.log(`[Gita] Vite dev server ready at ${devUrl}`);

  // 3. Launch Electron pointing to Vite dev server
  const electronBin = path.join(
    rootDir,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'electron.cmd' : 'electron'
  );
  const child = spawn(electronBin, ['.'], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: devUrl,
    },
  });

  child.on('exit', async (code) => {
    await server.close();
    process.exit(code ?? 0);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});

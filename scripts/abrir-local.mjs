import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

const port = 4286;
async function available() {
  const response = await fetch(`http://127.0.0.1:${port}/`, {
    signal: AbortSignal.timeout(2000),
    redirect: 'manual',
  }).catch(() => null);
  if (!response) return false;
  if (!response.ok || !(await response.text()).includes('<title>Vida em Folha')) {
    throw new Error(`Outro programa está usando a porta ${port}.`);
  }
  return true;
}

if (!(await available())) {
  const server = spawn(process.execPath, ['server.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: { ...process.env, PORT: String(port) },
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  });
  server.unref();
  for (let attempt = 0; attempt < 30; attempt++) {
    await wait(200);
    if (await available()) break;
    if (server.exitCode !== null || attempt === 29) {
      throw new Error(
        'Não foi possível iniciar o servidor local. Verifique se tem o Node.js 24 ou superior.',
      );
    }
  }
}

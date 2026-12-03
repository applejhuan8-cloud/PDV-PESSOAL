import { createServer as createViteServer } from 'vite';
import { closeActiveDatabase } from '../server/db';
import { startApiServer } from '../server/index';

async function startDev() {
  const api = await startApiServer({
    host: '127.0.0.1',
    port: 3001,
    serveStatic: false,
  });

  console.log(`[PDV Pessoal] API local escutando em http://${api.host}:${api.port}`);

  const vite = await createViteServer({
    server: {
      port: 3000,
    },
  });

  await vite.listen();
  vite.printUrls();

  const shutdown = async () => {
    await vite.close();
    await new Promise<void>((resolve) => api.server.close(() => resolve()));
    await closeActiveDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startDev().catch(async (err) => {
  console.error('[PDV Pessoal] Erro no ambiente de desenvolvimento:', err);
  await closeActiveDatabase();
  process.exit(1);
});

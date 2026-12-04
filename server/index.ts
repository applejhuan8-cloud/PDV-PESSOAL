import type { Server } from 'http';
import path from 'path';
import { createApp } from './app';
import { closeActiveDatabase, getDatabase } from './db';

const isProduction = process.env.NODE_ENV === 'production';
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || (isProduction ? 3000 : 3001));

export async function startApiServer(options?: {
  port?: number;
  host?: string;
  serveStatic?: boolean;
}): Promise<{ server: Server; port: number; host: string }> {
  const ctx = await getDatabase();
  const serveStatic = options?.serveStatic ?? isProduction;
  const app = createApp(ctx, {
    serveStatic,
    distDir: path.resolve(process.cwd(), 'dist'),
  });

  const host = options?.host ?? HOST;
  const port = options?.port ?? PORT;

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      resolve({ server, port, host });
    });
    server.on('error', reject);
  });
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectExecution) {
  let runningServer: Server | null = null;

  startApiServer()
    .then(({ server, host, port }) => {
      runningServer = server;
      console.log(
        `[PDV Pessoal] Servidor ${isProduction ? 'produção' : 'API'} escutando em http://${host}:${port}`
      );
    })
    .catch(async (err) => {
      console.error('[PDV Pessoal] Falha ao iniciar servidor:', err);
      await closeActiveDatabase();
      process.exit(1);
    });

  const shutdown = async () => {
    if (runningServer) {
      await new Promise<void>((resolve) => runningServer?.close(() => resolve()));
    }
    await closeActiveDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

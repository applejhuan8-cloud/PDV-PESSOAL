import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { runMigrations } from './migrations';
import { schema } from './schema';

export type DatabaseInstance = PgliteDatabase<typeof schema>;

export interface DatabaseContext {
  client: PGlite;
  db: DatabaseInstance;
  dataDir: string;
  close: () => Promise<void>;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data', 'pglite');

let activeContext: DatabaseContext | null = null;

export async function createDatabase(dataDir: string = DEFAULT_DATA_DIR): Promise<DatabaseContext> {
  const isMemory = dataDir === ':memory:' || dataDir.startsWith('memory://');
  if (!isMemory) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const client = new PGlite(isMemory ? undefined : dataDir);
  await client.waitReady;
  await runMigrations(client);

  const db = drizzle(client, { schema });

  return {
    client,
    db,
    dataDir,
    close: async () => {
      await client.close();
    },
  };
}

export async function getDatabase(dataDir?: string): Promise<DatabaseContext> {
  if (!activeContext) {
    const resolvedDir = dataDir ?? process.env.PDV_DATA_DIR ?? DEFAULT_DATA_DIR;
    activeContext = await createDatabase(resolvedDir);
  }
  return activeContext;
}

export async function closeActiveDatabase(): Promise<void> {
  if (activeContext) {
    await activeContext.close();
    activeContext = null;
  }
}

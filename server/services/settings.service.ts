import { eq } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import { appSettings } from '../db/schema';

export async function getSetting<T = unknown>(
  ctx: DatabaseContext,
  key: string
): Promise<T | null> {
  const rows = await ctx.db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .limit(1);

  if (rows.length === 0) return null;
  return rows[0].value as T;
}

export async function getAllSettings(ctx: DatabaseContext): Promise<Record<string, unknown>> {
  const rows = await ctx.db.select().from(appSettings);
  const result: Record<string, unknown> = {};
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}

export async function upsertSetting(
  ctx: DatabaseContext,
  key: string,
  value: unknown
): Promise<{ key: string; value: unknown; updatedAt: string }> {
  const now = new Date();
  const [saved] = await ctx.db
    .insert(appSettings)
    .values({
      key,
      value,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value,
        updatedAt: now,
      },
    })
    .returning();

  return {
    key: saved.key,
    value: saved.value,
    updatedAt: saved.updatedAt.toISOString(),
  };
}

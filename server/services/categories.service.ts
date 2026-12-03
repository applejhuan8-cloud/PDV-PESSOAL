import crypto from 'crypto';
import { asc, eq } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import { categories } from '../db/schema';
import { AppError } from '../utils/errors';

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

export async function listCategories(ctx: DatabaseContext, includeInactive = false) {
  const rows = includeInactive
    ? await ctx.db.select().from(categories).orderBy(asc(categories.name))
    : await ctx.db
        .select()
        .from(categories)
        .where(eq(categories.active, true))
        .orderBy(asc(categories.name));

  return rows;
}

export async function ensureCategoryByName(
  tx: Parameters<Parameters<DatabaseContext['db']['transaction']>[0]>[0],
  name: string
): Promise<{ id: string; name: string }> {
  const trimmed = name.trim() || 'Geral';
  const existing = await tx
    .select()
    .from(categories)
    .where(eq(categories.name, trimmed))
    .limit(1);

  if (existing.length > 0) {
    return { id: existing[0].id, name: existing[0].name };
  }

  const id = makeId('cat');
  const now = new Date();
  await tx.insert(categories).values({
    id,
    name: trimmed,
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  return { id, name: trimmed };
}

export async function createCategory(
  ctx: DatabaseContext,
  input: { id?: string; name: string; active?: boolean }
) {
  const trimmed = input.name.trim();
  const existing = await ctx.db
    .select()
    .from(categories)
    .where(eq(categories.name, trimmed))
    .limit(1);

  if (existing.length > 0) {
    throw new AppError(409, 'CATEGORY_EXISTS', `Categoria "${trimmed}" já existe.`);
  }

  const id = input.id ?? makeId('cat');
  const now = new Date();
  const [created] = await ctx.db
    .insert(categories)
    .values({
      id,
      name: trimmed,
      active: input.active ?? true,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return created;
}

export async function updateCategory(
  ctx: DatabaseContext,
  id: string,
  input: { name?: string; active?: boolean }
) {
  const existing = await ctx.db
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .limit(1);

  if (existing.length === 0) {
    throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Categoria não encontrada.');
  }

  const [updated] = await ctx.db
    .update(categories)
    .set({
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
      updatedAt: new Date(),
    })
    .where(eq(categories.id, id))
    .returning();

  return updated;
}

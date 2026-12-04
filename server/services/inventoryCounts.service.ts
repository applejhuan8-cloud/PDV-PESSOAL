import { and, desc, eq, gt, inArray } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  categories,
  inventoryCountItems,
  inventoryCounts,
  products,
  stockMovements,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { makeId } from './categories.service';
import { isPgUniqueViolation } from './cash.service';
import { recordAuditLog, resolveOperatorWithPermission } from './operators.service';

export interface InventoryRecountEntry {
  countIndex: number;
  countedStock: number;
  previousStock: number | null;
  reason: string | null;
  responsible: string | null;
  recordedAt: string;
}

export interface InventoryCountItemDTO {
  id: string;
  inventoryCountId: string;
  productId: string;
  productName: string;
  productSku: string;
  snapshotStock: number;
  countedStock: number | null;
  concurrentDelta: number;
  systemStockAtApproval: number | null;
  difference: number | null;
  reason: string;
  recounts: InventoryRecountEntry[];
  adjusted: boolean;
  updatedAt: string;
}

export interface InventoryCountDTO {
  id: string;
  title: string;
  scope: string;
  categoryFilter: string | null;
  status: string;
  openedBy: string;
  approvedBy: string | null;
  openedAt: string;
  approvedAt: string | null;
  notes: string;
  itemsCount: number;
  countedItemsCount: number;
  divergentItemsCount: number;
  items: InventoryCountItemDTO[];
  createdAt: string;
  updatedAt: string;
}

async function hydrateInventoryCounts(
  ctx: DatabaseContext,
  countRows: (typeof inventoryCounts.$inferSelect)[]
): Promise<InventoryCountDTO[]> {
  if (countRows.length === 0) return [];
  const countIds = countRows.map((c) => c.id);

  const itemRows = await ctx.db
    .select()
    .from(inventoryCountItems)
    .where(inArray(inventoryCountItems.inventoryCountId, countIds))
    .orderBy(inventoryCountItems.productName);

  const itemsByCount = new Map<string, (typeof inventoryCountItems.$inferSelect)[]>();
  for (const it of itemRows) {
    const list = itemsByCount.get(it.inventoryCountId) ?? [];
    list.push(it);
    itemsByCount.set(it.inventoryCountId, list);
  }

  // Compute live concurrent deltas for open inventory counts
  const liveDeltaByCountAndProduct = new Map<string, number>();
  const openCounts = countRows.filter((c) => c.status === 'open');
  if (openCounts.length > 0) {
    const minOpenedAt = new Date(
      Math.min(...openCounts.map((c) => c.openedAt.getTime()))
    );
    const movs = await ctx.db
      .select()
      .from(stockMovements)
      .where(gt(stockMovements.createdAt, minOpenedAt));

    for (const oc of openCounts) {
      for (const m of movs) {
        if (m.createdAt > oc.openedAt) {
          const key = `${oc.id}::${m.productId}`;
          liveDeltaByCountAndProduct.set(
            key,
            (liveDeltaByCountAndProduct.get(key) ?? 0) + m.qtyDelta
          );
        }
      }
    }
  }

  return countRows.map((c) => {
    const rawItems = itemsByCount.get(c.id) ?? [];
    const items: InventoryCountItemDTO[] = rawItems.map((it) => {
      const concurrentDelta =
        c.status === 'approved'
          ? it.concurrentDeltaAtApproval
          : (liveDeltaByCountAndProduct.get(`${c.id}::${it.productId}`) ?? 0);

      const currentRefStock =
        c.status === 'approved'
          ? (it.systemStockAtApproval ?? it.snapshotStock)
          : Math.max(0, it.snapshotStock + concurrentDelta);

      const difference =
        c.status === 'approved'
          ? it.difference
          : it.countedStock !== null
            ? it.countedStock - currentRefStock
            : null;

      return {
        id: it.id,
        inventoryCountId: it.inventoryCountId,
        productId: it.productId,
        productName: it.productName,
        productSku: it.productSku ?? '',
        snapshotStock: it.snapshotStock,
        countedStock: it.countedStock,
        concurrentDelta,
        systemStockAtApproval: it.systemStockAtApproval,
        difference,
        reason: it.reason ?? '',
        recounts: Array.isArray(it.recountsJson)
          ? (it.recountsJson as InventoryRecountEntry[])
          : [],
        adjusted: it.adjusted,
        updatedAt: it.updatedAt.toISOString(),
      };
    });

    const countedItemsCount = items.filter((i) => i.countedStock !== null).length;
    const divergentItemsCount = items.filter(
      (i) => i.difference !== null && i.difference !== 0
    ).length;

    return {
      id: c.id,
      title: c.title,
      scope: c.scope,
      categoryFilter: c.categoryFilter,
      status: c.status,
      openedBy: c.openedBy,
      approvedBy: c.approvedBy,
      openedAt: c.openedAt.toISOString(),
      approvedAt: c.approvedAt ? c.approvedAt.toISOString() : null,
      notes: c.notes ?? '',
      itemsCount: items.length,
      countedItemsCount,
      divergentItemsCount,
      items,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    };
  });
}

export async function listInventoryCounts(
  ctx: DatabaseContext
): Promise<InventoryCountDTO[]> {
  const rows = await ctx.db
    .select()
    .from(inventoryCounts)
    .orderBy(desc(inventoryCounts.openedAt));
  return hydrateInventoryCounts(ctx, rows);
}

export async function getInventoryCountById(
  ctx: DatabaseContext,
  id: string
): Promise<InventoryCountDTO> {
  const rows = await ctx.db
    .select()
    .from(inventoryCounts)
    .where(eq(inventoryCounts.id, id))
    .limit(1);
  if (rows.length === 0) {
    throw new AppError(404, 'INVENTORY_COUNT_NOT_FOUND', 'Inventário físico não encontrado.');
  }
  const hydrated = await hydrateInventoryCounts(ctx, rows);
  return hydrated[0];
}

export async function createInventoryCount(
  ctx: DatabaseContext,
  input: {
    title: string;
    scope: 'all' | 'category' | 'selected';
    categoryFilter?: string | null;
    productIds?: string[];
    openedBy: string;
    notes?: string | null;
  }
): Promise<InventoryCountDTO> {
  const now = new Date();
  const countId = makeId('inv');

  await ctx.db.transaction(async (tx) => {
    const [allProds, allCats] = await Promise.all([
      tx
        .select()
        .from(products)
        .where(and(eq(products.active, true), eq(products.isKit, false))),
      tx.select().from(categories),
    ]);
    const catMap = new Map(allCats.map((c) => [c.id, c.name]));

    let selected = allProds;
    if (input.scope === 'category') {
      if (!input.categoryFilter) {
        throw new AppError(
          400,
          'CATEGORY_FILTER_REQUIRED',
          'Informe a categoria para o inventário por categoria.'
        );
      }
      selected = allProds.filter((p) => {
        const cname = p.categoryId ? (catMap.get(p.categoryId) ?? 'Geral') : 'Geral';
        return cname.toLowerCase() === input.categoryFilter!.trim().toLowerCase();
      });
    } else if (input.scope === 'selected') {
      const idSet = new Set(input.productIds ?? []);
      if (idSet.size === 0) {
        throw new AppError(
          400,
          'PRODUCT_IDS_REQUIRED',
          'Selecione ao menos um produto para o inventário.'
        );
      }
      selected = allProds.filter((p) => idSet.has(p.id));
    }

    if (selected.length === 0) {
      throw new AppError(
        400,
        'NO_PRODUCTS_FOR_INVENTORY',
        'Nenhum produto elegível encontrado para este inventário.'
      );
    }

    await tx.insert(inventoryCounts).values({
      id: countId,
      title: input.title.trim(),
      scope: input.scope,
      categoryFilter: input.categoryFilter ?? null,
      status: 'open',
      openedBy: input.openedBy.trim(),
      approvedBy: null,
      openedAt: now,
      approvedAt: null,
      notes: input.notes ?? null,
      approveIdempotencyKey: null,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(inventoryCountItems).values(
      selected.map((p) => ({
        id: makeId('invi'),
        inventoryCountId: countId,
        productId: p.id,
        productName: p.name,
        productSku: p.sku ?? p.barcode ?? null,
        snapshotStock: p.stock,
        countedStock: null,
        concurrentDeltaAtApproval: 0,
        systemStockAtApproval: null,
        difference: null,
        reason: null,
        adjusted: false,
        updatedAt: now,
      }))
    );
  });

  return getInventoryCountById(ctx, countId);
}

export async function updateInventoryCountItems(
  ctx: DatabaseContext,
  countId: string,
  input: {
    responsible?: string | null;
    items: { productId: string; countedStock: number | null; reason?: string | null }[];
  }
): Promise<InventoryCountDTO> {
  await ctx.db.transaction(async (tx) => {
    const countRows = await tx
      .select()
      .from(inventoryCounts)
      .where(eq(inventoryCounts.id, countId))
      .limit(1);

    if (countRows.length === 0) {
      throw new AppError(404, 'INVENTORY_COUNT_NOT_FOUND', 'Inventário físico não encontrado.');
    }

    if (countRows[0].status !== 'open') {
      throw new AppError(
        409,
        'INVENTORY_ALREADY_FINALIZED',
        'Não é possível editar itens de um inventário já aprovado ou cancelado.'
      );
    }

    const existingItems = await tx
      .select()
      .from(inventoryCountItems)
      .where(eq(inventoryCountItems.inventoryCountId, countId));
    const itemByProd = new Map(existingItems.map((i) => [i.productId, i]));
    const now = new Date();

    for (const upd of input.items) {
      const existing = itemByProd.get(upd.productId);
      if (!existing) {
        throw new AppError(
          404,
          'INVENTORY_ITEM_NOT_FOUND',
          `Produto "${upd.productId}" não pertence a este inventário.`
        );
      }

      const prevRecounts = Array.isArray(existing.recountsJson)
        ? (existing.recountsJson as InventoryRecountEntry[])
        : [];
      const nextRecounts =
        upd.countedStock !== null
          ? [
              ...prevRecounts,
              {
                countIndex: prevRecounts.length + 1,
                countedStock: upd.countedStock,
                previousStock: existing.countedStock ?? null,
                reason: upd.reason !== undefined ? (upd.reason ?? null) : (existing.reason ?? null),
                responsible: input.responsible ?? null,
                recordedAt: now.toISOString(),
              },
            ]
          : prevRecounts;

      await tx
        .update(inventoryCountItems)
        .set({
          countedStock: upd.countedStock,
          difference:
            upd.countedStock !== null ? upd.countedStock - existing.snapshotStock : null,
          reason: upd.reason !== undefined ? upd.reason : existing.reason,
          recountsJson: nextRecounts,
          updatedAt: now,
        })
        .where(eq(inventoryCountItems.id, existing.id));
    }

    await tx
      .update(inventoryCounts)
      .set({ updatedAt: now })
      .where(eq(inventoryCounts.id, countId));
  });

  return getInventoryCountById(ctx, countId);
}

export async function getInventoryDivergenceReport(
  ctx: DatabaseContext,
  countId: string
) {
  const inventoryCount = await getInventoryCountById(ctx, countId);
  const prodIds = inventoryCount.items.map((i) => i.productId);
  const prodRows =
    prodIds.length > 0
      ? await ctx.db
          .select({
            id: products.id,
            costPriceCents: products.costPriceCents,
            salePriceCents: products.salePriceCents,
            barcode: products.barcode,
          })
          .from(products)
          .where(inArray(products.id, prodIds))
      : [];
  const prodMap = new Map(prodRows.map((p) => [p.id, p]));

  let countedItemsCount = 0;
  let divergentItemsCount = 0;
  let surplusUnits = 0;
  let shortageUnits = 0;
  let surplusCostCents = 0;
  let shortageCostCents = 0;

  const items = inventoryCount.items.map((item) => {
    const prod = prodMap.get(item.productId);
    const unitCostCents = prod?.costPriceCents ?? 0;
    const diff = item.difference ?? 0;
    const costImpactCents = item.difference !== null ? diff * unitCostCents : 0;

    if (item.countedStock !== null) countedItemsCount += 1;
    if (item.difference !== null && diff !== 0) {
      divergentItemsCount += 1;
      if (diff > 0) {
        surplusUnits += diff;
        surplusCostCents += diff * unitCostCents;
      } else {
        shortageUnits += Math.abs(diff);
        shortageCostCents += Math.abs(diff) * unitCostCents;
      }
    }

    return {
      ...item,
      barcode: prod?.barcode ?? null,
      unitCostCents,
      costImpactCents,
    };
  });

  return {
    inventoryCount,
    summary: {
      countedItemsCount,
      divergentItemsCount,
      surplusUnits,
      shortageUnits,
      netUnitsDelta: surplusUnits - shortageUnits,
      surplusCostCents,
      shortageCostCents,
      netCostImpactCents: surplusCostCents - shortageCostCents,
    },
    items: items.filter((i) => i.difference !== null && i.difference !== 0),
    allItems: items,
  };
}

export async function approveInventoryCount(
  ctx: DatabaseContext,
  countId: string,
  input: {
    approvedBy: string;
    operatorId?: string | null;
    notes?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<{ inventoryCount: InventoryCountDTO; adjustmentsCount: number; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(inventoryCounts)
      .where(eq(inventoryCounts.approveIdempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const inv = await getInventoryCountById(ctx, existing[0].id);
      const adjustmentsCount = inv.items.filter((i) => i.adjusted).length;
      return { inventoryCount: inv, adjustmentsCount, deduplicated: true };
    }
  }

  let adjustmentsCount = 0;

  try {
    await ctx.db.transaction(async (tx) => {
      const operator = await resolveOperatorWithPermission(
        tx,
        input.operatorId,
        'canApproveInventory'
      );

      const countRows = await tx
        .select()
        .from(inventoryCounts)
        .where(eq(inventoryCounts.id, countId))
        .limit(1);

      if (countRows.length === 0) {
        throw new AppError(404, 'INVENTORY_COUNT_NOT_FOUND', 'Inventário físico não encontrado.');
      }

      const count = countRows[0];
      if (count.status === 'approved') {
        throw new AppError(
          409,
          'INVENTORY_ALREADY_APPROVED',
          'Este inventário físico já foi aprovado e é imutável.'
        );
      }

      const items = await tx
        .select()
        .from(inventoryCountItems)
        .where(eq(inventoryCountItems.inventoryCountId, countId));

      const countedItems = items.filter((i) => i.countedStock !== null);
      if (countedItems.length === 0) {
        throw new AppError(
          400,
          'NO_COUNTED_ITEMS',
          'Informe a quantidade contada de ao menos um produto antes de aprovar.'
        );
      }

      const now = new Date();
      const approverName = operator?.name ?? input.approvedBy.trim();

      const concurrentMovs = await tx
        .select()
        .from(stockMovements)
        .where(gt(stockMovements.createdAt, count.openedAt));

      const deltaByProduct = new Map<string, number>();
      for (const m of concurrentMovs) {
        deltaByProduct.set(m.productId, (deltaByProduct.get(m.productId) ?? 0) + m.qtyDelta);
      }

      for (const item of items) {
        const prodRows = await tx
          .select()
          .from(products)
          .where(eq(products.id, item.productId))
          .limit(1);

        if (prodRows.length === 0) continue;
        const prod = prodRows[0];
        const concurrentDelta = deltaByProduct.get(item.productId) ?? 0;

        if (item.countedStock === null) {
          await tx
            .update(inventoryCountItems)
            .set({
              concurrentDeltaAtApproval: concurrentDelta,
              systemStockAtApproval: prod.stock,
              difference: null,
              adjusted: false,
              updatedAt: now,
            })
            .where(eq(inventoryCountItems.id, item.id));
          continue;
        }

        const diff = item.countedStock - prod.stock;
        const resolvedReason =
          (item.reason && item.reason.trim()) ||
          (input.notes && input.notes.trim()) ||
          '';

        if (diff !== 0 && resolvedReason.length < 3) {
          throw new AppError(
            400,
            'DIVERGENCE_REASON_REQUIRED',
            `Informe uma justificativa para a divergência de "${item.productName}" (diferença: ${diff > 0 ? `+${diff}` : diff}).`
          );
        }

        if (diff !== 0) {
          await tx
            .update(products)
            .set({
              stock: item.countedStock,
              updatedAt: now,
            })
            .where(eq(products.id, prod.id));

          await tx.insert(stockMovements).values({
            id: makeId('mov'),
            productId: prod.id,
            movementType: 'inventory',
            qtyDelta: diff,
            previousStock: prod.stock,
            newStock: item.countedStock,
            referenceType: 'inventory_count',
            referenceId: countId,
            note: `Inventário "${count.title}": ${resolvedReason}`,
            createdAt: now,
          });
          adjustmentsCount += 1;
        }

        await tx
          .update(inventoryCountItems)
          .set({
            concurrentDeltaAtApproval: concurrentDelta,
            systemStockAtApproval: prod.stock,
            difference: diff,
            reason: resolvedReason || item.reason,
            adjusted: diff !== 0,
            updatedAt: now,
          })
          .where(eq(inventoryCountItems.id, item.id));
      }

      await tx
        .update(inventoryCounts)
        .set({
          status: 'approved',
          approvedBy: approverName,
          approvedAt: now,
          notes: input.notes ?? count.notes,
          approveIdempotencyKey: input.idempotencyKey ?? null,
          updatedAt: now,
        })
        .where(eq(inventoryCounts.id, countId));

      await recordAuditLog(tx, {
        action: 'inventory_approved',
        entityType: 'inventory_count',
        entityId: countId,
        operatorId: operator?.id ?? null,
        operatorName: approverName,
        summary: `Inventário "${count.title}" aprovado com ${adjustmentsCount} ajuste(s) de estoque.`,
        details: {
          countedItems: countedItems.length,
          adjustmentsCount,
        },
      });
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isPgUniqueViolation(err) && input.idempotencyKey) {
      const existing = await ctx.db
        .select()
        .from(inventoryCounts)
        .where(eq(inventoryCounts.approveIdempotencyKey, input.idempotencyKey))
        .limit(1);
      if (existing.length > 0) {
        const inv = await getInventoryCountById(ctx, existing[0].id);
        return {
          inventoryCount: inv,
          adjustmentsCount: inv.items.filter((i) => i.adjusted).length,
          deduplicated: true,
        };
      }
    }
    throw err;
  }

  const inventoryCount = await getInventoryCountById(ctx, countId);
  return { inventoryCount, adjustmentsCount, deduplicated: false };
}

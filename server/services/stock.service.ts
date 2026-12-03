import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import { productPriceHistory, products, stockMovements } from '../db/schema';
import { AppError } from '../utils/errors';
import { makeId } from './categories.service';
import { getProductById, type ProductDTO } from './products.service';

export type ManualMovementType =
  | 'entry'
  | 'exit'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'loss'
  | 'damage'
  | 'inventory'
  | 'correction';

export interface StockMovementDTO {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  productUnit: string;
  movementType: string;
  qtyDelta: number;
  previousStock: number;
  newStock: number;
  referenceType: string | null;
  referenceId: string | null;
  note: string | null;
  createdAt: string;
}

export interface RegisterStockMovementInput {
  productId: string;
  movementType: ManualMovementType;
  quantity?: number;
  countedStock?: number;
  correctionDirection?: 'in' | 'out';
  unitCostCents?: number | null;
  note: string;
  referenceType?: string | null;
  referenceId?: string | null;
}

export async function listStockMovements(
  ctx: DatabaseContext,
  options: {
    productId?: string;
    movementType?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
  } = {}
): Promise<StockMovementDTO[]> {
  const conditions = [];

  if (options.productId) {
    conditions.push(eq(stockMovements.productId, options.productId));
  }

  if (options.movementType && options.movementType !== 'all') {
    conditions.push(eq(stockMovements.movementType, options.movementType));
  }

  if (options.startDate && /^\d{4}-\d{2}-\d{2}$/.test(options.startDate)) {
    const start = new Date(`${options.startDate}T00:00:00.000Z`);
    start.setUTCHours(start.getUTCHours() - 14);
    conditions.push(gte(stockMovements.createdAt, start));
  }

  if (options.endDate && /^\d{4}-\d{2}-\d{2}$/.test(options.endDate)) {
    const end = new Date(`${options.endDate}T23:59:59.999Z`);
    end.setUTCHours(end.getUTCHours() + 14);
    conditions.push(lte(stockMovements.createdAt, end));
  }

  const rows = await ctx.db
    .select({
      movement: stockMovements,
      productName: products.name,
      productSku: products.sku,
      productUnit: products.unit,
    })
    .from(stockMovements)
    .leftJoin(products, eq(stockMovements.productId, products.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(stockMovements.createdAt))
    .limit(Math.min(Math.max(options.limit ?? 300, 1), 1000));

  return rows.map((r) => ({
    id: r.movement.id,
    productId: r.movement.productId,
    productName: r.productName ?? 'Produto removido',
    productSku: r.productSku ?? '',
    productUnit: r.productUnit ?? 'un',
    movementType: r.movement.movementType,
    qtyDelta: r.movement.qtyDelta,
    previousStock: r.movement.previousStock,
    newStock: r.movement.newStock,
    referenceType: r.movement.referenceType,
    referenceId: r.movement.referenceId,
    note: r.movement.note,
    createdAt: r.movement.createdAt.toISOString(),
  }));
}

export async function registerStockMovement(
  ctx: DatabaseContext,
  input: RegisterStockMovementInput
): Promise<{ movement: StockMovementDTO; product: ProductDTO }> {
  const movementId = await ctx.db.transaction(async (tx) => {
    const prodRows = await tx
      .select()
      .from(products)
      .where(eq(products.id, input.productId))
      .limit(1);

    if (prodRows.length === 0) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Produto não encontrado.');
    }

    const current = prodRows[0];
    const now = new Date();

    let qtyDelta = 0;
    let newStock = current.stock;
    let defaultRefType = input.referenceType ?? 'manual_operation';

    switch (input.movementType) {
      case 'entry':
      case 'adjustment_in': {
        const qty = input.quantity ?? 0;
        if (qty <= 0) {
          throw new AppError(400, 'INVALID_QUANTITY', 'Quantidade deve ser maior que zero.');
        }
        qtyDelta = qty;
        newStock = current.stock + qty;
        break;
      }
      case 'exit':
      case 'adjustment_out':
      case 'loss':
      case 'damage': {
        const qty = input.quantity ?? 0;
        if (qty <= 0) {
          throw new AppError(400, 'INVALID_QUANTITY', 'Quantidade deve ser maior que zero.');
        }
        if (current.stock < qty) {
          throw new AppError(
            409,
            'INSUFFICIENT_STOCK',
            `Estoque insuficiente para "${current.name}". Disponível: ${current.stock}, solicitado: ${qty}.`
          );
        }
        qtyDelta = -qty;
        newStock = current.stock - qty;
        break;
      }
      case 'inventory': {
        if (input.countedStock === undefined || input.countedStock < 0) {
          throw new AppError(
            400,
            'INVALID_INVENTORY_COUNT',
            'Quantidade contada não pode ser negativa.'
          );
        }
        qtyDelta = input.countedStock - current.stock;
        newStock = input.countedStock;
        defaultRefType = input.referenceType ?? 'inventory_count';
        break;
      }
      case 'correction': {
        const qty = input.quantity ?? 0;
        if (qty <= 0) {
          throw new AppError(400, 'INVALID_QUANTITY', 'Quantidade da correção deve ser maior que zero.');
        }
        if (input.correctionDirection === 'out') {
          if (current.stock < qty) {
            throw new AppError(
              409,
              'INSUFFICIENT_STOCK',
              `Estoque insuficiente para correção de saída. Disponível: ${current.stock}.`
            );
          }
          qtyDelta = -qty;
          newStock = current.stock - qty;
        } else {
          qtyDelta = qty;
          newStock = current.stock + qty;
        }
        defaultRefType = input.referenceType ?? 'stock_movement';
        break;
      }
    }

    if (newStock < 0) {
      throw new AppError(409, 'NEGATIVE_STOCK', 'Estoque resultante não pode ser negativo.');
    }

    // Atomic conditional update when decrementing
    if (qtyDelta < 0) {
      const needed = Math.abs(qtyDelta);
      const updatedRows = await tx
        .update(products)
        .set({
          stock: sql`${products.stock} - ${needed}`,
          updatedAt: now,
        })
        .where(and(eq(products.id, current.id), gte(products.stock, needed)))
        .returning({ id: products.id });

      if (updatedRows.length === 0) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Estoque insuficiente para "${current.name}".`
        );
      }
    } else if (qtyDelta > 0) {
      await tx
        .update(products)
        .set({
          stock: sql`${products.stock} + ${qtyDelta}`,
          updatedAt: now,
        })
        .where(eq(products.id, current.id));
    } else {
      await tx
        .update(products)
        .set({ updatedAt: now })
        .where(eq(products.id, current.id));
    }

    // If manual entry provides a new acquisition cost, update cost_price_cents and log immutable price history
    if (
      input.movementType === 'entry' &&
      input.unitCostCents !== undefined &&
      input.unitCostCents !== null &&
      input.unitCostCents !== current.costPriceCents
    ) {
      await tx
        .update(products)
        .set({
          costPriceCents: input.unitCostCents,
          updatedAt: now,
        })
        .where(eq(products.id, current.id));

      await tx.insert(productPriceHistory).values({
        id: makeId('prc'),
        productId: current.id,
        changeType: 'cost_price',
        previousSalePriceCents: current.salePriceCents,
        newSalePriceCents: current.salePriceCents,
        previousCostPriceCents: current.costPriceCents,
        newCostPriceCents: input.unitCostCents,
        reason: `Atualização de custo na entrada de estoque: ${input.note.trim()}`,
        createdAt: now,
      });
    }

    const id = makeId('mov');
    await tx.insert(stockMovements).values({
      id,
      productId: current.id,
      movementType: input.movementType,
      qtyDelta,
      previousStock: current.stock,
      newStock,
      referenceType: defaultRefType,
      referenceId: input.referenceId ?? null,
      note: input.note.trim(),
      createdAt: now,
    });

    return id;
  });

  const [movements, product] = await Promise.all([
    listStockMovements(ctx, { productId: input.productId, limit: 20 }),
    getProductById(ctx, input.productId),
  ]);

  const movement = movements.find((m) => m.id === movementId) ?? movements[0];
  return { movement, product };
}

import { and, desc, eq, ilike, ne, or } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  categories,
  productPriceHistory,
  products,
  saleItems,
  stockMovements,
} from '../db/schema';
import { AppError } from '../utils/errors';
import {
  calculateGrossProfitPerUnitCents,
  calculateProfitMarginPercent,
  centsToReais,
} from '../utils/money';
import { ensureCategoryByName, makeId } from './categories.service';

export type StockStatus = 'ok' | 'low' | 'out';

export interface ProductDTO {
  id: string;
  name: string;
  barcode: string;
  sku: string;
  description: string;
  categoryId: string | null;
  category: string;
  salePriceCents: number;
  price: number;
  costPriceCents: number | null;
  costPrice: number | null;
  grossProfitPerUnitCents: number | null;
  grossProfitPerUnit: number | null;
  profitMarginPercent: number | null;
  stock: number;
  minStock: number;
  unit: string;
  active: boolean;
  stockStatus: StockStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProductPriceHistoryDTO {
  id: string;
  productId: string;
  changeType: string;
  previousSalePriceCents: number | null;
  previousSalePrice: number | null;
  newSalePriceCents: number;
  newSalePrice: number;
  previousCostPriceCents: number | null;
  previousCostPrice: number | null;
  newCostPriceCents: number | null;
  newCostPrice: number | null;
  reason: string | null;
  createdAt: string;
}

export interface InventorySummaryDTO {
  totalProducts: number;
  activeProducts: number;
  inactiveProducts: number;
  totalUnitsInStock: number;
  knownCostProductsCount: number;
  unknownCostProductsCount: number;
  estimatedInventoryCostCents: number;
  estimatedInventoryCost: number;
  estimatedInventorySaleCents: number;
  estimatedInventorySale: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export function resolveStockStatus(stock: number, minStock: number): StockStatus {
  if (stock <= 0) return 'out';
  if (minStock > 0 && stock <= minStock) return 'low';
  return 'ok';
}

function mapProductRow(
  row: typeof products.$inferSelect,
  categoryName: string | null
): ProductDTO {
  const grossProfitPerUnitCents = calculateGrossProfitPerUnitCents(
    row.salePriceCents,
    row.costPriceCents
  );
  const profitMarginPercent = calculateProfitMarginPercent(
    row.salePriceCents,
    row.costPriceCents
  );

  return {
    id: row.id,
    name: row.name,
    barcode: row.barcode ?? '',
    sku: row.sku ?? '',
    description: row.description ?? '',
    categoryId: row.categoryId,
    category: categoryName ?? 'Geral',
    salePriceCents: row.salePriceCents,
    price: centsToReais(row.salePriceCents),
    costPriceCents: row.costPriceCents,
    costPrice: row.costPriceCents !== null ? centsToReais(row.costPriceCents) : null,
    grossProfitPerUnitCents,
    grossProfitPerUnit:
      grossProfitPerUnitCents !== null ? centsToReais(grossProfitPerUnitCents) : null,
    profitMarginPercent,
    stock: row.stock,
    minStock: row.minStock,
    unit: row.unit,
    active: row.active,
    stockStatus: resolveStockStatus(row.stock, row.minStock),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listProducts(
  ctx: DatabaseContext,
  options: {
    includeInactive?: boolean;
    status?: 'active' | 'inactive' | 'all';
    search?: string;
    category?: string;
    stockStatus?: 'all' | StockStatus;
  } = {}
): Promise<ProductDTO[]> {
  const conditions = [];

  const statusMode =
    options.status ?? (options.includeInactive ? 'all' : 'active');
  if (statusMode === 'active') {
    conditions.push(eq(products.active, true));
  } else if (statusMode === 'inactive') {
    conditions.push(eq(products.active, false));
  }

  if (options.search && options.search.trim().length > 0) {
    const q = `%${options.search.trim()}%`;
    conditions.push(
      or(ilike(products.name, q), ilike(products.barcode, q), ilike(products.sku, q))
    );
  }

  const rows = await ctx.db
    .select({
      product: products,
      categoryName: categories.name,
    })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(products.createdAt), products.name);

  let mapped = rows.map((r) => mapProductRow(r.product, r.categoryName));

  if (options.category && options.category !== 'Todos') {
    mapped = mapped.filter((p) => p.category === options.category);
  }

  if (options.stockStatus && options.stockStatus !== 'all') {
    mapped = mapped.filter((p) => p.stockStatus === options.stockStatus);
  }

  return mapped;
}

export async function getProductById(ctx: DatabaseContext, id: string): Promise<ProductDTO> {
  const rows = await ctx.db
    .select({
      product: products,
      categoryName: categories.name,
    })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(eq(products.id, id))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Produto não encontrado.');
  }

  return mapProductRow(rows[0].product, rows[0].categoryName);
}

export async function getInventorySummary(
  ctx: DatabaseContext
): Promise<InventorySummaryDTO> {
  const rows = await ctx.db.select().from(products);

  let activeProducts = 0;
  let inactiveProducts = 0;
  let totalUnitsInStock = 0;
  let knownCostProductsCount = 0;
  let unknownCostProductsCount = 0;
  let estimatedInventoryCostCents = 0;
  let estimatedInventorySaleCents = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const row of rows) {
    if (row.active) {
      activeProducts += 1;
      totalUnitsInStock += row.stock;
      estimatedInventorySaleCents += row.stock * row.salePriceCents;

      if (row.costPriceCents !== null) {
        knownCostProductsCount += 1;
        estimatedInventoryCostCents += row.stock * row.costPriceCents;
      } else {
        unknownCostProductsCount += 1;
      }

      const st = resolveStockStatus(row.stock, row.minStock);
      if (st === 'out') outOfStockCount += 1;
      if (st === 'low') lowStockCount += 1;
    } else {
      inactiveProducts += 1;
    }
  }

  return {
    totalProducts: rows.length,
    activeProducts,
    inactiveProducts,
    totalUnitsInStock,
    knownCostProductsCount,
    unknownCostProductsCount,
    estimatedInventoryCostCents,
    estimatedInventoryCost: centsToReais(estimatedInventoryCostCents),
    estimatedInventorySaleCents,
    estimatedInventorySale: centsToReais(estimatedInventorySaleCents),
    lowStockCount,
    outOfStockCount,
  };
}

export async function createProduct(
  ctx: DatabaseContext,
  input: {
    id?: string;
    name: string;
    barcode?: string | null;
    sku?: string | null;
    description?: string | null;
    categoryId?: string | null;
    category?: string;
    salePriceCents: number;
    costPriceCents?: number | null;
    stock: number;
    minStock: number;
    unit: string;
    active: boolean;
    priceReason?: string;
  }
): Promise<ProductDTO> {
  return ctx.db.transaction(async (tx) => {
    const normalizedBarcode =
      input.barcode && input.barcode.trim() !== '' ? input.barcode.trim() : null;
    if (normalizedBarcode) {
      const dup = await tx
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(eq(products.barcode, normalizedBarcode))
        .limit(1);
      if (dup.length > 0) {
        throw new AppError(
          409,
          'DUPLICATE_BARCODE',
          `Código de barras "${normalizedBarcode}" já está em uso pelo produto "${dup[0].name}".`
        );
      }
    }

    const normalizedSku =
      input.sku && input.sku.trim() !== '' ? input.sku.trim() : null;
    if (normalizedSku) {
      const dupSku = await tx
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(eq(products.sku, normalizedSku))
        .limit(1);
      if (dupSku.length > 0) {
        throw new AppError(
          409,
          'DUPLICATE_SKU',
          `SKU "${normalizedSku}" já está em uso pelo produto "${dupSku[0].name}".`
        );
      }
    }

    let resolvedCategoryId = input.categoryId ?? null;
    let resolvedCategoryName = input.category?.trim() || 'Geral';

    if (resolvedCategoryId) {
      const foundCat = await tx
        .select()
        .from(categories)
        .where(eq(categories.id, resolvedCategoryId))
        .limit(1);
      if (foundCat.length === 0) {
        throw new AppError(400, 'CATEGORY_NOT_FOUND', 'Categoria informada não existe.');
      }
      resolvedCategoryName = foundCat[0].name;
    } else {
      const cat = await ensureCategoryByName(tx, resolvedCategoryName);
      resolvedCategoryId = cat.id;
      resolvedCategoryName = cat.name;
    }

    const id = input.id ?? makeId('prod');
    const now = new Date();
    const normalizedDescription =
      input.description && input.description.trim() !== ''
        ? input.description.trim()
        : null;

    const [created] = await tx
      .insert(products)
      .values({
        id,
        name: input.name.trim(),
        barcode: normalizedBarcode,
        sku: normalizedSku,
        description: normalizedDescription,
        categoryId: resolvedCategoryId,
        salePriceCents: input.salePriceCents,
        costPriceCents: input.costPriceCents ?? null,
        stock: input.stock,
        minStock: input.minStock,
        unit: input.unit.trim() || 'un',
        active: input.active,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await tx.insert(productPriceHistory).values({
      id: makeId('prc'),
      productId: created.id,
      changeType: 'initial',
      previousSalePriceCents: null,
      newSalePriceCents: created.salePriceCents,
      previousCostPriceCents: null,
      newCostPriceCents: created.costPriceCents,
      reason: input.priceReason ?? 'Cadastro inicial do produto',
      createdAt: now,
    });

    if (created.stock > 0) {
      await tx.insert(stockMovements).values({
        id: makeId('mov'),
        productId: created.id,
        movementType: 'initial',
        qtyDelta: created.stock,
        previousStock: 0,
        newStock: created.stock,
        referenceType: 'product_create',
        referenceId: created.id,
        note: 'Estoque inicial no cadastro do produto',
        createdAt: now,
      });
    }

    return mapProductRow(created, resolvedCategoryName);
  });
}

export async function updateProduct(
  ctx: DatabaseContext,
  id: string,
  input: {
    name?: string;
    barcode?: string | null;
    sku?: string | null;
    description?: string | null;
    categoryId?: string | null;
    category?: string;
    salePriceCents?: number;
    costPriceCents?: number | null;
    stock?: number;
    minStock?: number;
    unit?: string;
    active?: boolean;
    stockNote?: string;
    priceReason?: string;
  }
): Promise<ProductDTO> {
  return ctx.db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(products)
      .where(eq(products.id, id))
      .limit(1);

    if (existingRows.length === 0) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Produto não encontrado.');
    }

    const current = existingRows[0];

    let nextBarcode = current.barcode;
    if (input.barcode !== undefined) {
      nextBarcode =
        input.barcode && input.barcode.trim() !== '' ? input.barcode.trim() : null;
      if (nextBarcode) {
        const dup = await tx
          .select({ id: products.id, name: products.name })
          .from(products)
          .where(and(eq(products.barcode, nextBarcode), ne(products.id, id)))
          .limit(1);
        if (dup.length > 0) {
          throw new AppError(
            409,
            'DUPLICATE_BARCODE',
            `Código de barras "${nextBarcode}" já está em uso pelo produto "${dup[0].name}".`
          );
        }
      }
    }

    let nextSku = current.sku;
    if (input.sku !== undefined) {
      nextSku = input.sku && input.sku.trim() !== '' ? input.sku.trim() : null;
      if (nextSku) {
        const dupSku = await tx
          .select({ id: products.id, name: products.name })
          .from(products)
          .where(and(eq(products.sku, nextSku), ne(products.id, id)))
          .limit(1);
        if (dupSku.length > 0) {
          throw new AppError(
            409,
            'DUPLICATE_SKU',
            `SKU "${nextSku}" já está em uso pelo produto "${dupSku[0].name}".`
          );
        }
      }
    }

    let nextCategoryId = current.categoryId;
    if (input.categoryId !== undefined) {
      if (input.categoryId === null) {
        nextCategoryId = null;
      } else {
        const foundCat = await tx
          .select()
          .from(categories)
          .where(eq(categories.id, input.categoryId))
          .limit(1);
        if (foundCat.length === 0) {
          throw new AppError(400, 'CATEGORY_NOT_FOUND', 'Categoria informada não existe.');
        }
        nextCategoryId = foundCat[0].id;
      }
    } else if (input.category !== undefined) {
      const cat = await ensureCategoryByName(tx, input.category);
      nextCategoryId = cat.id;
    }

    const now = new Date();
    const nextStock = input.stock !== undefined ? input.stock : current.stock;
    if (nextStock < 0) {
      throw new AppError(400, 'NEGATIVE_STOCK', 'Estoque não pode ser negativo.');
    }

    const nextSalePriceCents =
      input.salePriceCents !== undefined ? input.salePriceCents : current.salePriceCents;
    const nextCostPriceCents =
      input.costPriceCents !== undefined ? input.costPriceCents : current.costPriceCents;
    const nextDescription =
      input.description !== undefined
        ? input.description && input.description.trim() !== ''
          ? input.description.trim()
          : null
        : current.description;

    const [updated] = await tx
      .update(products)
      .set({
        name: input.name !== undefined ? input.name.trim() : current.name,
        barcode: nextBarcode,
        sku: nextSku,
        description: nextDescription,
        categoryId: nextCategoryId,
        salePriceCents: nextSalePriceCents,
        costPriceCents: nextCostPriceCents,
        stock: nextStock,
        minStock: input.minStock !== undefined ? input.minStock : current.minStock,
        unit: input.unit !== undefined ? input.unit.trim() : current.unit,
        active: input.active !== undefined ? input.active : current.active,
        updatedAt: now,
      })
      .where(eq(products.id, id))
      .returning();

    const saleChanged = nextSalePriceCents !== current.salePriceCents;
    const costChanged = nextCostPriceCents !== current.costPriceCents;

    if (saleChanged || costChanged) {
      const changeType =
        saleChanged && costChanged
          ? 'price_and_cost'
          : saleChanged
            ? 'sale_price'
            : 'cost_price';

      await tx.insert(productPriceHistory).values({
        id: makeId('prc'),
        productId: id,
        changeType,
        previousSalePriceCents: current.salePriceCents,
        newSalePriceCents: nextSalePriceCents,
        previousCostPriceCents: current.costPriceCents,
        newCostPriceCents: nextCostPriceCents,
        reason: input.priceReason ?? 'Atualização cadastral de preço/custo',
        createdAt: now,
      });
    }

    if (input.stock !== undefined && input.stock !== current.stock) {
      const delta = input.stock - current.stock;
      await tx.insert(stockMovements).values({
        id: makeId('mov'),
        productId: id,
        movementType: delta > 0 ? 'adjustment_in' : 'adjustment_out',
        qtyDelta: delta,
        previousStock: current.stock,
        newStock: input.stock,
        referenceType: 'product_update',
        referenceId: id,
        note: input.stockNote ?? 'Ajuste manual no cadastro de produto',
        createdAt: now,
      });
    }

    let resolvedCategoryName: string | null = null;
    if (updated.categoryId) {
      const catRows = await tx
        .select({ name: categories.name })
        .from(categories)
        .where(eq(categories.id, updated.categoryId))
        .limit(1);
      resolvedCategoryName = catRows[0]?.name ?? null;
    }

    return mapProductRow(updated, resolvedCategoryName);
  });
}

export async function archiveOrDeleteProduct(
  ctx: DatabaseContext,
  id: string,
  options: { hard?: boolean } = {}
): Promise<{ product: ProductDTO | null; archived: boolean; physicallyDeleted: boolean }> {
  const existing = await getProductById(ctx, id);

  const [hasSales, hasMovements] = await Promise.all([
    ctx.db
      .select({ id: saleItems.id })
      .from(saleItems)
      .where(eq(saleItems.productId, id))
      .limit(1),
    ctx.db
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(eq(stockMovements.productId, id))
      .limit(1),
  ]);

  const hasHistory = hasSales.length > 0 || hasMovements.length > 0;

  if (options.hard) {
    if (hasHistory) {
      throw new AppError(
        409,
        'PRODUCT_HAS_HISTORY',
        'Não é possível excluir fisicamente um produto que possui histórico de vendas ou movimentações de estoque. Inative o produto em vez de excluí-lo.'
      );
    }

    // Even when no sales/stock movements exist, product_price_history has ON DELETE RESTRICT
    const hasPriceHistory = await ctx.db
      .select({ id: productPriceHistory.id })
      .from(productPriceHistory)
      .where(eq(productPriceHistory.productId, id))
      .limit(1);

    if (hasPriceHistory.length > 0) {
      throw new AppError(
        409,
        'PRODUCT_HAS_HISTORY',
        'Produto possui histórico de preços registrado e não pode ser excluído fisicamente. Inative o produto.'
      );
    }

    await ctx.db.delete(products).where(eq(products.id, id));
    return { product: existing, archived: false, physicallyDeleted: true };
  }

  const archived = await updateProduct(ctx, id, { active: false });
  return { product: archived, archived: true, physicallyDeleted: false };
}

export async function archiveProduct(ctx: DatabaseContext, id: string): Promise<ProductDTO> {
  return updateProduct(ctx, id, { active: false });
}

export async function listPriceHistory(
  ctx: DatabaseContext,
  productId: string
): Promise<ProductPriceHistoryDTO[]> {
  await getProductById(ctx, productId);
  const rows = await ctx.db
    .select()
    .from(productPriceHistory)
    .where(eq(productPriceHistory.productId, productId))
    .orderBy(desc(productPriceHistory.createdAt))
    .limit(100);

  return rows.map((r) => ({
    id: r.id,
    productId: r.productId,
    changeType: r.changeType,
    previousSalePriceCents: r.previousSalePriceCents,
    previousSalePrice:
      r.previousSalePriceCents !== null ? centsToReais(r.previousSalePriceCents) : null,
    newSalePriceCents: r.newSalePriceCents,
    newSalePrice: centsToReais(r.newSalePriceCents),
    previousCostPriceCents: r.previousCostPriceCents,
    previousCostPrice:
      r.previousCostPriceCents !== null ? centsToReais(r.previousCostPriceCents) : null,
    newCostPriceCents: r.newCostPriceCents,
    newCostPrice:
      r.newCostPriceCents !== null ? centsToReais(r.newCostPriceCents) : null,
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
  }));
}

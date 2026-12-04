import { and, desc, eq, ilike, inArray, ne, or } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  categories,
  productKitItems,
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
import { toLocalIsoDate } from './cash.service';

export type StockStatus = 'ok' | 'low' | 'out';

export interface ProductKitComponentDTO {
  id: string;
  kitProductId: string;
  componentProductId: string;
  componentName: string;
  componentSku: string;
  componentUnit: string;
  componentStock: number;
  componentCostPriceCents: number | null;
  componentSalePriceCents: number;
  qty: number;
}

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
  isKit: boolean;
  trackBatches: boolean;
  imageDataUrl: string | null;
  comboValidFrom: string | null;
  comboValidTo: string | null;
  comboExpired: boolean;
  kitComponents: ProductKitComponentDTO[];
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

export function computeEan13CheckDigit(twelveDigits: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(twelveDigits[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? '0' : String(10 - mod);
}

export async function generateUniqueBarcode(
  ctx: DatabaseContext
): Promise<{ barcode: string; suggestedSku: string }> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const randomNine = String(Math.floor(100000000 + Math.random() * 900000000));
    const base12 = `200${randomNine}`;
    const candidate = `${base12}${computeEan13CheckDigit(base12)}`;
    const existing = await ctx.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.barcode, candidate))
      .limit(1);
    if (existing.length === 0) {
      return {
        barcode: candidate,
        suggestedSku: `SKU-${randomNine.slice(0, 6)}`,
      };
    }
  }
  throw new AppError(
    500,
    'BARCODE_GEN_FAILED',
    'Não foi possível gerar um código de barras interno único.'
  );
}

async function loadKitComponentsMap(
  executor: DatabaseContext['db'],
  kitIds: string[]
): Promise<Map<string, ProductKitComponentDTO[]>> {
  const result = new Map<string, ProductKitComponentDTO[]>();
  if (kitIds.length === 0) return result;

  const kitRows = await executor
    .select()
    .from(productKitItems)
    .where(inArray(productKitItems.kitProductId, kitIds));

  if (kitRows.length === 0) return result;

  const compIds = Array.from(new Set(kitRows.map((k) => k.componentProductId)));
  const compProds = await executor
    .select()
    .from(products)
    .where(inArray(products.id, compIds));
  const compMap = new Map(compProds.map((p) => [p.id, p]));

  for (const k of kitRows) {
    const comp = compMap.get(k.componentProductId);
    if (!comp) continue;
    const list = result.get(k.kitProductId) ?? [];
    list.push({
      id: k.id,
      kitProductId: k.kitProductId,
      componentProductId: k.componentProductId,
      componentName: comp.name,
      componentSku: comp.sku ?? '',
      componentUnit: comp.unit,
      componentStock: comp.stock,
      componentCostPriceCents: comp.costPriceCents,
      componentSalePriceCents: comp.salePriceCents,
      qty: k.qty,
    });
    result.set(k.kitProductId, list);
  }

  return result;
}

function mapProductRow(
  row: typeof products.$inferSelect,
  categoryName: string | null,
  kitComponents: ProductKitComponentDTO[] = []
): ProductDTO {
  let effectiveStock = row.stock;
  let effectiveCostCents = row.costPriceCents;

  if (row.isKit && kitComponents.length > 0) {
    effectiveStock = Math.min(
      ...kitComponents.map((c) => Math.floor(c.componentStock / c.qty))
    );
    const allHaveCost = kitComponents.every((c) => c.componentCostPriceCents !== null);
    if (allHaveCost) {
      effectiveCostCents = kitComponents.reduce(
        (acc, c) => acc + (c.componentCostPriceCents ?? 0) * c.qty,
        0
      );
    }
  } else if (row.isKit) {
    effectiveStock = 0;
  }

  const grossProfitPerUnitCents = calculateGrossProfitPerUnitCents(
    row.salePriceCents,
    effectiveCostCents
  );
  const profitMarginPercent = calculateProfitMarginPercent(
    row.salePriceCents,
    effectiveCostCents
  );

  const todayIso = toLocalIsoDate(new Date());
  const comboExpired = Boolean(
    row.isKit &&
      ((row.comboValidFrom && todayIso < row.comboValidFrom) ||
        (row.comboValidTo && todayIso > row.comboValidTo))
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
    costPriceCents: effectiveCostCents,
    costPrice: effectiveCostCents !== null ? centsToReais(effectiveCostCents) : null,
    grossProfitPerUnitCents,
    grossProfitPerUnit:
      grossProfitPerUnitCents !== null ? centsToReais(grossProfitPerUnitCents) : null,
    profitMarginPercent,
    stock: effectiveStock,
    minStock: row.minStock,
    unit: row.unit,
    active: row.active,
    isKit: row.isKit,
    trackBatches: row.trackBatches,
    imageDataUrl: row.imageDataUrl ?? null,
    comboValidFrom: row.comboValidFrom ?? null,
    comboValidTo: row.comboValidTo ?? null,
    comboExpired,
    kitComponents,
    stockStatus: resolveStockStatus(effectiveStock, row.minStock),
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
    isKit?: boolean;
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

  if (options.isKit !== undefined) {
    conditions.push(eq(products.isKit, options.isKit));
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

  const kitIds = rows.filter((r) => r.product.isKit).map((r) => r.product.id);
  const kitMap = await loadKitComponentsMap(ctx.db, kitIds);

  let mapped = rows.map((r) =>
    mapProductRow(r.product, r.categoryName, kitMap.get(r.product.id) ?? [])
  );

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

  const kitMap = rows[0].product.isKit
    ? await loadKitComponentsMap(ctx.db, [id])
    : new Map<string, ProductKitComponentDTO[]>();

  return mapProductRow(
    rows[0].product,
    rows[0].categoryName,
    kitMap.get(id) ?? []
  );
}

export async function getInventorySummary(
  ctx: DatabaseContext
): Promise<InventorySummaryDTO> {
  const rows = await ctx.db.select().from(products);
  const kitIds = rows.filter((r) => r.isKit).map((r) => r.id);
  const kitMap = await loadKitComponentsMap(ctx.db, kitIds);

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
      const mapped = mapProductRow(row, null, kitMap.get(row.id) ?? []);

      if (!row.isKit) {
        totalUnitsInStock += mapped.stock;
        estimatedInventorySaleCents += mapped.stock * mapped.salePriceCents;
        if (mapped.costPriceCents !== null) {
          knownCostProductsCount += 1;
          estimatedInventoryCostCents += mapped.stock * mapped.costPriceCents;
        } else {
          unknownCostProductsCount += 1;
        }
      } else {
        if (mapped.costPriceCents !== null) knownCostProductsCount += 1;
        else unknownCostProductsCount += 1;
      }

      if (mapped.stockStatus === 'out') outOfStockCount += 1;
      if (mapped.stockStatus === 'low') lowStockCount += 1;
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

async function validateAndResolveKitComponents(
  tx: DatabaseContext['db'],
  kitProductId: string,
  components: { componentProductId: string; qty: number }[]
): Promise<{
  merged: { componentProductId: string; qty: number }[];
  computedCostCents: number | null;
}> {
  if (components.length === 0) {
    throw new AppError(
      400,
      'KIT_COMPONENTS_REQUIRED',
      'Um kit/combo deve possuir ao menos um produto componente.'
    );
  }

  const mergedMap = new Map<string, number>();
  for (const c of components) {
    if (c.componentProductId === kitProductId) {
      throw new AppError(
        400,
        'KIT_SELF_REFERENCE',
        'Um kit não pode conter a si mesmo como componente.'
      );
    }
    mergedMap.set(c.componentProductId, (mergedMap.get(c.componentProductId) ?? 0) + c.qty);
  }

  const compIds = Array.from(mergedMap.keys());
  const compRows = await tx
    .select()
    .from(products)
    .where(inArray(products.id, compIds));

  if (compRows.length !== compIds.length) {
    throw new AppError(
      404,
      'KIT_COMPONENT_NOT_FOUND',
      'Um ou mais produtos componentes do kit não foram encontrados.'
    );
  }

  let allCosted = true;
  let totalCostCents = 0;

  for (const comp of compRows) {
    if (comp.isKit) {
      throw new AppError(
        400,
        'KIT_NESTING_NOT_ALLOWED',
        `O produto "${comp.name}" já é um kit e não pode ser componente de outro kit.`
      );
    }
    const qty = mergedMap.get(comp.id) ?? 1;
    if (comp.costPriceCents === null) {
      allCosted = false;
    } else {
      totalCostCents += comp.costPriceCents * qty;
    }
  }

  return {
    merged: Array.from(mergedMap.entries()).map(([componentProductId, qty]) => ({
      componentProductId,
      qty,
    })),
    computedCostCents: allCosted ? totalCostCents : null,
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
    isKit?: boolean;
    trackBatches?: boolean;
    imageDataUrl?: string | null;
    comboValidFrom?: string | null;
    comboValidTo?: string | null;
    kitComponents?: { componentProductId: string; qty: number }[];
    priceReason?: string;
  }
): Promise<ProductDTO> {
  const comboFrom = input.isKit ? (input.comboValidFrom ?? null) : null;
  const comboTo = input.isKit ? (input.comboValidTo ?? null) : null;
  if (comboFrom && comboTo && comboFrom > comboTo) {
    throw new AppError(
      400,
      'INVALID_COMBO_DATES',
      'Data inicial de validade do combo não pode ser maior que a data final.'
    );
  }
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
    const isKit = Boolean(input.isKit);
    const trackBatches = isKit ? false : Boolean(input.trackBatches);

    let resolvedCostPriceCents = input.costPriceCents ?? null;
    let resolvedKitItems: { componentProductId: string; qty: number }[] = [];

    if (isKit) {
      const kitValidated = await validateAndResolveKitComponents(
        tx,
        id,
        input.kitComponents ?? []
      );
      resolvedKitItems = kitValidated.merged;
      if (kitValidated.computedCostCents !== null) {
        resolvedCostPriceCents = kitValidated.computedCostCents;
      }
    }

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
        costPriceCents: resolvedCostPriceCents,
        stock: isKit ? 0 : input.stock,
        minStock: input.minStock,
        unit: input.unit.trim() || 'un',
        active: input.active,
        isKit,
        trackBatches,
        imageDataUrl: input.imageDataUrl ?? null,
        comboValidFrom: comboFrom,
        comboValidTo: comboTo,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (isKit && resolvedKitItems.length > 0) {
      await tx.insert(productKitItems).values(
        resolvedKitItems.map((comp) => ({
          id: makeId('kit'),
          kitProductId: id,
          componentProductId: comp.componentProductId,
          qty: comp.qty,
          createdAt: now,
        }))
      );
    }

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

    if (!isKit && created.stock > 0) {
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

    const kitMap = isKit
      ? await loadKitComponentsMap(tx, [created.id])
      : new Map<string, ProductKitComponentDTO[]>();

    return mapProductRow(created, resolvedCategoryName, kitMap.get(created.id) ?? []);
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
    isKit?: boolean;
    trackBatches?: boolean;
    imageDataUrl?: string | null;
    comboValidFrom?: string | null;
    comboValidTo?: string | null;
    kitComponents?: { componentProductId: string; qty: number }[];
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
    const nextIsKit = input.isKit !== undefined ? input.isKit : current.isKit;
    const nextTrackBatches = nextIsKit
      ? false
      : input.trackBatches !== undefined
        ? input.trackBatches
        : current.trackBatches;

    let nextCostPriceCents =
      input.costPriceCents !== undefined ? input.costPriceCents : current.costPriceCents;

    if (nextIsKit && input.kitComponents !== undefined) {
      const kitValidated = await validateAndResolveKitComponents(
        tx,
        id,
        input.kitComponents
      );
      await tx.delete(productKitItems).where(eq(productKitItems.kitProductId, id));
      await tx.insert(productKitItems).values(
        kitValidated.merged.map((comp) => ({
          id: makeId('kit'),
          kitProductId: id,
          componentProductId: comp.componentProductId,
          qty: comp.qty,
          createdAt: now,
        }))
      );
      if (kitValidated.computedCostCents !== null) {
        nextCostPriceCents = kitValidated.computedCostCents;
      }
    } else if (!nextIsKit && current.isKit) {
      await tx.delete(productKitItems).where(eq(productKitItems.kitProductId, id));
    }

    const nextStock = nextIsKit
      ? 0
      : input.stock !== undefined
        ? input.stock
        : current.stock;
    if (nextStock < 0) {
      throw new AppError(400, 'NEGATIVE_STOCK', 'Estoque não pode ser negativo.');
    }

    const nextSalePriceCents =
      input.salePriceCents !== undefined ? input.salePriceCents : current.salePriceCents;
    const nextDescription =
      input.description !== undefined
        ? input.description && input.description.trim() !== ''
          ? input.description.trim()
          : null
        : current.description;

    const nextComboFrom = nextIsKit
      ? input.comboValidFrom !== undefined
        ? input.comboValidFrom
        : current.comboValidFrom
      : null;
    const nextComboTo = nextIsKit
      ? input.comboValidTo !== undefined
        ? input.comboValidTo
        : current.comboValidTo
      : null;

    if (nextComboFrom && nextComboTo && nextComboFrom > nextComboTo) {
      throw new AppError(
        400,
        'INVALID_COMBO_DATES',
        'Data inicial de validade do combo não pode ser maior que a data final.'
      );
    }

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
        isKit: nextIsKit,
        trackBatches: nextTrackBatches,
        imageDataUrl:
          input.imageDataUrl !== undefined ? input.imageDataUrl : current.imageDataUrl,
        comboValidFrom: nextComboFrom,
        comboValidTo: nextComboTo,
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

    if (!nextIsKit && input.stock !== undefined && input.stock !== current.stock) {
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

    const kitMap = updated.isKit
      ? await loadKitComponentsMap(tx, [updated.id])
      : new Map<string, ProductKitComponentDTO[]>();

    return mapProductRow(updated, resolvedCategoryName, kitMap.get(updated.id) ?? []);
  });
}

export async function archiveOrDeleteProduct(
  ctx: DatabaseContext,
  id: string,
  options: { hard?: boolean } = {}
): Promise<{ product: ProductDTO | null; archived: boolean; physicallyDeleted: boolean }> {
  const existing = await getProductById(ctx, id);

  const [hasSales, hasMovements, usedInKit] = await Promise.all([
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
    ctx.db
      .select({ id: productKitItems.id })
      .from(productKitItems)
      .where(eq(productKitItems.componentProductId, id))
      .limit(1),
  ]);

  const hasHistory = hasSales.length > 0 || hasMovements.length > 0;

  if (options.hard) {
    if (usedInKit.length > 0) {
      throw new AppError(
        409,
        'PRODUCT_IN_KIT',
        'Produto faz parte de um ou mais kits/combos e não pode ser excluído fisicamente.'
      );
    }

    if (hasHistory) {
      throw new AppError(
        409,
        'PRODUCT_HAS_HISTORY',
        'Não é possível excluir fisicamente um produto que possui histórico de vendas ou movimentações de estoque. Inative o produto em vez de excluí-lo.'
      );
    }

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

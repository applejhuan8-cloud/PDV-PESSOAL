import { eq } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  appSettings,
  payments,
  products,
  saleItems,
  sales,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { calculateDiscountCents, reaisToCents } from '../utils/money';
import { ensureCategoryByName, makeId } from './categories.service';

export const LEGACY_IMPORT_SETTING_KEY = 'legacy_localstorage_import';

export interface LegacyImportStatus {
  completed: boolean;
  importedAt: string | null;
  importedProductsCount: number;
  importedSalesCount: number;
  themeImported: string | null;
}

export interface LegacyImportInput {
  products: {
    id: string;
    name: string;
    barcode?: string;
    price: number;
    category?: string;
    stock: number;
  }[];
  sales: {
    id: string;
    timestamp: string;
    items: {
      productId?: string | null;
      name: string;
      qty: number;
      unitPrice: number;
    }[];
    paymentMethod: string;
    subtotal: number;
    discountPercent: number;
    total: number;
    amountReceived?: number | null;
    change?: number | null;
  }[];
  theme?: 'light' | 'dark' | null;
}

export async function getLegacyImportStatus(
  ctx: DatabaseContext
): Promise<LegacyImportStatus> {
  const rows = await ctx.db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, LEGACY_IMPORT_SETTING_KEY))
    .limit(1);

  if (rows.length === 0) {
    return {
      completed: false,
      importedAt: null,
      importedProductsCount: 0,
      importedSalesCount: 0,
      themeImported: null,
    };
  }

  const val = rows[0].value as Partial<LegacyImportStatus>;
  return {
    completed: Boolean(val.completed),
    importedAt: val.importedAt ?? null,
    importedProductsCount: Number(val.importedProductsCount ?? 0),
    importedSalesCount: Number(val.importedSalesCount ?? 0),
    themeImported: val.themeImported ?? null,
  };
}

export async function importLegacyLocalStorage(
  ctx: DatabaseContext,
  input: LegacyImportInput
): Promise<LegacyImportStatus> {
  return ctx.db.transaction(async (tx) => {
    // 1. Prevent duplicate import
    const existingFlag = await tx
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, LEGACY_IMPORT_SETTING_KEY))
      .limit(1);

    if (
      existingFlag.length > 0 &&
      (existingFlag[0].value as { completed?: boolean })?.completed === true
    ) {
      throw new AppError(
        409,
        'LEGACY_IMPORT_ALREADY_COMPLETED',
        'A importação dos dados antigos do localStorage já foi concluída anteriormente.'
      );
    }

    const now = new Date();
    const knownProductIds = new Set<string>();

    // Collect existing product IDs in case some products were already registered manually
    const existingProducts = await tx.select({ id: products.id }).from(products);
    for (const p of existingProducts) {
      knownProductIds.add(p.id);
    }

    // 2. Import legacy products (preserve IDs, stock, decimals -> cents, do NOT invent cost price or stock_movements)
    let importedProductsCount = 0;
    for (const item of input.products) {
      const cat = await ensureCategoryByName(tx, item.category || 'Geral');
      const normalizedBarcode =
        item.barcode && item.barcode.trim() !== '' ? item.barcode.trim() : null;

      await tx.insert(products).values({
        id: item.id,
        name: item.name.trim(),
        barcode: normalizedBarcode,
        categoryId: cat.id,
        salePriceCents: reaisToCents(item.price),
        costPriceCents: null, // Never invent cost price
        stock: item.stock,
        minStock: 0,
        unit: 'un',
        active: true,
        createdAt: now,
        updatedAt: now,
      });

      knownProductIds.add(item.id);
      importedProductsCount += 1;
    }

    // 3. Import legacy sales (preserve IDs, timestamps, items, unit prices, payments; do NOT invent stock_movements)
    let importedSalesCount = 0;
    for (const sale of input.sales) {
      const soldAt = new Date(sale.timestamp);
      if (Number.isNaN(soldAt.getTime())) {
        throw new AppError(
          400,
          'INVALID_LEGACY_TIMESTAMP',
          `Data/hora inválida na venda "${sale.id}".`
        );
      }

      const subtotalCents = reaisToCents(sale.subtotal);
      const discountPercent = Math.round(sale.discountPercent * 100) / 100;
      const totalCents = reaisToCents(sale.total);
      const discountCents = Math.max(
        0,
        subtotalCents - totalCents || calculateDiscountCents(subtotalCents, discountPercent)
      );

      const amountReceivedCents =
        sale.amountReceived !== undefined && sale.amountReceived !== null
          ? reaisToCents(sale.amountReceived)
          : null;
      const changeCents =
        sale.change !== undefined && sale.change !== null
          ? reaisToCents(sale.change)
          : null;

      await tx.insert(sales).values({
        id: sale.id,
        soldAt,
        subtotalCents,
        discountPercent: discountPercent.toFixed(2),
        discountCents,
        totalCents,
        paymentMethod: sale.paymentMethod,
        amountReceivedCents,
        changeCents,
        status: 'completed',
        idempotencyKey: null,
        createdAt: soldAt,
      });

      await tx.insert(saleItems).values(
        sale.items.map((line, idx) => {
          const unitPriceCents = reaisToCents(line.unitPrice);
          const lineTotalCents = unitPriceCents * line.qty;
          const resolvedProductId =
            line.productId && knownProductIds.has(line.productId)
              ? line.productId
              : null;

          return {
            id: makeId(`impitem_${idx}`),
            saleId: sale.id,
            productId: resolvedProductId,
            productName: line.name,
            qty: line.qty,
            unitPriceCents,
            lineTotalCents,
          };
        })
      );

      await tx.insert(payments).values({
        id: makeId('imppay'),
        saleId: sale.id,
        method: sale.paymentMethod,
        amountCents: totalCents,
        amountReceivedCents,
        changeCents,
        paidAt: soldAt,
      });

      importedSalesCount += 1;
    }

    // 4. Import theme setting if present
    if (input.theme === 'light' || input.theme === 'dark') {
      await tx
        .insert(appSettings)
        .values({
          key: 'theme',
          value: input.theme,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: {
            value: input.theme,
            updatedAt: now,
          },
        });
    }

    const statusPayload: LegacyImportStatus = {
      completed: true,
      importedAt: now.toISOString(),
      importedProductsCount,
      importedSalesCount,
      themeImported: input.theme ?? null,
    };

    await tx
      .insert(appSettings)
      .values({
        key: LEGACY_IMPORT_SETTING_KEY,
        value: statusPayload,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: statusPayload,
          updatedAt: now,
        },
      });

    return statusPayload;
  });
}

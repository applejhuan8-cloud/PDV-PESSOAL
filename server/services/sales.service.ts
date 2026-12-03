import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import { cashSessions, payments, products, saleItems, sales, stockMovements } from '../db/schema';
import { AppError } from '../utils/errors';
import { calculateDiscountCents, centsToReais } from '../utils/money';
import { makeId } from './categories.service';

export interface SaleItemDTO {
  id: string;
  productId: string | null;
  name: string;
  qty: number;
  unitPriceCents: number;
  unitPrice: number;
  lineTotalCents: number;
  lineTotal: number;
}

export interface PaymentDTO {
  id: string;
  method: string;
  amountCents: number;
  amount: number;
  amountReceivedCents: number | null;
  amountReceived: number | null;
  changeCents: number | null;
  change: number | null;
  paidAt: string;
}

export interface SaleDTO {
  id: string;
  timestamp: string;
  soldAt: string;
  items: SaleItemDTO[];
  payments: PaymentDTO[];
  paymentMethod: string;
  subtotalCents: number;
  subtotal: number;
  discountPercent: number;
  discountCents: number;
  totalCents: number;
  total: number;
  amountReceivedCents: number | null;
  amountReceived?: number;
  changeCents: number | null;
  change?: number;
  cashSessionId: string | null;
  status: string;
}

async function hydrateSales(
  ctx: DatabaseContext,
  saleRows: (typeof sales.$inferSelect)[]
): Promise<SaleDTO[]> {
  if (saleRows.length === 0) return [];

  const saleIds = saleRows.map((s) => s.id);
  const [itemRows, paymentRows] = await Promise.all([
    ctx.db.select().from(saleItems).where(inArray(saleItems.saleId, saleIds)),
    ctx.db.select().from(payments).where(inArray(payments.saleId, saleIds)),
  ]);

  const itemsBySale = new Map<string, SaleItemDTO[]>();
  for (const row of itemRows) {
    const list = itemsBySale.get(row.saleId) ?? [];
    list.push({
      id: row.id,
      productId: row.productId,
      name: row.productName,
      qty: row.qty,
      unitPriceCents: row.unitPriceCents,
      unitPrice: centsToReais(row.unitPriceCents),
      lineTotalCents: row.lineTotalCents,
      lineTotal: centsToReais(row.lineTotalCents),
    });
    itemsBySale.set(row.saleId, list);
  }

  const paymentsBySale = new Map<string, PaymentDTO[]>();
  for (const row of paymentRows) {
    const list = paymentsBySale.get(row.saleId) ?? [];
    list.push({
      id: row.id,
      method: row.method,
      amountCents: row.amountCents,
      amount: centsToReais(row.amountCents),
      amountReceivedCents: row.amountReceivedCents,
      amountReceived:
        row.amountReceivedCents !== null ? centsToReais(row.amountReceivedCents) : null,
      changeCents: row.changeCents,
      change: row.changeCents !== null ? centsToReais(row.changeCents) : null,
      paidAt: row.paidAt.toISOString(),
    });
    paymentsBySale.set(row.saleId, list);
  }

  return saleRows.map((sale) => ({
    id: sale.id,
    timestamp: sale.soldAt.toISOString(),
    soldAt: sale.soldAt.toISOString(),
    items: itemsBySale.get(sale.id) ?? [],
    payments: paymentsBySale.get(sale.id) ?? [],
    paymentMethod: sale.paymentMethod,
    subtotalCents: sale.subtotalCents,
    subtotal: centsToReais(sale.subtotalCents),
    discountPercent: Number(sale.discountPercent),
    discountCents: sale.discountCents,
    totalCents: sale.totalCents,
    total: centsToReais(sale.totalCents),
    amountReceivedCents: sale.amountReceivedCents,
    amountReceived:
      sale.amountReceivedCents !== null ? centsToReais(sale.amountReceivedCents) : undefined,
    changeCents: sale.changeCents,
    change: sale.changeCents !== null ? centsToReais(sale.changeCents) : undefined,
    cashSessionId: sale.cashSessionId ?? null,
    status: sale.status,
  }));
}

export async function listSales(
  ctx: DatabaseContext,
  options: { date?: string } = {}
): Promise<SaleDTO[]> {
  const conditions = [];
  if (options.date && /^\d{4}-\d{2}-\d{2}$/.test(options.date)) {
    const start = new Date(`${options.date}T00:00:00.000Z`);
    const end = new Date(`${options.date}T23:59:59.999Z`);
    // Broaden window slightly by timezone offset if filtering by local date, or let caller filter;
    // using +/-14h ensures any timezone local date matches cleanly if needed, or exact range:
    start.setUTCHours(start.getUTCHours() - 14);
    end.setUTCHours(end.getUTCHours() + 14);
    conditions.push(gte(sales.soldAt, start));
    conditions.push(lte(sales.soldAt, end));
  }

  const rows = await ctx.db
    .select()
    .from(sales)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(sales.soldAt));

  return hydrateSales(ctx, rows);
}

export async function getSaleById(ctx: DatabaseContext, id: string): Promise<SaleDTO> {
  const rows = await ctx.db.select().from(sales).where(eq(sales.id, id)).limit(1);
  if (rows.length === 0) {
    throw new AppError(404, 'SALE_NOT_FOUND', 'Venda não encontrada.');
  }
  const hydrated = await hydrateSales(ctx, rows);
  return hydrated[0];
}

export async function createSale(
  ctx: DatabaseContext,
  input: {
    id?: string;
    items: { productId: string; qty: number }[];
    discountPercent: number;
    paymentMethod: 'Dinheiro' | 'Pix' | 'Cartão Débito' | 'Cartão Crédito';
    amountReceivedCents?: number | null;
    idempotencyKey?: string | null;
  }
): Promise<{ sale: SaleDTO; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(sales)
      .where(eq(sales.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const hydrated = await hydrateSales(ctx, existing);
      return { sale: hydrated[0], deduplicated: true };
    }
  }

  // Merge duplicate productIds in items array safely
  const mergedItemsMap = new Map<string, number>();
  for (const item of input.items) {
    mergedItemsMap.set(item.productId, (mergedItemsMap.get(item.productId) ?? 0) + item.qty);
  }
  const mergedItems = Array.from(mergedItemsMap.entries()).map(([productId, qty]) => ({
    productId,
    qty,
  }));

  const createdSaleId = await ctx.db.transaction(async (tx) => {
    const now = new Date();
    const saleId = input.id ?? makeId('venda');

    const openSessionRows = await tx
      .select({ id: cashSessions.id })
      .from(cashSessions)
      .where(eq(cashSessions.status, 'open'))
      .limit(1);
    const activeCashSessionId = openSessionRows[0]?.id ?? null;

    let subtotalCents = 0;
    const preparedItems: {
      id: string;
      productId: string;
      productName: string;
      qty: number;
      unitPriceCents: number;
      unitCostCents: number | null;
      lineTotalCents: number;
      previousStock: number;
      newStock: number;
    }[] = [];

    for (const item of mergedItems) {
      const prodRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, item.productId))
        .limit(1);

      if (prodRows.length === 0) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', `Produto "${item.productId}" não encontrado.`);
      }

      const product = prodRows[0];
      if (!product.active) {
        throw new AppError(400, 'PRODUCT_INACTIVE', `Produto "${product.name}" está inativo.`);
      }

      if (product.stock < item.qty) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Estoque insuficiente para "${product.name}". Disponível: ${product.stock}, solicitado: ${item.qty}.`
        );
      }

      const updatedStockRows = await tx
        .update(products)
        .set({
          stock: sql`${products.stock} - ${item.qty}`,
          updatedAt: now,
        })
        .where(and(eq(products.id, product.id), gte(products.stock, item.qty)))
        .returning({ newStock: products.stock });

      if (updatedStockRows.length === 0) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Estoque insuficiente para "${product.name}".`
        );
      }

      const newStock = updatedStockRows[0].newStock;
      const lineTotalCents = product.salePriceCents * item.qty;
      subtotalCents += lineTotalCents;

      preparedItems.push({
        id: makeId('item'),
        productId: product.id,
        productName: product.name,
        qty: item.qty,
        unitPriceCents: product.salePriceCents,
        unitCostCents: product.costPriceCents ?? null,
        lineTotalCents,
        previousStock: product.stock,
        newStock,
      });
    }

    const discountPercentRounded = Math.round(input.discountPercent * 100) / 100;
    const discountCents = calculateDiscountCents(subtotalCents, discountPercentRounded);
    const totalCents = Math.max(0, subtotalCents - discountCents);

    let amountReceivedCents: number | null = null;
    let changeCents: number | null = null;

    if (input.paymentMethod === 'Dinheiro') {
      const received = input.amountReceivedCents ?? totalCents;
      if (received < totalCents) {
        throw new AppError(
          400,
          'INSUFFICIENT_PAYMENT',
          'Valor recebido em dinheiro é menor que o total da venda.'
        );
      }
      amountReceivedCents = received;
      changeCents = received - totalCents;
    }

    await tx.insert(sales).values({
      id: saleId,
      soldAt: now,
      subtotalCents,
      discountPercent: discountPercentRounded.toFixed(2),
      discountCents,
      totalCents,
      paymentMethod: input.paymentMethod,
      amountReceivedCents,
      changeCents,
      status: 'completed',
      cashSessionId: activeCashSessionId,
      idempotencyKey: input.idempotencyKey ?? null,
      createdAt: now,
    });

    await tx.insert(saleItems).values(
      preparedItems.map((item) => ({
        id: item.id,
        saleId,
        productId: item.productId,
        productName: item.productName,
        qty: item.qty,
        unitPriceCents: item.unitPriceCents,
        unitCostCents: item.unitCostCents,
        lineTotalCents: item.lineTotalCents,
      }))
    );

    await tx.insert(payments).values({
      id: makeId('pay'),
      saleId,
      method: input.paymentMethod,
      amountCents: totalCents,
      amountReceivedCents,
      changeCents,
      paidAt: now,
    });

    await tx.insert(stockMovements).values(
      preparedItems.map((item) => ({
        id: makeId('mov'),
        productId: item.productId,
        movementType: 'sale',
        qtyDelta: -item.qty,
        previousStock: item.previousStock,
        newStock: item.newStock,
        referenceType: 'sale',
        referenceId: saleId,
        note: `Venda ${saleId}`,
        createdAt: now,
      }))
    );

    return saleId;
  });

  const sale = await getSaleById(ctx, createdSaleId);
  return { sale, deduplicated: false };
}

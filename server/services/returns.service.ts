import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  accountsPayable,
  payablePayments,
  products,
  purchaseItems,
  purchaseReturnItems,
  purchaseReturns,
  purchases,
  stockMovements,
  suppliers,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';

export interface PurchaseReturnItemDTO {
  id: string;
  returnId: string;
  purchaseItemId: string;
  productId: string;
  productName: string;
  qty: number;
  unitCostCents: number;
  unitCost: number;
  lineTotalCents: number;
  lineTotal: number;
}

export interface PurchaseReturnDTO {
  id: string;
  purchaseId: string;
  purchaseDocumentNumber: string;
  supplierId: string;
  supplierName: string;
  returnDate: string;
  reason: string;
  returnType: string;
  totalCents: number;
  total: number;
  financialSettlement: string;
  financialAppliedCents: number;
  financialApplied: number;
  supplierCreditCents: number;
  supplierCredit: number;
  items: PurchaseReturnItemDTO[];
  createdAt: string;
}

async function hydrateReturns(
  ctx: DatabaseContext,
  rows: {
    ret: typeof purchaseReturns.$inferSelect;
    supplierName: string | null;
    documentNumber: string | null;
  }[]
): Promise<PurchaseReturnDTO[]> {
  if (rows.length === 0) return [];

  const returnIds = rows.map((r) => r.ret.id);
  const itemRows = await ctx.db
    .select()
    .from(purchaseReturnItems)
    .where(inArray(purchaseReturnItems.returnId, returnIds));

  const itemsByReturn = new Map<string, PurchaseReturnItemDTO[]>();
  for (const it of itemRows) {
    const list = itemsByReturn.get(it.returnId) ?? [];
    list.push({
      id: it.id,
      returnId: it.returnId,
      purchaseItemId: it.purchaseItemId,
      productId: it.productId,
      productName: it.productName,
      qty: it.qty,
      unitCostCents: it.unitCostCents,
      unitCost: centsToReais(it.unitCostCents),
      lineTotalCents: it.lineTotalCents,
      lineTotal: centsToReais(it.lineTotalCents),
    });
    itemsByReturn.set(it.returnId, list);
  }

  return rows.map(({ ret, supplierName, documentNumber }) => ({
    id: ret.id,
    purchaseId: ret.purchaseId,
    purchaseDocumentNumber: documentNumber ?? '',
    supplierId: ret.supplierId,
    supplierName: supplierName ?? 'Fornecedor',
    returnDate: ret.returnDate.toISOString(),
    reason: ret.reason,
    returnType: ret.returnType,
    totalCents: ret.totalCents,
    total: centsToReais(ret.totalCents),
    financialSettlement: ret.financialSettlement,
    financialAppliedCents: ret.financialAppliedCents,
    financialApplied: centsToReais(ret.financialAppliedCents),
    supplierCreditCents: ret.supplierCreditCents,
    supplierCredit: centsToReais(ret.supplierCreditCents),
    items: itemsByReturn.get(ret.id) ?? [],
    createdAt: ret.createdAt.toISOString(),
  }));
}

export async function listPurchaseReturns(
  ctx: DatabaseContext,
  options: { purchaseId?: string; supplierId?: string } = {}
): Promise<PurchaseReturnDTO[]> {
  const conditions = [];
  if (options.purchaseId) {
    conditions.push(eq(purchaseReturns.purchaseId, options.purchaseId));
  }
  if (options.supplierId) {
    conditions.push(eq(purchaseReturns.supplierId, options.supplierId));
  }

  const rows = await ctx.db
    .select({
      ret: purchaseReturns,
      supplierName: suppliers.name,
      documentNumber: purchases.documentNumber,
    })
    .from(purchaseReturns)
    .leftJoin(suppliers, eq(purchaseReturns.supplierId, suppliers.id))
    .leftJoin(purchases, eq(purchaseReturns.purchaseId, purchases.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(purchaseReturns.returnDate), desc(purchaseReturns.createdAt));

  return hydrateReturns(ctx, rows);
}

export async function getPurchaseReturnById(
  ctx: DatabaseContext,
  id: string
): Promise<PurchaseReturnDTO> {
  const rows = await ctx.db
    .select({
      ret: purchaseReturns,
      supplierName: suppliers.name,
      documentNumber: purchases.documentNumber,
    })
    .from(purchaseReturns)
    .leftJoin(suppliers, eq(purchaseReturns.supplierId, suppliers.id))
    .leftJoin(purchases, eq(purchaseReturns.purchaseId, purchases.id))
    .where(eq(purchaseReturns.id, id))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(404, 'RETURN_NOT_FOUND', 'Devolução ao fornecedor não encontrada.');
  }

  const hydrated = await hydrateReturns(ctx, rows);
  return hydrated[0];
}

export async function createPurchaseReturn(
  ctx: DatabaseContext,
  purchaseId: string,
  input: {
    reason: string;
    items: { purchaseItemId: string; qty: number }[];
    financialSettlement?: 'payable_deduction' | 'supplier_credit' | 'refund_received';
    idempotencyKey?: string | null;
  }
): Promise<{ purchaseReturn: PurchaseReturnDTO; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select({ id: purchaseReturns.id })
      .from(purchaseReturns)
      .where(eq(purchaseReturns.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const purchaseReturn = await getPurchaseReturnById(ctx, existing[0].id);
      return { purchaseReturn, deduplicated: true };
    }
  }

  // Merge duplicate purchaseItemId entries if provided
  const mergedMap = new Map<string, number>();
  for (const item of input.items) {
    mergedMap.set(item.purchaseItemId, (mergedMap.get(item.purchaseItemId) ?? 0) + item.qty);
  }
  const mergedItems = Array.from(mergedMap.entries()).map(([purchaseItemId, qty]) => ({
    purchaseItemId,
    qty,
  }));

  const createdReturnId = await ctx.db.transaction(async (tx) => {
    const purRows = await tx
      .select()
      .from(purchases)
      .where(eq(purchases.id, purchaseId))
      .limit(1);

    if (purRows.length === 0) {
      throw new AppError(404, 'PURCHASE_NOT_FOUND', 'Compra original não encontrada.');
    }

    const purchase = purRows[0];
    if (purchase.status !== 'received') {
      throw new AppError(
        409,
        'PURCHASE_NOT_RECEIVED',
        'Somente compras já recebidas podem registrar devoluções ao fornecedor.'
      );
    }

    const pItems = await tx
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchaseId));

    const pItemMap = new Map(pItems.map((it) => [it.id, it]));
    const now = new Date();
    const returnId = makeId('pret');

    let returnTotalCents = 0;
    const preparedReturnItems: {
      id: string;
      purchaseItemId: string;
      productId: string;
      productName: string;
      qty: number;
      unitCostCents: number;
      lineTotalCents: number;
      previousReturnedQty: number;
      originalQty: number;
    }[] = [];

    for (const reqItem of mergedItems) {
      const pItem = pItemMap.get(reqItem.purchaseItemId);
      if (!pItem) {
        throw new AppError(
          404,
          'PURCHASE_ITEM_NOT_FOUND',
          `Item "${reqItem.purchaseItemId}" não pertence a esta compra.`
        );
      }

      const availableToReturn = pItem.qty - pItem.returnedQty;
      if (reqItem.qty > availableToReturn) {
        throw new AppError(
          409,
          'RETURN_QTY_EXCEEDS_AVAILABLE',
          `Quantidade de devolução para "${pItem.productName}" (${reqItem.qty}) excede o saldo disponível para devolução (${availableToReturn}).`
        );
      }

      const unitCostCents = Math.round(pItem.lineTotalCents / pItem.qty);
      const lineTotalCents =
        reqItem.qty === availableToReturn && pItem.returnedQty === 0
          ? pItem.lineTotalCents
          : Math.round((pItem.lineTotalCents * reqItem.qty) / pItem.qty);

      returnTotalCents += lineTotalCents;

      preparedReturnItems.push({
        id: makeId('preti'),
        purchaseItemId: pItem.id,
        productId: pItem.productId,
        productName: pItem.productName,
        qty: reqItem.qty,
        unitCostCents,
        lineTotalCents,
        previousReturnedQty: pItem.returnedQty,
        originalQty: pItem.qty,
      });
    }

    // Determine whether all purchase items are now 100% returned
    const updatedReturnedMap = new Map<string, number>();
    for (const prep of preparedReturnItems) {
      updatedReturnedMap.set(
        prep.purchaseItemId,
        prep.previousReturnedQty + prep.qty
      );
    }
    const isTotalReturn = pItems.every((it) => {
      const nextReturned = updatedReturnedMap.get(it.id) ?? it.returnedQty;
      return nextReturned === it.qty;
    });
    const returnType = isTotalReturn ? 'total' : 'partial';

    // Update stock atomically & record supplier_return movements
    for (const prep of preparedReturnItems) {
      const prodRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, prep.productId))
        .limit(1);

      if (prodRows.length === 0) {
        throw new AppError(
          404,
          'PRODUCT_NOT_FOUND',
          `Produto "${prep.productName}" não encontrado no estoque.`
        );
      }

      const prod = prodRows[0];
      if (prod.stock < prep.qty) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Estoque atual insuficiente para devolver "${prod.name}". Disponível: ${prod.stock}, solicitado: ${prep.qty}.`
        );
      }

      const updatedProdRows = await tx
        .update(products)
        .set({
          stock: sql`${products.stock} - ${prep.qty}`,
          updatedAt: now,
        })
        .where(and(eq(products.id, prod.id), gte(products.stock, prep.qty)))
        .returning({ newStock: products.stock });

      if (updatedProdRows.length === 0) {
        throw new AppError(
          409,
          'INSUFFICIENT_STOCK',
          `Estoque insuficiente para devolver "${prod.name}".`
        );
      }

      await tx
        .update(purchaseItems)
        .set({
          returnedQty: prep.previousReturnedQty + prep.qty,
        })
        .where(eq(purchaseItems.id, prep.purchaseItemId));

      await tx.insert(stockMovements).values({
        id: makeId('mov'),
        productId: prod.id,
        movementType: 'supplier_return',
        qtyDelta: -prep.qty,
        previousStock: prod.stock,
        newStock: updatedProdRows[0].newStock,
        referenceType: 'purchase_return',
        referenceId: returnId,
        note: `Devolução ao fornecedor (${purchase.documentNumber || purchaseId}): ${input.reason.trim()}`,
        createdAt: now,
      });
    }

    // Reconcile financial impact with open Accounts Payable for this purchase
    const settlement = input.financialSettlement ?? 'payable_deduction';
    let financialAppliedCents = 0;
    let supplierCreditCents = 0;

    if (settlement === 'payable_deduction' && returnTotalCents > 0) {
      const linkedPayables = await tx
        .select()
        .from(accountsPayable)
        .where(eq(accountsPayable.purchaseId, purchaseId))
        .orderBy(desc(accountsPayable.installmentNumber));

      let remainingCreditToApply = returnTotalCents;

      for (const ap of linkedPayables) {
        if (remainingCreditToApply <= 0) break;
        if (ap.status === 'cancelled' || ap.status === 'paid') continue;

        const openCents = Math.max(
          0,
          ap.originalAmountCents - ap.paidAmountCents - ap.creditedAmountCents
        );
        if (openCents <= 0) continue;

        const deduct = Math.min(remainingCreditToApply, openCents);
        const nextCredited = ap.creditedAmountCents + deduct;
        const nextRemaining =
          ap.originalAmountCents - ap.paidAmountCents - nextCredited;
        const nextStatus =
          nextRemaining === 0 ? 'paid' : ap.paidAmountCents > 0 ? 'partial' : 'pending';

        await tx
          .update(accountsPayable)
          .set({
            creditedAmountCents: nextCredited,
            status: nextStatus,
            paidAt: nextStatus === 'paid' && !ap.paidAt ? now : ap.paidAt,
            updatedAt: now,
          })
          .where(eq(accountsPayable.id, ap.id));

        await tx.insert(payablePayments).values({
          id: makeId('apay'),
          payableId: ap.id,
          paymentDate: now,
          method: 'Abatimento Devolução',
          amountCents: deduct,
          entryType: 'return_credit',
          referenceType: 'purchase_return',
          referenceId: returnId,
          note: `Abatimento por devolução (${returnId}): ${input.reason.trim()}`,
          createdAt: now,
        });

        financialAppliedCents += deduct;
        remainingCreditToApply -= deduct;
      }

      supplierCreditCents = remainingCreditToApply;
    } else {
      supplierCreditCents = returnTotalCents;
    }

    await tx.insert(purchaseReturns).values({
      id: returnId,
      purchaseId,
      supplierId: purchase.supplierId,
      returnDate: now,
      reason: input.reason.trim(),
      returnType,
      totalCents: returnTotalCents,
      financialSettlement: settlement,
      financialAppliedCents,
      supplierCreditCents,
      idempotencyKey: input.idempotencyKey ?? null,
      createdAt: now,
    });

    await tx.insert(purchaseReturnItems).values(
      preparedReturnItems.map((prep) => ({
        id: prep.id,
        returnId,
        purchaseItemId: prep.purchaseItemId,
        productId: prep.productId,
        productName: prep.productName,
        qty: prep.qty,
        unitCostCents: prep.unitCostCents,
        lineTotalCents: prep.lineTotalCents,
      }))
    );

    return returnId;
  });

  const purchaseReturn = await getPurchaseReturnById(ctx, createdReturnId);
  return { purchaseReturn, deduplicated: false };
}

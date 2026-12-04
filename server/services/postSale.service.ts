import { desc, eq, inArray, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  cashMovements,
  cashSessions,
  customerReceivablePayments,
  customerReceivableReversals,
  customerReceivables,
  products,
  saleCancellations,
  saleItemKitComponents,
  saleItems,
  saleReturnItems,
  saleReturns,
  sales,
  stockMovements,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';
import { isPgUniqueViolation } from './cash.service';
import { adjustCustomerStoreCreditInTx } from './customers.service';
import {
  adjustCommissionForReturnInTx,
  cancelCommissionForSaleInTx,
} from './goalsCommissions.service';
import { recordAuditLog, resolveOperatorWithPermission } from './operators.service';
import { createSaleInTx, getSaleById, type SaleDTO } from './sales.service';

export interface SaleReturnItemDTO {
  id: string;
  returnId: string;
  saleItemId: string;
  productId: string | null;
  productName: string;
  qty: number;
  unitPriceCents: number;
  unitPrice: number;
  lineTotalCents: number;
  lineTotal: number;
  restock: boolean;
  destination: string;
}

export interface SaleReturnDTO {
  id: string;
  saleId: string;
  saleNumber: number | null;
  customerId: string | null;
  customerName: string | null;
  returnType: string;
  reason: string;
  responsible: string;
  operatorId: string | null;
  refundMethod: string;
  totalReturnedCents: number;
  totalReturned: number;
  refundAmountCents: number;
  refundAmount: number;
  storeCreditCents: number;
  storeCredit: number;
  exchangeSaleId: string | null;
  exchangeDifferenceCents: number;
  exchangeDifference: number;
  cashSessionId: string | null;
  items: SaleReturnItemDTO[];
  createdAt: string;
}

export interface SaleCancellationDTO {
  id: string;
  saleId: string;
  reason: string;
  operatorId: string | null;
  operatorName: string;
  refundMethod: string;
  refundAmountCents: number;
  refundAmount: number;
  restocked: boolean;
  cashSessionId: string | null;
  createdAt: string;
}

async function hydrateSaleReturns(
  ctx: DatabaseContext,
  returnRows: (typeof saleReturns.$inferSelect)[]
): Promise<SaleReturnDTO[]> {
  if (returnRows.length === 0) return [];
  const returnIds = returnRows.map((r) => r.id);
  const saleIds = Array.from(new Set(returnRows.map((r) => r.saleId)));

  const [itemRows, saleRows] = await Promise.all([
    ctx.db
      .select()
      .from(saleReturnItems)
      .where(inArray(saleReturnItems.returnId, returnIds)),
    ctx.db
      .select({
        id: sales.id,
        saleNumber: sales.saleNumber,
        customerName: sales.customerName,
      })
      .from(sales)
      .where(inArray(sales.id, saleIds)),
  ]);

  const saleMap = new Map(saleRows.map((s) => [s.id, s]));
  const itemsByReturn = new Map<string, SaleReturnItemDTO[]>();
  for (const it of itemRows) {
    const list = itemsByReturn.get(it.returnId) ?? [];
    list.push({
      id: it.id,
      returnId: it.returnId,
      saleItemId: it.saleItemId,
      productId: it.productId,
      productName: it.productName,
      qty: it.qty,
      unitPriceCents: it.unitPriceCents,
      unitPrice: centsToReais(it.unitPriceCents),
      lineTotalCents: it.lineTotalCents,
      lineTotal: centsToReais(it.lineTotalCents),
      restock: it.restock,
      destination: it.destination ?? (it.restock ? 'restock' : 'loss'),
    });
    itemsByReturn.set(it.returnId, list);
  }

  return returnRows.map((ret) => {
    const s = saleMap.get(ret.saleId);
    return {
      id: ret.id,
      saleId: ret.saleId,
      saleNumber: s?.saleNumber ?? null,
      customerId: ret.customerId,
      customerName: s?.customerName ?? null,
      returnType: ret.returnType,
      reason: ret.reason,
      responsible: ret.responsible,
      operatorId: ret.operatorId,
      refundMethod: ret.refundMethod,
      totalReturnedCents: ret.totalReturnedCents,
      totalReturned: centsToReais(ret.totalReturnedCents),
      refundAmountCents: ret.refundAmountCents,
      refundAmount: centsToReais(ret.refundAmountCents),
      storeCreditCents: ret.storeCreditCents,
      storeCredit: centsToReais(ret.storeCreditCents),
      exchangeSaleId: ret.exchangeSaleId,
      exchangeDifferenceCents: ret.exchangeDifferenceCents,
      exchangeDifference: centsToReais(ret.exchangeDifferenceCents),
      cashSessionId: ret.cashSessionId,
      items: itemsByReturn.get(ret.id) ?? [],
      createdAt: ret.createdAt.toISOString(),
    };
  });
}

export async function listSaleReturns(
  ctx: DatabaseContext,
  options: { saleId?: string } = {}
): Promise<SaleReturnDTO[]> {
  const rows = await ctx.db
    .select()
    .from(saleReturns)
    .where(options.saleId ? eq(saleReturns.saleId, options.saleId) : undefined)
    .orderBy(desc(saleReturns.createdAt));

  return hydrateSaleReturns(ctx, rows);
}

async function restockSaleItemInTx(
  tx: DatabaseContext['db'],
  item: typeof saleItems.$inferSelect,
  qtyToRestock: number,
  note: string,
  referenceType: string,
  referenceId: string,
  now: Date
): Promise<void> {
  if (item.isKit) {
    const kitComps = await tx
      .select()
      .from(saleItemKitComponents)
      .where(eq(saleItemKitComponents.saleItemId, item.id));

    for (const kc of kitComps) {
      if (!kc.componentProductId) continue;
      const restoreQty = kc.qtyPerKit * qtyToRestock;
      const updated = await tx
        .update(products)
        .set({
          stock: sql`${products.stock} + ${restoreQty}`,
          updatedAt: now,
        })
        .where(eq(products.id, kc.componentProductId))
        .returning({ newStock: products.stock });

      if (updated.length > 0) {
        const newStock = updated[0].newStock;
        await tx.insert(stockMovements).values({
          id: makeId('mov'),
          productId: kc.componentProductId,
          movementType: 'sale_return',
          qtyDelta: restoreQty,
          previousStock: newStock - restoreQty,
          newStock,
          referenceType,
          referenceId,
          note: `${note} (Kit: ${item.productName})`,
          createdAt: now,
        });
      }
    }
    return;
  }

  if (!item.productId) return;
  const updated = await tx
    .update(products)
    .set({
      stock: sql`${products.stock} + ${qtyToRestock}`,
      updatedAt: now,
    })
    .where(eq(products.id, item.productId))
    .returning({ newStock: products.stock });

  if (updated.length > 0) {
    const newStock = updated[0].newStock;
    await tx.insert(stockMovements).values({
      id: makeId('mov'),
      productId: item.productId,
      movementType: 'sale_return',
      qtyDelta: qtyToRestock,
      previousStock: newStock - qtyToRestock,
      newStock,
      referenceType,
      referenceId,
      note,
      createdAt: now,
    });
  }
}

export async function createSaleReturnOrExchange(
  ctx: DatabaseContext,
  saleId: string,
  input: {
    returnType: 'partial' | 'total' | 'exchange';
    reason: string;
    responsible: string;
    operatorId?: string | null;
    refundMethod: 'cash' | 'pix' | 'debit' | 'credit_reversal' | 'store_credit' | 'none';
    restock?: boolean;
    items: {
      saleItemId: string;
      qty: number;
      restock?: boolean;
      destination?: 'restock' | 'damage' | 'loss' | 'other';
    }[];
    exchangeItems?: { productId: string; qty: number }[];
    exchangePaymentMethod?:
      | 'Dinheiro'
      | 'Pix'
      | 'Cartão Débito'
      | 'Cartão Crédito'
      | 'Crediário'
      | 'Crédito Cliente';
    exchangeAmountReceivedCents?: number | null;
    idempotencyKey?: string | null;
  }
): Promise<{
  saleReturn: SaleReturnDTO;
  sale: SaleDTO;
  exchangeSale: SaleDTO | null;
  deduplicated: boolean;
}> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(saleReturns)
      .where(eq(saleReturns.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const [hydratedRet] = await hydrateSaleReturns(ctx, existing);
      const sale = await getSaleById(ctx, existing[0].saleId);
      const exchangeSale = existing[0].exchangeSaleId
        ? await getSaleById(ctx, existing[0].exchangeSaleId)
        : null;
      return {
        saleReturn: hydratedRet,
        sale,
        exchangeSale,
        deduplicated: true,
      };
    }
  }

  let createdReturnId = '';
  let createdExchangeSaleId: string | null = null;

  try {
    await ctx.db.transaction(async (tx) => {
      const operator = await resolveOperatorWithPermission(
        tx,
        input.operatorId,
        'canRefundSale'
      );

      await tx.execute(sql`SET LOCAL pdv.allow_sale_post_update = 'on'`);

      const saleRows = await tx
        .select()
        .from(sales)
        .where(eq(sales.id, saleId))
        .limit(1);

      if (saleRows.length === 0) {
        throw new AppError(404, 'SALE_NOT_FOUND', 'Venda não encontrada.');
      }

      const sale = saleRows[0];
      if (sale.status === 'cancelled') {
        throw new AppError(
          409,
          'SALE_ALREADY_CANCELLED',
          'Não é possível devolver itens de uma venda já cancelada.'
        );
      }

      const saleItemRows = await tx
        .select()
        .from(saleItems)
        .where(eq(saleItems.saleId, saleId));
      const saleItemMap = new Map(saleItemRows.map((i) => [i.id, i]));

      // Merge duplicate saleItemIds safely
      const mergedItemsMap = new Map<
        string,
        { qty: number; restock: boolean; destination: 'restock' | 'damage' | 'loss' | 'other' }
      >();
      for (const reqItem of input.items) {
        const prev = mergedItemsMap.get(reqItem.saleItemId);
        const dest: 'restock' | 'damage' | 'loss' | 'other' =
          reqItem.destination ??
          ((reqItem.restock ?? input.restock ?? true) ? 'restock' : 'loss');
        const effectiveRestock =
          dest === 'restock' ? (reqItem.restock ?? input.restock ?? true) : false;
        mergedItemsMap.set(reqItem.saleItemId, {
          qty: (prev?.qty ?? 0) + reqItem.qty,
          restock: effectiveRestock,
          destination: effectiveRestock ? 'restock' : dest === 'restock' ? 'loss' : dest,
        });
      }

      if (input.returnType === 'exchange' && (!input.exchangeItems || input.exchangeItems.length === 0)) {
        throw new AppError(
          400,
          'EXCHANGE_ITEMS_REQUIRED',
          'Selecione ao menos um produto novo para registrar a troca.'
        );
      }

      const now = new Date();
      const returnId = makeId('sret');
      createdReturnId = returnId;

      const openSessRows = await tx
        .select({ id: cashSessions.id })
        .from(cashSessions)
        .where(eq(cashSessions.status, 'open'))
        .limit(1);
      const activeCashSessionId = openSessRows[0]?.id ?? null;

      // Compute proportional paid value (accounting for discounts) and validate remaining qty
      const netRatio = sale.subtotalCents > 0 ? sale.totalCents / sale.subtotalCents : 1;
      const remainingRefundCapCents = Math.max(0, sale.totalCents - sale.returnedCents);

      let rawReturnedCents = 0;
      const preparedReturnItems: {
        saleItem: typeof saleItems.$inferSelect;
        qty: number;
        unitNetPriceCents: number;
        lineTotalCents: number;
        restock: boolean;
        destination: 'restock' | 'damage' | 'loss' | 'other';
      }[] = [];

      for (const [saleItemId, reqData] of mergedItemsMap.entries()) {
        const si = saleItemMap.get(saleItemId);
        if (!si) {
          throw new AppError(
            404,
            'SALE_ITEM_NOT_FOUND',
            `Item "${saleItemId}" não pertence à venda informada.`
          );
        }
        const remainingQty = si.qty - si.returnedQty;
        if (reqData.qty > remainingQty) {
          throw new AppError(
            409,
            'RETURN_QTY_EXCEEDED',
            `Quantidade devolvida de "${si.productName}" (${reqData.qty}) excede o saldo disponível (${remainingQty}).`
          );
        }

        const grossLineForQty = si.unitPriceCents * reqData.qty;
        const netLineForQty = Math.round(grossLineForQty * netRatio);
        rawReturnedCents += netLineForQty;

        preparedReturnItems.push({
          saleItem: si,
          qty: reqData.qty,
          unitNetPriceCents: Math.round(netLineForQty / reqData.qty),
          lineTotalCents: netLineForQty,
          restock: reqData.restock,
          destination: reqData.destination,
        });
      }

      const totalReturnedCents = Math.min(remainingRefundCapCents, rawReturnedCents);

      // Update sale_items.returned_qty & optionally restock
      for (const p of preparedReturnItems) {
        await tx
          .update(saleItems)
          .set({
            returnedQty: p.saleItem.returnedQty + p.qty,
          })
          .where(eq(saleItems.id, p.saleItem.id));

        if (p.restock) {
          await restockSaleItemInTx(
            tx,
            p.saleItem,
            p.qty,
            `Devolução venda #${sale.saleNumber ?? sale.id}`,
            'sale_return',
            returnId,
            now
          );
        }
      }

      // If exchange, create new exchange sale atomically
      let exchangeSaleTotalCents = 0;
      let exchangeDifferenceCents = 0;

      if (input.returnType === 'exchange' && input.exchangeItems && input.exchangeItems.length > 0) {
        const exchangeSaleId = await createSaleInTx(tx, {
          items: input.exchangeItems,
          discountPercent: 0,
          paymentMethod: input.exchangePaymentMethod ?? 'Dinheiro',
          amountReceivedCents: input.exchangeAmountReceivedCents ?? null,
          customerId: sale.customerId ?? null,
          operatorId: input.operatorId ?? null,
          applyPromotions: true,
          exchangeCreditAppliedCents: totalReturnedCents,
        });

        createdExchangeSaleId = exchangeSaleId;
        const [exSaleRow] = await tx
          .select({ totalCents: sales.totalCents })
          .from(sales)
          .where(eq(sales.id, exchangeSaleId))
          .limit(1);
        exchangeSaleTotalCents = exSaleRow?.totalCents ?? 0;
        exchangeDifferenceCents = exchangeSaleTotalCents - totalReturnedCents;
      }

      // Compute refund / store credit for any value not absorbed by an exchange
      const refundableAfterExchangeCents =
        input.returnType === 'exchange'
          ? Math.max(0, totalReturnedCents - exchangeSaleTotalCents)
          : totalReturnedCents;

      let refundAmountCents = 0;
      let storeCreditCents = 0;

      if (refundableAfterExchangeCents > 0 && input.refundMethod !== 'none') {
        if (input.refundMethod === 'store_credit') {
          if (!sale.customerId) {
            throw new AppError(
              400,
              'CUSTOMER_REQUIRED_FOR_STORE_CREDIT',
              'Para gerar crédito ao cliente, a venda precisa estar vinculada a um cliente cadastrado.'
            );
          }
          storeCreditCents = refundableAfterExchangeCents;
          await adjustCustomerStoreCreditInTx(tx, {
            customerId: sale.customerId,
            entryType: 'credit',
            amountCents: storeCreditCents,
            referenceType: 'sale_return',
            referenceId: returnId,
            note: `Crédito por devolução da venda #${sale.saleNumber ?? sale.id}`,
          });
        } else {
          refundAmountCents = refundableAfterExchangeCents;

          if (input.refundMethod === 'cash' && activeCashSessionId) {
            await tx.insert(cashMovements).values({
              id: makeId('cmov'),
              cashSessionId: activeCashSessionId,
              movementType: 'refund',
              direction: 'out',
              amountCents: refundAmountCents,
              description: `Estorno em dinheiro — Venda #${sale.saleNumber ?? sale.id}`,
              responsible: operator?.name ?? input.responsible.trim(),
              notes: input.reason.trim(),
              occurredAt: now,
              idempotencyKey: null,
              createdAt: now,
            });
          }
        }
      }

      await tx.insert(saleReturns).values({
        id: returnId,
        saleId,
        customerId: sale.customerId ?? null,
        returnType: input.returnType,
        reason: input.reason.trim(),
        responsible: operator?.name ?? input.responsible.trim(),
        operatorId: operator?.id ?? null,
        refundMethod: input.refundMethod,
        totalReturnedCents,
        refundAmountCents,
        storeCreditCents,
        exchangeSaleId: createdExchangeSaleId,
        exchangeDifferenceCents,
        cashSessionId: activeCashSessionId,
        idempotencyKey: input.idempotencyKey ?? null,
        createdAt: now,
      });

      await tx.insert(saleReturnItems).values(
        preparedReturnItems.map((p) => ({
          id: makeId('sri'),
          returnId,
          saleItemId: p.saleItem.id,
          productId: p.saleItem.productId,
          productName: p.saleItem.productName,
          qty: p.qty,
          unitPriceCents: p.unitNetPriceCents,
          lineTotalCents: p.lineTotalCents,
          restock: p.restock,
          destination: p.destination,
        }))
      );

      // Determine updated sale status
      const updatedItems = await tx
        .select()
        .from(saleItems)
        .where(eq(saleItems.saleId, saleId));
      const allReturned = updatedItems.every((i) => i.returnedQty >= i.qty);
      const nextReturnedCents = Math.min(
        sale.totalCents,
        sale.returnedCents + totalReturnedCents
      );

      await tx
        .update(sales)
        .set({
          returnedCents: nextReturnedCents,
          status: allReturned ? 'returned' : 'partially_returned',
        })
        .where(eq(sales.id, saleId));

      await adjustCommissionForReturnInTx(tx, {
        saleId,
        saleTotalCents: sale.totalCents,
        saleReturnedCents: nextReturnedCents,
      });

      await recordAuditLog(tx, {
        module: 'sales',
        action: `sale_${input.returnType}`,
        entityType: 'sale',
        entityId: saleId,
        operatorId: operator?.id ?? null,
        operatorName: operator?.name ?? input.responsible.trim(),
        summary: `Pós-venda (${input.returnType}) na venda #${sale.saleNumber ?? sale.id} — R$ ${centsToReais(totalReturnedCents).toFixed(2)}`,
        reason: input.reason.trim(),
        details: {
          returnId,
          returnType: input.returnType,
          refundMethod: input.refundMethod,
          refundAmountCents,
          storeCreditCents,
          exchangeSaleId: createdExchangeSaleId,
          exchangeDifferenceCents,
          reason: input.reason.trim(),
        },
      });
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isPgUniqueViolation(err) && input.idempotencyKey) {
      const existing = await ctx.db
        .select()
        .from(saleReturns)
        .where(eq(saleReturns.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (existing.length > 0) {
        const [hydratedRet] = await hydrateSaleReturns(ctx, existing);
        const sale = await getSaleById(ctx, existing[0].saleId);
        const exchangeSale = existing[0].exchangeSaleId
          ? await getSaleById(ctx, existing[0].exchangeSaleId)
          : null;
        return {
          saleReturn: hydratedRet,
          sale,
          exchangeSale,
          deduplicated: true,
        };
      }
    }
    throw err;
  }

  const rows = await ctx.db
    .select()
    .from(saleReturns)
    .where(eq(saleReturns.id, createdReturnId))
    .limit(1);
  const [hydratedRet] = await hydrateSaleReturns(ctx, rows);
  const sale = await getSaleById(ctx, saleId);
  const exchangeSale = createdExchangeSaleId
    ? await getSaleById(ctx, createdExchangeSaleId)
    : null;

  return {
    saleReturn: hydratedRet,
    sale,
    exchangeSale,
    deduplicated: false,
  };
}

export async function cancelSale(
  ctx: DatabaseContext,
  saleId: string,
  input: {
    reason: string;
    operatorId?: string | null;
    operatorName?: string;
    refundMethod?: 'cash' | 'pix' | 'debit' | 'credit_reversal' | 'store_credit' | 'none';
    restock?: boolean;
    idempotencyKey?: string | null;
  }
): Promise<{
  cancellation: SaleCancellationDTO;
  sale: SaleDTO;
  deduplicated: boolean;
}> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(saleCancellations)
      .where(eq(saleCancellations.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const c = existing[0];
      const sale = await getSaleById(ctx, c.saleId);
      return {
        cancellation: {
          id: c.id,
          saleId: c.saleId,
          reason: c.reason,
          operatorId: c.operatorId,
          operatorName: c.operatorName,
          refundMethod: c.refundMethod,
          refundAmountCents: c.refundAmountCents,
          refundAmount: centsToReais(c.refundAmountCents),
          restocked: c.restocked,
          cashSessionId: c.cashSessionId,
          createdAt: c.createdAt.toISOString(),
        },
        sale,
        deduplicated: true,
      };
    }
  }

  let cancellationId = '';

  try {
    await ctx.db.transaction(async (tx) => {
      const operator = await resolveOperatorWithPermission(
        tx,
        input.operatorId,
        'canCancelSale'
      );

      await tx.execute(sql`SET LOCAL pdv.allow_sale_post_update = 'on'`);

      const saleRows = await tx
        .select()
        .from(sales)
        .where(eq(sales.id, saleId))
        .limit(1);
      if (saleRows.length === 0) {
        throw new AppError(404, 'SALE_NOT_FOUND', 'Venda não encontrada.');
      }

      const sale = saleRows[0];
      if (sale.status === 'cancelled') {
        throw new AppError(
          409,
          'SALE_ALREADY_CANCELLED',
          'Esta venda já foi cancelada anteriormente.'
        );
      }

      const now = new Date();
      const opName =
        operator?.name ?? input.operatorName?.trim() ?? 'Operador Principal';
      const restock = input.restock ?? true;
      const refundMethod = input.refundMethod ?? 'cash';

      const openSessRows = await tx
        .select({ id: cashSessions.id })
        .from(cashSessions)
        .where(eq(cashSessions.status, 'open'))
        .limit(1);
      const activeCashSessionId = openSessRows[0]?.id ?? null;

      cancellationId = makeId('scan');
      const remainingValueCents = Math.max(0, sale.totalCents - sale.returnedCents);

      if (restock) {
        const items = await tx
          .select()
          .from(saleItems)
          .where(eq(saleItems.saleId, saleId));
        for (const item of items) {
          const remainingQty = Math.max(0, item.qty - item.returnedQty);
          if (remainingQty > 0) {
            await restockSaleItemInTx(
              tx,
              item,
              remainingQty,
              `Cancelamento venda #${sale.saleNumber ?? sale.id}`,
              'sale_cancellation',
              cancellationId,
              now
            );
          }
        }
      }

      // Cancel open customer receivables linked to this sale if paid via Crediário
      let eligibleRefundCents = remainingValueCents;
      if (sale.paymentMethod === 'Crediário') {
        const linkedReceivables = await tx
          .select()
          .from(customerReceivables)
          .where(eq(customerReceivables.saleId, saleId));
        const recIds = linkedReceivables.map((r) => r.id);

        let paidReceivablesPrincipalCents = 0;
        if (recIds.length > 0) {
          const [recPays, recRevs] = await Promise.all([
            tx
              .select()
              .from(customerReceivablePayments)
              .where(inArray(customerReceivablePayments.receivableId, recIds)),
            tx
              .select({ paymentId: customerReceivableReversals.paymentId })
              .from(customerReceivableReversals)
              .where(inArray(customerReceivableReversals.receivableId, recIds)),
          ]);
          const reversedIds = new Set(recRevs.map((rv) => rv.paymentId));
          paidReceivablesPrincipalCents = recPays
            .filter((p) => !reversedIds.has(p.id))
            .reduce(
              (acc, p) => acc + (p.principalCents > 0 ? p.principalCents : p.amountCents),
              0
            );
        }

        const totalPaidOnCrediario =
          (sale.downPaymentCents ?? 0) + paidReceivablesPrincipalCents;
        eligibleRefundCents = Math.min(remainingValueCents, totalPaidOnCrediario);

        await tx
          .update(customerReceivables)
          .set({ status: 'cancelled', updatedAt: now })
          .where(eq(customerReceivables.saleId, saleId));
      }

      let recordedRefundCents = 0;
      if (eligibleRefundCents > 0 && refundMethod !== 'none') {
        if (refundMethod === 'store_credit' || sale.paymentMethod === 'Crédito Cliente') {
          if (sale.customerId) {
            await adjustCustomerStoreCreditInTx(tx, {
              customerId: sale.customerId,
              entryType: 'credit',
              amountCents: eligibleRefundCents,
              referenceType: 'sale_cancellation',
              referenceId: cancellationId,
              note: `Estorno por cancelamento da venda #${sale.saleNumber ?? sale.id}`,
            });
          }
        } else {
          recordedRefundCents = eligibleRefundCents;
          if (refundMethod === 'cash' && activeCashSessionId) {
            await tx.insert(cashMovements).values({
              id: makeId('cmov'),
              cashSessionId: activeCashSessionId,
              movementType: 'refund',
              direction: 'out',
              amountCents: recordedRefundCents,
              description: `Estorno cancelamento venda #${sale.saleNumber ?? sale.id}`,
              responsible: opName,
              notes: input.reason.trim(),
              occurredAt: now,
              idempotencyKey: null,
              createdAt: now,
            });
          }
        }
      }

      await tx.insert(saleCancellations).values({
        id: cancellationId,
        saleId,
        reason: input.reason.trim(),
        operatorId: operator?.id ?? null,
        operatorName: opName,
        refundMethod,
        refundAmountCents: recordedRefundCents,
        restocked: restock,
        cashSessionId: activeCashSessionId,
        idempotencyKey: input.idempotencyKey ?? null,
        createdAt: now,
      });

      await tx
        .update(sales)
        .set({
          status: 'cancelled',
          cancelledAt: now,
          cancelReason: input.reason.trim(),
          cancelledBy: opName,
        })
        .where(eq(sales.id, saleId));

      await cancelCommissionForSaleInTx(tx, saleId, input.reason.trim());

      await recordAuditLog(tx, {
        module: 'sales',
        action: 'sale_cancelled',
        entityType: 'sale',
        entityId: saleId,
        operatorId: operator?.id ?? null,
        operatorName: opName,
        summary: `Cancelamento da venda #${sale.saleNumber ?? sale.id} — Motivo: ${input.reason.trim()}`,
        reason: input.reason.trim(),
        details: {
          cancellationId,
          refundMethod,
          refundAmountCents: recordedRefundCents,
          restocked: restock,
        },
      });
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isPgUniqueViolation(err) && input.idempotencyKey) {
      const existing = await ctx.db
        .select()
        .from(saleCancellations)
        .where(eq(saleCancellations.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (existing.length > 0) {
        const c = existing[0];
        const sale = await getSaleById(ctx, c.saleId);
        return {
          cancellation: {
            id: c.id,
            saleId: c.saleId,
            reason: c.reason,
            operatorId: c.operatorId,
            operatorName: c.operatorName,
            refundMethod: c.refundMethod,
            refundAmountCents: c.refundAmountCents,
            refundAmount: centsToReais(c.refundAmountCents),
            restocked: c.restocked,
            cashSessionId: c.cashSessionId,
            createdAt: c.createdAt.toISOString(),
          },
          sale,
          deduplicated: true,
        };
      }
    }
    throw err;
  }

  const rows = await ctx.db
    .select()
    .from(saleCancellations)
    .where(eq(saleCancellations.id, cancellationId))
    .limit(1);
  const c = rows[0];
  const sale = await getSaleById(ctx, saleId);

  return {
    cancellation: {
      id: c.id,
      saleId: c.saleId,
      reason: c.reason,
      operatorId: c.operatorId,
      operatorName: c.operatorName,
      refundMethod: c.refundMethod,
      refundAmountCents: c.refundAmountCents,
      refundAmount: centsToReais(c.refundAmountCents),
      restocked: c.restocked,
      cashSessionId: c.cashSessionId,
      createdAt: c.createdAt.toISOString(),
    },
    sale,
    deduplicated: false,
  };
}

import { sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { DatabaseContext } from '../db';
import {
  accountsPayable,
  appSettings,
  cashMovements,
  cashSessions,
  categories,
  financialEntries,
  payablePayments,
  payments,
  productPriceHistory,
  products,
  purchaseItems,
  purchaseReturnItems,
  purchaseReturns,
  purchases,
  saleItems,
  sales,
  stockMovements,
  suppliers,
} from '../db/schema';
import { AppError } from '../utils/errors';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  type backupFileSchema,
} from '../validation/schemas';

export type BackupPayload = z.infer<typeof backupFileSchema>;

export async function exportDatabaseBackup(ctx: DatabaseContext): Promise<BackupPayload> {
  const [
    catRows,
    prodRows,
    saleRows,
    saleItemRows,
    paymentRows,
    movementRows,
    priceHistoryRows,
    settingRows,
    supplierRows,
    purchaseRows,
    purchaseItemRows,
    payableRows,
    payablePaymentRows,
    returnRows,
    returnItemRows,
    cashSessionRows,
    cashMovementRows,
    financialEntryRows,
  ] = await Promise.all([
    ctx.db.select().from(categories),
    ctx.db.select().from(products),
    ctx.db.select().from(sales),
    ctx.db.select().from(saleItems),
    ctx.db.select().from(payments),
    ctx.db.select().from(stockMovements),
    ctx.db.select().from(productPriceHistory),
    ctx.db.select().from(appSettings),
    ctx.db.select().from(suppliers),
    ctx.db.select().from(purchases),
    ctx.db.select().from(purchaseItems),
    ctx.db.select().from(accountsPayable),
    ctx.db.select().from(payablePayments),
    ctx.db.select().from(purchaseReturns),
    ctx.db.select().from(purchaseReturnItems),
    ctx.db.select().from(cashSessions),
    ctx.db.select().from(cashMovements),
    ctx.db.select().from(financialEntries),
  ]);

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      categories: catRows.map((c) => ({
        id: c.id,
        name: c.name,
        active: c.active,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      })),
      products: prodRows.map((p) => ({
        id: p.id,
        name: p.name,
        barcode: p.barcode,
        sku: p.sku ?? null,
        description: p.description ?? null,
        categoryId: p.categoryId,
        salePriceCents: p.salePriceCents,
        costPriceCents: p.costPriceCents,
        stock: p.stock,
        minStock: p.minStock,
        unit: p.unit,
        active: p.active,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
      sales: saleRows.map((s) => ({
        id: s.id,
        soldAt: s.soldAt.toISOString(),
        subtotalCents: s.subtotalCents,
        discountPercent: s.discountPercent,
        discountCents: s.discountCents,
        totalCents: s.totalCents,
        paymentMethod: s.paymentMethod,
        amountReceivedCents: s.amountReceivedCents,
        changeCents: s.changeCents,
        status: s.status,
        cashSessionId: s.cashSessionId ?? null,
        idempotencyKey: s.idempotencyKey,
        createdAt: s.createdAt.toISOString(),
      })),
      saleItems: saleItemRows.map((si) => ({
        id: si.id,
        saleId: si.saleId,
        productId: si.productId,
        productName: si.productName,
        qty: si.qty,
        unitPriceCents: si.unitPriceCents,
        unitCostCents: si.unitCostCents ?? null,
        lineTotalCents: si.lineTotalCents,
      })),
      payments: paymentRows.map((pay) => ({
        id: pay.id,
        saleId: pay.saleId,
        method: pay.method,
        amountCents: pay.amountCents,
        amountReceivedCents: pay.amountReceivedCents,
        changeCents: pay.changeCents,
        paidAt: pay.paidAt.toISOString(),
      })),
      stockMovements: movementRows.map((m) => ({
        id: m.id,
        productId: m.productId,
        movementType: m.movementType,
        qtyDelta: m.qtyDelta,
        previousStock: m.previousStock,
        newStock: m.newStock,
        referenceType: m.referenceType,
        referenceId: m.referenceId,
        note: m.note,
        createdAt: m.createdAt.toISOString(),
      })),
      productPriceHistory: priceHistoryRows.map((ph) => ({
        id: ph.id,
        productId: ph.productId,
        changeType: ph.changeType,
        previousSalePriceCents: ph.previousSalePriceCents,
        newSalePriceCents: ph.newSalePriceCents,
        previousCostPriceCents: ph.previousCostPriceCents,
        newCostPriceCents: ph.newCostPriceCents,
        reason: ph.reason,
        createdAt: ph.createdAt.toISOString(),
      })),
      appSettings: settingRows.map((st) => ({
        key: st.key,
        value: st.value,
        updatedAt: st.updatedAt.toISOString(),
      })),
      suppliers: supplierRows.map((sup) => ({
        id: sup.id,
        name: sup.name,
        tradeName: sup.tradeName,
        document: sup.document,
        phone: sup.phone,
        whatsapp: sup.whatsapp,
        email: sup.email,
        addressStreet: sup.addressStreet,
        addressNumber: sup.addressNumber,
        addressComplement: sup.addressComplement,
        addressNeighborhood: sup.addressNeighborhood,
        addressCity: sup.addressCity,
        addressState: sup.addressState,
        addressZip: sup.addressZip,
        notes: sup.notes,
        active: sup.active,
        createdAt: sup.createdAt.toISOString(),
        updatedAt: sup.updatedAt.toISOString(),
      })),
      purchases: purchaseRows.map((pur) => ({
        id: pur.id,
        supplierId: pur.supplierId,
        documentNumber: pur.documentNumber,
        purchaseDate: pur.purchaseDate.toISOString(),
        receivedAt: pur.receivedAt ? pur.receivedAt.toISOString() : null,
        status: pur.status,
        paymentMode: pur.paymentMode,
        installmentsCount: pur.installmentsCount,
        firstDueDate: pur.firstDueDate,
        subtotalCents: pur.subtotalCents,
        discountCents: pur.discountCents,
        freightCents: pur.freightCents,
        otherExpensesCents: pur.otherExpensesCents,
        totalCents: pur.totalCents,
        notes: pur.notes,
        receiveIdempotencyKey: pur.receiveIdempotencyKey,
        createdAt: pur.createdAt.toISOString(),
        updatedAt: pur.updatedAt.toISOString(),
      })),
      purchaseItems: purchaseItemRows.map((pi) => ({
        id: pi.id,
        purchaseId: pi.purchaseId,
        productId: pi.productId,
        productName: pi.productName,
        unit: pi.unit,
        qty: pi.qty,
        unitCostCents: pi.unitCostCents,
        discountCents: pi.discountCents,
        lineTotalCents: pi.lineTotalCents,
        returnedQty: pi.returnedQty,
      })),
      accountsPayable: payableRows.map((ap) => ({
        id: ap.id,
        purchaseId: ap.purchaseId,
        supplierId: ap.supplierId,
        installmentNumber: ap.installmentNumber,
        totalInstallments: ap.totalInstallments,
        description: ap.description,
        documentNumber: ap.documentNumber,
        dueDate: ap.dueDate,
        originalAmountCents: ap.originalAmountCents,
        creditedAmountCents: ap.creditedAmountCents,
        paidAmountCents: ap.paidAmountCents,
        status: ap.status,
        paidAt: ap.paidAt ? ap.paidAt.toISOString() : null,
        notes: ap.notes,
        createdAt: ap.createdAt.toISOString(),
        updatedAt: ap.updatedAt.toISOString(),
      })),
      payablePayments: payablePaymentRows.map((pp) => ({
        id: pp.id,
        payableId: pp.payableId,
        paymentDate: pp.paymentDate.toISOString(),
        method: pp.method,
        amountCents: pp.amountCents,
        entryType: pp.entryType,
        referenceType: pp.referenceType,
        referenceId: pp.referenceId,
        note: pp.note,
        idempotencyKey: pp.idempotencyKey,
        createdAt: pp.createdAt.toISOString(),
      })),
      purchaseReturns: returnRows.map((ret) => ({
        id: ret.id,
        purchaseId: ret.purchaseId,
        supplierId: ret.supplierId,
        returnDate: ret.returnDate.toISOString(),
        reason: ret.reason,
        returnType: ret.returnType,
        totalCents: ret.totalCents,
        financialSettlement: ret.financialSettlement,
        financialAppliedCents: ret.financialAppliedCents,
        supplierCreditCents: ret.supplierCreditCents,
        idempotencyKey: ret.idempotencyKey,
        createdAt: ret.createdAt.toISOString(),
      })),
      purchaseReturnItems: returnItemRows.map((ri) => ({
        id: ri.id,
        returnId: ri.returnId,
        purchaseItemId: ri.purchaseItemId,
        productId: ri.productId,
        productName: ri.productName,
        qty: ri.qty,
        unitCostCents: ri.unitCostCents,
        lineTotalCents: ri.lineTotalCents,
      })),
      cashSessions: cashSessionRows.map((cs) => ({
        id: cs.id,
        status: cs.status,
        openedAt: cs.openedAt.toISOString(),
        closedAt: cs.closedAt ? cs.closedAt.toISOString() : null,
        openedBy: cs.openedBy,
        closedBy: cs.closedBy,
        openingBalanceCents: cs.openingBalanceCents,
        expectedCashCents: cs.expectedCashCents,
        countedCashCents: cs.countedCashCents,
        differenceCents: cs.differenceCents,
        cashSalesCents: cs.cashSalesCents,
        pixSalesCents: cs.pixSalesCents,
        debitSalesCents: cs.debitSalesCents,
        creditSalesCents: cs.creditSalesCents,
        suppliesCents: cs.suppliesCents,
        bleedsCents: cs.bleedsCents,
        cashExpensesCents: cs.cashExpensesCents,
        withdrawalsCents: cs.withdrawalsCents,
        adjustmentsCents: cs.adjustmentsCents,
        openingNotes: cs.openingNotes,
        closingNotes: cs.closingNotes,
        openIdempotencyKey: cs.openIdempotencyKey,
        closeIdempotencyKey: cs.closeIdempotencyKey,
        createdAt: cs.createdAt.toISOString(),
        updatedAt: cs.updatedAt.toISOString(),
      })),
      cashMovements: cashMovementRows.map((cm) => ({
        id: cm.id,
        cashSessionId: cm.cashSessionId,
        movementType: cm.movementType,
        direction: cm.direction,
        amountCents: cm.amountCents,
        description: cm.description,
        responsible: cm.responsible,
        notes: cm.notes,
        occurredAt: cm.occurredAt.toISOString(),
        idempotencyKey: cm.idempotencyKey,
        createdAt: cm.createdAt.toISOString(),
      })),
      financialEntries: financialEntryRows.map((fe) => ({
        id: fe.id,
        entryType: fe.entryType,
        originType: fe.originType,
        originId: fe.originId,
        category: fe.category,
        description: fe.description,
        amountCents: fe.amountCents,
        competenceDate: fe.competenceDate,
        settlementDate: fe.settlementDate,
        paymentMethod: fe.paymentMethod,
        status: fe.status,
        notes: fe.notes,
        idempotencyKey: fe.idempotencyKey,
        createdAt: fe.createdAt.toISOString(),
        updatedAt: fe.updatedAt.toISOString(),
      })),
    },
  };
}

export function verifyBackupReferentialIntegrity(backup: BackupPayload): void {
  const categoryIds = new Set(backup.data.categories.map((c) => c.id));
  const productIds = new Set(backup.data.products.map((p) => p.id));
  const saleIds = new Set(backup.data.sales.map((s) => s.id));
  const supplierIds = new Set((backup.data.suppliers ?? []).map((s) => s.id));
  const purchaseIds = new Set((backup.data.purchases ?? []).map((p) => p.id));
  const purchaseItemIds = new Set((backup.data.purchaseItems ?? []).map((pi) => pi.id));
  const payableIds = new Set((backup.data.accountsPayable ?? []).map((ap) => ap.id));
  const returnIds = new Set((backup.data.purchaseReturns ?? []).map((r) => r.id));
  const cashSessionIds = new Set((backup.data.cashSessions ?? []).map((cs) => cs.id));

  for (const s of backup.data.sales) {
    if (s.cashSessionId && !cashSessionIds.has(s.cashSessionId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Venda "${s.id}" referencia sessão de caixa inexistente (${s.cashSessionId}).`
      );
    }
  }

  for (const cm of backup.data.cashMovements ?? []) {
    if (!cashSessionIds.has(cm.cashSessionId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Movimentação de caixa "${cm.id}" referencia sessão inexistente (${cm.cashSessionId}).`
      );
    }
  }

  for (const prod of backup.data.products) {
    if (prod.categoryId !== null && !categoryIds.has(prod.categoryId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Produto "${prod.name}" referencia categoria inexistente (${prod.categoryId}).`
      );
    }
  }

  for (const item of backup.data.saleItems) {
    if (!saleIds.has(item.saleId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Item de venda "${item.id}" referencia venda inexistente (${item.saleId}).`
      );
    }
    if (item.productId !== null && !productIds.has(item.productId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Item de venda "${item.id}" referencia produto inexistente (${item.productId}).`
      );
    }
  }

  for (const pay of backup.data.payments) {
    if (!saleIds.has(pay.saleId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Pagamento "${pay.id}" referencia venda inexistente (${pay.saleId}).`
      );
    }
  }

  for (const mov of backup.data.stockMovements) {
    if (!productIds.has(mov.productId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Movimentação "${mov.id}" referencia produto inexistente (${mov.productId}).`
      );
    }
  }

  for (const ph of backup.data.productPriceHistory ?? []) {
    if (!productIds.has(ph.productId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Histórico de preço "${ph.id}" referencia produto inexistente (${ph.productId}).`
      );
    }
  }

  for (const pur of backup.data.purchases ?? []) {
    if (!supplierIds.has(pur.supplierId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Compra "${pur.id}" referencia fornecedor inexistente (${pur.supplierId}).`
      );
    }
  }

  for (const pi of backup.data.purchaseItems ?? []) {
    if (!purchaseIds.has(pi.purchaseId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Item de compra "${pi.id}" referencia compra inexistente (${pi.purchaseId}).`
      );
    }
    if (!productIds.has(pi.productId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Item de compra "${pi.id}" referencia produto inexistente (${pi.productId}).`
      );
    }
  }

  for (const ap of backup.data.accountsPayable ?? []) {
    if (!supplierIds.has(ap.supplierId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Conta a pagar "${ap.id}" referencia fornecedor inexistente (${ap.supplierId}).`
      );
    }
    if (ap.purchaseId !== null && !purchaseIds.has(ap.purchaseId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Conta a pagar "${ap.id}" referencia compra inexistente (${ap.purchaseId}).`
      );
    }
  }

  for (const pp of backup.data.payablePayments ?? []) {
    if (!payableIds.has(pp.payableId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Pagamento de conta "${pp.id}" referencia conta a pagar inexistente (${pp.payableId}).`
      );
    }
  }

  for (const ret of backup.data.purchaseReturns ?? []) {
    if (!purchaseIds.has(ret.purchaseId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Devolução "${ret.id}" referencia compra inexistente (${ret.purchaseId}).`
      );
    }
    if (!supplierIds.has(ret.supplierId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Devolução "${ret.id}" referencia fornecedor inexistente (${ret.supplierId}).`
      );
    }
  }

  for (const ri of backup.data.purchaseReturnItems ?? []) {
    if (!returnIds.has(ri.returnId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Item de devolução "${ri.id}" referencia devolução inexistente (${ri.returnId}).`
      );
    }
    if (!purchaseItemIds.has(ri.purchaseItemId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Item de devolução "${ri.id}" referencia item de compra inexistente (${ri.purchaseItemId}).`
      );
    }
    if (!productIds.has(ri.productId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Item de devolução "${ri.id}" referencia produto inexistente (${ri.productId}).`
      );
    }
  }
}

function parseDateOrThrow(value: string, fieldName: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, 'INVALID_BACKUP_DATE', `Data inválida em ${fieldName}: ${value}`);
  }
  return date;
}

export async function restoreDatabaseBackup(
  ctx: DatabaseContext,
  backup: BackupPayload
): Promise<{
  restoredAt: string;
  counts: {
    categories: number;
    products: number;
    sales: number;
    saleItems: number;
    payments: number;
    stockMovements: number;
    productPriceHistory: number;
    appSettings: number;
    suppliers: number;
    purchases: number;
    purchaseItems: number;
    accountsPayable: number;
    payablePayments: number;
    purchaseReturns: number;
    purchaseReturnItems: number;
    cashSessions: number;
    cashMovements: number;
    financialEntries: number;
  };
}> {
  verifyBackupReferentialIntegrity(backup);

  return ctx.db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL pdv.allow_restore = 'on'`);

    // Delete in reverse foreign-key order
    await tx.delete(purchaseReturnItems);
    await tx.delete(purchaseReturns);
    await tx.delete(payablePayments);
    await tx.delete(accountsPayable);
    await tx.delete(purchaseItems);
    await tx.delete(purchases);
    await tx.delete(productPriceHistory);
    await tx.delete(stockMovements);
    await tx.delete(payments);
    await tx.delete(saleItems);
    await tx.delete(sales);
    await tx.delete(cashMovements);
    await tx.delete(cashSessions);
    await tx.delete(financialEntries);
    await tx.delete(products);
    await tx.delete(categories);
    await tx.delete(suppliers);
    await tx.delete(appSettings);

    if (backup.data.categories.length > 0) {
      await tx.insert(categories).values(
        backup.data.categories.map((c) => ({
          id: c.id,
          name: c.name,
          active: c.active,
          createdAt: parseDateOrThrow(c.createdAt, 'categories.createdAt'),
          updatedAt: parseDateOrThrow(c.updatedAt, 'categories.updatedAt'),
        }))
      );
    }

    const supplierList = backup.data.suppliers ?? [];
    if (supplierList.length > 0) {
      await tx.insert(suppliers).values(
        supplierList.map((sup) => ({
          id: sup.id,
          name: sup.name,
          tradeName: sup.tradeName,
          document: sup.document,
          phone: sup.phone,
          whatsapp: sup.whatsapp,
          email: sup.email,
          addressStreet: sup.addressStreet,
          addressNumber: sup.addressNumber,
          addressComplement: sup.addressComplement,
          addressNeighborhood: sup.addressNeighborhood,
          addressCity: sup.addressCity,
          addressState: sup.addressState,
          addressZip: sup.addressZip,
          notes: sup.notes,
          active: sup.active,
          createdAt: parseDateOrThrow(sup.createdAt, 'suppliers.createdAt'),
          updatedAt: parseDateOrThrow(sup.updatedAt, 'suppliers.updatedAt'),
        }))
      );
    }

    if (backup.data.products.length > 0) {
      await tx.insert(products).values(
        backup.data.products.map((p) => ({
          id: p.id,
          name: p.name,
          barcode: p.barcode,
          sku: p.sku ?? null,
          description: p.description ?? null,
          categoryId: p.categoryId,
          salePriceCents: p.salePriceCents,
          costPriceCents: p.costPriceCents,
          stock: p.stock,
          minStock: p.minStock,
          unit: p.unit,
          active: p.active,
          createdAt: parseDateOrThrow(p.createdAt, 'products.createdAt'),
          updatedAt: parseDateOrThrow(p.updatedAt, 'products.updatedAt'),
        }))
      );
    }

    const cashSessionList = backup.data.cashSessions ?? [];
    if (cashSessionList.length > 0) {
      await tx.insert(cashSessions).values(
        cashSessionList.map((cs) => ({
          id: cs.id,
          status: cs.status,
          openedAt: parseDateOrThrow(cs.openedAt, 'cashSessions.openedAt'),
          closedAt: cs.closedAt ? parseDateOrThrow(cs.closedAt, 'cashSessions.closedAt') : null,
          openedBy: cs.openedBy,
          closedBy: cs.closedBy,
          openingBalanceCents: cs.openingBalanceCents,
          expectedCashCents: cs.expectedCashCents,
          countedCashCents: cs.countedCashCents,
          differenceCents: cs.differenceCents,
          cashSalesCents: cs.cashSalesCents,
          pixSalesCents: cs.pixSalesCents,
          debitSalesCents: cs.debitSalesCents,
          creditSalesCents: cs.creditSalesCents,
          suppliesCents: cs.suppliesCents,
          bleedsCents: cs.bleedsCents,
          cashExpensesCents: cs.cashExpensesCents,
          withdrawalsCents: cs.withdrawalsCents,
          adjustmentsCents: cs.adjustmentsCents,
          openingNotes: cs.openingNotes,
          closingNotes: cs.closingNotes,
          openIdempotencyKey: cs.openIdempotencyKey,
          closeIdempotencyKey: cs.closeIdempotencyKey,
          createdAt: parseDateOrThrow(cs.createdAt, 'cashSessions.createdAt'),
          updatedAt: parseDateOrThrow(cs.updatedAt, 'cashSessions.updatedAt'),
        }))
      );
    }

    const cashMovementList = backup.data.cashMovements ?? [];
    if (cashMovementList.length > 0) {
      await tx.insert(cashMovements).values(
        cashMovementList.map((cm) => ({
          id: cm.id,
          cashSessionId: cm.cashSessionId,
          movementType: cm.movementType,
          direction: cm.direction,
          amountCents: cm.amountCents,
          description: cm.description,
          responsible: cm.responsible,
          notes: cm.notes,
          occurredAt: parseDateOrThrow(cm.occurredAt, 'cashMovements.occurredAt'),
          idempotencyKey: cm.idempotencyKey,
          createdAt: parseDateOrThrow(cm.createdAt, 'cashMovements.createdAt'),
        }))
      );
    }

    if (backup.data.sales.length > 0) {
      await tx.insert(sales).values(
        backup.data.sales.map((s) => ({
          id: s.id,
          soldAt: parseDateOrThrow(s.soldAt, 'sales.soldAt'),
          subtotalCents: s.subtotalCents,
          discountPercent:
            typeof s.discountPercent === 'number'
              ? s.discountPercent.toFixed(2)
              : s.discountPercent,
          discountCents: s.discountCents,
          totalCents: s.totalCents,
          paymentMethod: s.paymentMethod,
          amountReceivedCents: s.amountReceivedCents,
          changeCents: s.changeCents,
          status: s.status,
          cashSessionId: s.cashSessionId ?? null,
          idempotencyKey: s.idempotencyKey,
          createdAt: parseDateOrThrow(s.createdAt, 'sales.createdAt'),
        }))
      );
    }

    if (backup.data.saleItems.length > 0) {
      await tx.insert(saleItems).values(
        backup.data.saleItems.map((si) => ({
          id: si.id,
          saleId: si.saleId,
          productId: si.productId,
          productName: si.productName,
          qty: si.qty,
          unitPriceCents: si.unitPriceCents,
          unitCostCents: si.unitCostCents ?? null,
          lineTotalCents: si.lineTotalCents,
        }))
      );
    }

    if (backup.data.payments.length > 0) {
      await tx.insert(payments).values(
        backup.data.payments.map((pay) => ({
          id: pay.id,
          saleId: pay.saleId,
          method: pay.method,
          amountCents: pay.amountCents,
          amountReceivedCents: pay.amountReceivedCents,
          changeCents: pay.changeCents,
          paidAt: parseDateOrThrow(pay.paidAt, 'payments.paidAt'),
        }))
      );
    }

    if (backup.data.stockMovements.length > 0) {
      await tx.insert(stockMovements).values(
        backup.data.stockMovements.map((m) => ({
          id: m.id,
          productId: m.productId,
          movementType: m.movementType,
          qtyDelta: m.qtyDelta,
          previousStock: m.previousStock,
          newStock: m.newStock,
          referenceType: m.referenceType,
          referenceId: m.referenceId,
          note: m.note,
          createdAt: parseDateOrThrow(m.createdAt, 'stockMovements.createdAt'),
        }))
      );
    }

    const priceHistoryList = backup.data.productPriceHistory ?? [];
    if (priceHistoryList.length > 0) {
      await tx.insert(productPriceHistory).values(
        priceHistoryList.map((ph) => ({
          id: ph.id,
          productId: ph.productId,
          changeType: ph.changeType,
          previousSalePriceCents: ph.previousSalePriceCents,
          newSalePriceCents: ph.newSalePriceCents,
          previousCostPriceCents: ph.previousCostPriceCents,
          newCostPriceCents: ph.newCostPriceCents,
          reason: ph.reason,
          createdAt: parseDateOrThrow(ph.createdAt, 'productPriceHistory.createdAt'),
        }))
      );
    }

    const purchaseList = backup.data.purchases ?? [];
    if (purchaseList.length > 0) {
      await tx.insert(purchases).values(
        purchaseList.map((pur) => ({
          id: pur.id,
          supplierId: pur.supplierId,
          documentNumber: pur.documentNumber,
          purchaseDate: parseDateOrThrow(pur.purchaseDate, 'purchases.purchaseDate'),
          receivedAt: pur.receivedAt ? parseDateOrThrow(pur.receivedAt, 'purchases.receivedAt') : null,
          status: pur.status,
          paymentMode: pur.paymentMode,
          installmentsCount: pur.installmentsCount,
          firstDueDate: pur.firstDueDate,
          subtotalCents: pur.subtotalCents,
          discountCents: pur.discountCents,
          freightCents: pur.freightCents,
          otherExpensesCents: pur.otherExpensesCents,
          totalCents: pur.totalCents,
          notes: pur.notes,
          receiveIdempotencyKey: pur.receiveIdempotencyKey,
          createdAt: parseDateOrThrow(pur.createdAt, 'purchases.createdAt'),
          updatedAt: parseDateOrThrow(pur.updatedAt, 'purchases.updatedAt'),
        }))
      );
    }

    const purchaseItemList = backup.data.purchaseItems ?? [];
    if (purchaseItemList.length > 0) {
      await tx.insert(purchaseItems).values(
        purchaseItemList.map((pi) => ({
          id: pi.id,
          purchaseId: pi.purchaseId,
          productId: pi.productId,
          productName: pi.productName,
          unit: pi.unit,
          qty: pi.qty,
          unitCostCents: pi.unitCostCents,
          discountCents: pi.discountCents,
          lineTotalCents: pi.lineTotalCents,
          returnedQty: pi.returnedQty,
        }))
      );
    }

    const payableList = backup.data.accountsPayable ?? [];
    if (payableList.length > 0) {
      await tx.insert(accountsPayable).values(
        payableList.map((ap) => ({
          id: ap.id,
          purchaseId: ap.purchaseId,
          supplierId: ap.supplierId,
          installmentNumber: ap.installmentNumber,
          totalInstallments: ap.totalInstallments,
          description: ap.description,
          documentNumber: ap.documentNumber,
          dueDate: ap.dueDate,
          originalAmountCents: ap.originalAmountCents,
          creditedAmountCents: ap.creditedAmountCents,
          paidAmountCents: ap.paidAmountCents,
          status: ap.status,
          paidAt: ap.paidAt ? parseDateOrThrow(ap.paidAt, 'accountsPayable.paidAt') : null,
          notes: ap.notes,
          createdAt: parseDateOrThrow(ap.createdAt, 'accountsPayable.createdAt'),
          updatedAt: parseDateOrThrow(ap.updatedAt, 'accountsPayable.updatedAt'),
        }))
      );
    }

    const payablePaymentList = backup.data.payablePayments ?? [];
    if (payablePaymentList.length > 0) {
      await tx.insert(payablePayments).values(
        payablePaymentList.map((pp) => ({
          id: pp.id,
          payableId: pp.payableId,
          paymentDate: parseDateOrThrow(pp.paymentDate, 'payablePayments.paymentDate'),
          method: pp.method,
          amountCents: pp.amountCents,
          entryType: pp.entryType,
          referenceType: pp.referenceType,
          referenceId: pp.referenceId,
          note: pp.note,
          idempotencyKey: pp.idempotencyKey,
          createdAt: parseDateOrThrow(pp.createdAt, 'payablePayments.createdAt'),
        }))
      );
    }

    const returnList = backup.data.purchaseReturns ?? [];
    if (returnList.length > 0) {
      await tx.insert(purchaseReturns).values(
        returnList.map((ret) => ({
          id: ret.id,
          purchaseId: ret.purchaseId,
          supplierId: ret.supplierId,
          returnDate: parseDateOrThrow(ret.returnDate, 'purchaseReturns.returnDate'),
          reason: ret.reason,
          returnType: ret.returnType,
          totalCents: ret.totalCents,
          financialSettlement: ret.financialSettlement,
          financialAppliedCents: ret.financialAppliedCents,
          supplierCreditCents: ret.supplierCreditCents,
          idempotencyKey: ret.idempotencyKey,
          createdAt: parseDateOrThrow(ret.createdAt, 'purchaseReturns.createdAt'),
        }))
      );
    }

    const returnItemList = backup.data.purchaseReturnItems ?? [];
    if (returnItemList.length > 0) {
      await tx.insert(purchaseReturnItems).values(
        returnItemList.map((ri) => ({
          id: ri.id,
          returnId: ri.returnId,
          purchaseItemId: ri.purchaseItemId,
          productId: ri.productId,
          productName: ri.productName,
          qty: ri.qty,
          unitCostCents: ri.unitCostCents,
          lineTotalCents: ri.lineTotalCents,
        }))
      );
    }

    const financialEntryList = backup.data.financialEntries ?? [];
    if (financialEntryList.length > 0) {
      await tx.insert(financialEntries).values(
        financialEntryList.map((fe) => ({
          id: fe.id,
          entryType: fe.entryType,
          originType: fe.originType,
          originId: fe.originId,
          category: fe.category,
          description: fe.description,
          amountCents: fe.amountCents,
          competenceDate: fe.competenceDate,
          settlementDate: fe.settlementDate,
          paymentMethod: fe.paymentMethod,
          status: fe.status,
          notes: fe.notes,
          idempotencyKey: fe.idempotencyKey,
          createdAt: parseDateOrThrow(fe.createdAt, 'financialEntries.createdAt'),
          updatedAt: parseDateOrThrow(fe.updatedAt, 'financialEntries.updatedAt'),
        }))
      );
    }

    if (backup.data.appSettings.length > 0) {
      await tx.insert(appSettings).values(
        backup.data.appSettings.map((st) => ({
          key: st.key,
          value: (st.value ?? null) as unknown,
          updatedAt: parseDateOrThrow(st.updatedAt, 'appSettings.updatedAt'),
        }))
      );
    }

    return {
      restoredAt: new Date().toISOString(),
      counts: {
        categories: backup.data.categories.length,
        products: backup.data.products.length,
        sales: backup.data.sales.length,
        saleItems: backup.data.saleItems.length,
        payments: backup.data.payments.length,
        stockMovements: backup.data.stockMovements.length,
        productPriceHistory: priceHistoryList.length,
        appSettings: backup.data.appSettings.length,
        suppliers: supplierList.length,
        purchases: purchaseList.length,
        purchaseItems: purchaseItemList.length,
        accountsPayable: payableList.length,
        payablePayments: payablePaymentList.length,
        purchaseReturns: returnList.length,
        purchaseReturnItems: returnItemList.length,
        cashSessions: cashSessionList.length,
        cashMovements: cashMovementList.length,
        financialEntries: financialEntryList.length,
      },
    };
  });
}

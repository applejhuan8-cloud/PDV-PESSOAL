import { sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { DatabaseContext } from '../db';
import {
  accountsPayable,
  appSettings,
  auditLogs,
  authSessions,
  batchMovements,
  cashMovements,
  cashSessions,
  categories,
  commissionRules,
  customerCreditLedger,
  customerCreditLimitLogs,
  customerInteractions,
  customerReceivablePayments,
  customerReceivableReversals,
  customerReceivables,
  customers,
  financialEntries,
  inventoryCountItems,
  inventoryCounts,
  notifications,
  operators,
  payablePayments,
  payments,
  productBatches,
  productKitItems,
  productPriceHistory,
  products,
  promotions,
  purchaseItems,
  purchaseReturnItems,
  purchaseReturns,
  purchases,
  receivableRenegotiations,
  saleAppliedDiscounts,
  saleCancellations,
  saleItemKitComponents,
  saleItems,
  saleReturnItems,
  saleReturns,
  sales,
  salesCommissions,
  salesGoals,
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
    operatorRows,
    customerRows,
    customerInteractionRows,
    customerCreditLimitLogRows,
    creditLedgerRows,
    receivableRows,
    receivablePaymentRows,
    renegotiationRows,
    receivableReversalRows,
    promotionRows,
    saleAppliedDiscountRows,
    kitItemRows,
    saleKitCompRows,
    saleReturnRows,
    saleReturnItemRows,
    saleCancellationRows,
    inventoryCountRows,
    inventoryCountItemRows,
    batchRows,
    batchMovementRows,
    notificationRows,
    auditLogRows,
    salesGoalRows,
    commissionRuleRows,
    salesCommissionRows,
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
    ctx.db.select().from(operators),
    ctx.db.select().from(customers),
    ctx.db.select().from(customerInteractions),
    ctx.db.select().from(customerCreditLimitLogs),
    ctx.db.select().from(customerCreditLedger),
    ctx.db.select().from(customerReceivables),
    ctx.db.select().from(customerReceivablePayments),
    ctx.db.select().from(receivableRenegotiations),
    ctx.db.select().from(customerReceivableReversals),
    ctx.db.select().from(promotions),
    ctx.db.select().from(saleAppliedDiscounts),
    ctx.db.select().from(productKitItems),
    ctx.db.select().from(saleItemKitComponents),
    ctx.db.select().from(saleReturns),
    ctx.db.select().from(saleReturnItems),
    ctx.db.select().from(saleCancellations),
    ctx.db.select().from(inventoryCounts),
    ctx.db.select().from(inventoryCountItems),
    ctx.db.select().from(productBatches),
    ctx.db.select().from(batchMovements),
    ctx.db.select().from(notifications),
    ctx.db.select().from(auditLogs),
    ctx.db.select().from(salesGoals),
    ctx.db.select().from(commissionRules),
    ctx.db.select().from(salesCommissions),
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
        isKit: p.isKit,
        trackBatches: p.trackBatches,
        imageDataUrl: p.imageDataUrl ?? null,
        comboValidFrom: p.comboValidFrom ?? null,
        comboValidTo: p.comboValidTo ?? null,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
      sales: saleRows.map((s) => ({
        id: s.id,
        saleNumber: s.saleNumber ?? null,
        soldAt: s.soldAt.toISOString(),
        subtotalCents: s.subtotalCents,
        discountPercent: s.discountPercent,
        discountCents: s.discountCents,
        promotionDiscountCents: s.promotionDiscountCents,
        manualDiscountCents: s.manualDiscountCents,
        appliedPromotionsJson: s.appliedPromotionsJson ?? [],
        totalCents: s.totalCents,
        paymentMethod: s.paymentMethod,
        amountReceivedCents: s.amountReceivedCents,
        changeCents: s.changeCents,
        status: s.status,
        cashSessionId: s.cashSessionId ?? null,
        customerId: s.customerId ?? null,
        customerName: s.customerName ?? null,
        operatorId: s.operatorId ?? null,
        operatorName: s.operatorName ?? null,
        returnedCents: s.returnedCents,
        cancelledAt: s.cancelledAt ? s.cancelledAt.toISOString() : null,
        cancelReason: s.cancelReason ?? null,
        cancelledBy: s.cancelledBy ?? null,
        downPaymentCents: s.downPaymentCents ?? 0,
        downPaymentMethod: s.downPaymentMethod ?? null,
        financedCents: s.financedCents ?? 0,
        creditIntervalDays: s.creditIntervalDays ?? 30,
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
        returnedQty: si.returnedQty,
        promotionDiscountCents: si.promotionDiscountCents,
        isKit: si.isKit,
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
      operators: operatorRows.map((op) => ({
        id: op.id,
        name: op.name,
        login: op.login ?? null,
        passwordHash: op.passwordHash ?? null,
        role: op.role,
        pinCode: op.pinCode,
        defaultCommissionPercent: op.defaultCommissionPercent ?? '0.00',
        canCancelSale: op.canCancelSale,
        canRefundSale: op.canRefundSale,
        canOverrideDiscount: op.canOverrideDiscount,
        maxDiscountPercent: op.maxDiscountPercent,
        canApproveInventory: op.canApproveInventory,
        canManagePromotions: op.canManagePromotions,
        canManageSettings: op.canManageSettings,
        canOpenCloseCash: op.canOpenCloseCash,
        canSell: op.canSell,
        canChangePrices: op.canChangePrices,
        canViewCostsMargins: op.canViewCostsMargins,
        canManageProducts: op.canManageProducts,
        canAdjustStock: op.canAdjustStock,
        canManageCustomers: op.canManageCustomers,
        canAuthorizeCredit: op.canAuthorizeCredit,
        canReceivePayments: op.canReceivePayments,
        canReversePayments: op.canReversePayments,
        canViewFinancialReports: op.canViewFinancialReports,
        canManageUsers: op.canManageUsers,
        canViewAuditLogs: op.canViewAuditLogs,
        canSellExpiredBatch: op.canSellExpiredBatch,
        canManageGoals: op.canManageGoals,
        canApproveCommissions: op.canApproveCommissions,
        canSendAnnouncements: op.canSendAnnouncements,
        active: op.active,
        createdAt: op.createdAt.toISOString(),
        updatedAt: op.updatedAt.toISOString(),
      })),
      customers: customerRows.map((c) => ({
        id: c.id,
        personType: c.personType ?? 'pf',
        name: c.name,
        tradeName: c.tradeName ?? null,
        document: c.document,
        birthDate: c.birthDate ?? null,
        phone: c.phone,
        whatsapp: c.whatsapp,
        email: c.email,
        address: c.address,
        addressZip: c.addressZip ?? null,
        addressStreet: c.addressStreet ?? null,
        addressNumber: c.addressNumber ?? null,
        addressComplement: c.addressComplement ?? null,
        addressNeighborhood: c.addressNeighborhood ?? null,
        addressCity: c.addressCity ?? null,
        addressState: c.addressState ?? null,
        notes: c.notes,
        creditLimitCents: c.creditLimitCents,
        storeCreditCents: c.storeCreditCents,
        active: c.active,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      })),
      customerInteractions: customerInteractionRows.map((ci) => ({
        id: ci.id,
        customerId: ci.customerId,
        interactionType: ci.interactionType,
        summary: ci.summary,
        details: ci.details ?? null,
        operatorId: ci.operatorId ?? null,
        operatorName: ci.operatorName,
        createdAt: ci.createdAt.toISOString(),
      })),
      customerCreditLimitLogs: customerCreditLimitLogRows.map((cll) => ({
        id: cll.id,
        customerId: cll.customerId,
        previousLimitCents: cll.previousLimitCents,
        newLimitCents: cll.newLimitCents,
        reason: cll.reason,
        operatorId: cll.operatorId ?? null,
        operatorName: cll.operatorName,
        createdAt: cll.createdAt.toISOString(),
      })),
      customerCreditLedger: creditLedgerRows.map((cl) => ({
        id: cl.id,
        customerId: cl.customerId,
        entryType: cl.entryType,
        amountCents: cl.amountCents,
        balanceAfterCents: cl.balanceAfterCents,
        referenceType: cl.referenceType,
        referenceId: cl.referenceId,
        note: cl.note,
        createdAt: cl.createdAt.toISOString(),
      })),
      customerReceivables: receivableRows.map((r) => ({
        id: r.id,
        saleId: r.saleId,
        customerId: r.customerId,
        installmentNumber: r.installmentNumber,
        totalInstallments: r.totalInstallments,
        description: r.description,
        dueDate: r.dueDate,
        originalAmountCents: r.originalAmountCents,
        paidAmountCents: r.paidAmountCents,
        status: r.status,
        paidAt: r.paidAt ? r.paidAt.toISOString() : null,
        notes: r.notes,
        renegotiatedFromId: r.renegotiatedFromId ?? null,
        renegotiatedIntoId: r.renegotiatedIntoId ?? null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      customerReceivablePayments: receivablePaymentRows.map((rp) => ({
        id: rp.id,
        receivableId: rp.receivableId,
        paymentDate: rp.paymentDate.toISOString(),
        method: rp.method,
        amountCents: rp.amountCents,
        principalCents: rp.principalCents ?? rp.amountCents,
        interestCents: rp.interestCents ?? 0,
        fineCents: rp.fineCents ?? 0,
        discountCents: rp.discountCents ?? 0,
        operatorId: rp.operatorId ?? null,
        operatorName: rp.operatorName ?? null,
        note: rp.note,
        idempotencyKey: rp.idempotencyKey,
        createdAt: rp.createdAt.toISOString(),
      })),
      receivableRenegotiations: renegotiationRows.map((rn) => ({
        id: rn.id,
        customerId: rn.customerId,
        originalReceivableIdsJson: rn.originalReceivableIdsJson,
        originalRemainingCents: rn.originalRemainingCents,
        discountCents: rn.discountCents,
        interestCents: rn.interestCents,
        newTotalCents: rn.newTotalCents,
        installmentsCount: rn.installmentsCount,
        firstDueDate: rn.firstDueDate,
        intervalDays: rn.intervalDays,
        reason: rn.reason,
        operatorId: rn.operatorId ?? null,
        operatorName: rn.operatorName,
        createdAt: rn.createdAt.toISOString(),
      })),
      customerReceivableReversals: receivableReversalRows.map((rv) => ({
        id: rv.id,
        paymentId: rv.paymentId,
        receivableId: rv.receivableId,
        customerId: rv.customerId,
        reversedAmountCents: rv.reversedAmountCents,
        reversedPrincipalCents: rv.reversedPrincipalCents,
        reason: rv.reason,
        operatorId: rv.operatorId ?? null,
        operatorName: rv.operatorName,
        idempotencyKey: rv.idempotencyKey ?? null,
        createdAt: rv.createdAt.toISOString(),
      })),
      promotions: promotionRows.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        promoType: p.promoType,
        scope: p.scope,
        productId: p.productId,
        categoryName: p.categoryName,
        discountPercent: p.discountPercent,
        discountCents: p.discountCents,
        promotionalPriceCents: p.promotionalPriceCents,
        buyQty: p.buyQty,
        getQty: p.getQty,
        progressiveTiersJson: p.progressiveTiersJson,
        startsAt: p.startsAt ? p.startsAt.toISOString() : null,
        endsAt: p.endsAt ? p.endsAt.toISOString() : null,
        usageLimit: p.usageLimit,
        usageCount: p.usageCount,
        priority: p.priority,
        combinable: p.combinable,
        incompatibleGroup: p.incompatibleGroup,
        validDaysJson: p.validDaysJson ?? null,
        validStartTime: p.validStartTime ?? null,
        validEndTime: p.validEndTime ?? null,
        minQty: p.minQty ?? null,
        minOrderCents: p.minOrderCents ?? null,
        limitPerCustomer: p.limitPerCustomer ?? null,
        allowManualCombine: p.allowManualCombine ?? true,
        status: p.status ?? 'active',
        active: p.active,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
      saleAppliedDiscounts: saleAppliedDiscountRows.map((d) => ({
        id: d.id,
        saleId: d.saleId,
        promotionId: d.promotionId,
        discountSource: d.discountSource,
        description: d.description,
        discountCents: d.discountCents,
        operatorId: d.operatorId,
        createdAt: d.createdAt.toISOString(),
      })),
      productKitItems: kitItemRows.map((k) => ({
        id: k.id,
        kitProductId: k.kitProductId,
        componentProductId: k.componentProductId,
        qty: k.qty,
        createdAt: k.createdAt.toISOString(),
      })),
      saleItemKitComponents: saleKitCompRows.map((sk) => ({
        id: sk.id,
        saleItemId: sk.saleItemId,
        kitProductId: sk.kitProductId,
        componentProductId: sk.componentProductId,
        componentName: sk.componentName,
        qtyPerKit: sk.qtyPerKit,
        totalQty: sk.totalQty,
        unitCostCents: sk.unitCostCents,
        createdAt: sk.createdAt.toISOString(),
      })),
      saleReturns: saleReturnRows.map((sr) => ({
        id: sr.id,
        saleId: sr.saleId,
        customerId: sr.customerId,
        returnType: sr.returnType,
        reason: sr.reason,
        responsible: sr.responsible,
        operatorId: sr.operatorId,
        refundMethod: sr.refundMethod,
        totalReturnedCents: sr.totalReturnedCents,
        refundAmountCents: sr.refundAmountCents,
        storeCreditCents: sr.storeCreditCents,
        exchangeSaleId: sr.exchangeSaleId,
        exchangeDifferenceCents: sr.exchangeDifferenceCents,
        cashSessionId: sr.cashSessionId,
        idempotencyKey: sr.idempotencyKey,
        createdAt: sr.createdAt.toISOString(),
      })),
      saleReturnItems: saleReturnItemRows.map((sri) => ({
        id: sri.id,
        returnId: sri.returnId,
        saleItemId: sri.saleItemId,
        productId: sri.productId,
        productName: sri.productName,
        qty: sri.qty,
        unitPriceCents: sri.unitPriceCents,
        lineTotalCents: sri.lineTotalCents,
        restock: sri.restock,
        destination: sri.destination ?? 'restock',
      })),
      saleCancellations: saleCancellationRows.map((sc) => ({
        id: sc.id,
        saleId: sc.saleId,
        reason: sc.reason,
        operatorId: sc.operatorId,
        operatorName: sc.operatorName,
        refundMethod: sc.refundMethod,
        refundAmountCents: sc.refundAmountCents,
        restocked: sc.restocked,
        cashSessionId: sc.cashSessionId,
        idempotencyKey: sc.idempotencyKey,
        createdAt: sc.createdAt.toISOString(),
      })),
      inventoryCounts: inventoryCountRows.map((ic) => ({
        id: ic.id,
        title: ic.title,
        scope: ic.scope,
        categoryFilter: ic.categoryFilter,
        status: ic.status,
        openedBy: ic.openedBy,
        approvedBy: ic.approvedBy,
        openedAt: ic.openedAt.toISOString(),
        approvedAt: ic.approvedAt ? ic.approvedAt.toISOString() : null,
        notes: ic.notes,
        approveIdempotencyKey: ic.approveIdempotencyKey,
        createdAt: ic.createdAt.toISOString(),
        updatedAt: ic.updatedAt.toISOString(),
      })),
      inventoryCountItems: inventoryCountItemRows.map((ici) => ({
        id: ici.id,
        inventoryCountId: ici.inventoryCountId,
        productId: ici.productId,
        productName: ici.productName,
        productSku: ici.productSku,
        snapshotStock: ici.snapshotStock,
        countedStock: ici.countedStock,
        concurrentDeltaAtApproval: ici.concurrentDeltaAtApproval,
        systemStockAtApproval: ici.systemStockAtApproval,
        difference: ici.difference,
        reason: ici.reason,
        adjusted: ici.adjusted,
        recountsJson: ici.recountsJson ?? [],
        updatedAt: ici.updatedAt.toISOString(),
      })),
      productBatches: batchRows.map((pb) => ({
        id: pb.id,
        productId: pb.productId,
        batchNumber: pb.batchNumber,
        qty: pb.qty,
        initialQty: pb.initialQty,
        unitCostCents: pb.unitCostCents ?? null,
        manufactureDate: pb.manufactureDate,
        expiryDate: pb.expiryDate,
        supplierId: pb.supplierId,
        purchaseId: pb.purchaseId,
        notes: pb.notes,
        active: pb.active,
        createdAt: pb.createdAt.toISOString(),
        updatedAt: pb.updatedAt.toISOString(),
      })),
      batchMovements: batchMovementRows.map((bm) => ({
        id: bm.id,
        batchId: bm.batchId,
        productId: bm.productId,
        movementType: bm.movementType,
        qtyDelta: bm.qtyDelta,
        previousQty: bm.previousQty,
        newQty: bm.newQty,
        referenceType: bm.referenceType ?? null,
        referenceId: bm.referenceId ?? null,
        operatorId: bm.operatorId ?? null,
        operatorName: bm.operatorName ?? null,
        reason: bm.reason ?? null,
        createdAt: bm.createdAt.toISOString(),
      })),
      notifications: notificationRows.map((n) => ({
        id: n.id,
        eventKey: n.eventKey,
        category: n.category,
        severity: n.severity,
        title: n.title,
        message: n.message,
        referenceType: n.referenceType,
        referenceId: n.referenceId,
        targetOperatorId: n.targetOperatorId ?? null,
        targetRole: n.targetRole ?? null,
        isManual: Boolean(n.isManual),
        createdBy: n.createdBy ?? null,
        isRead: n.isRead,
        readAt: n.readAt ? n.readAt.toISOString() : null,
        dismissed: n.dismissed,
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
      })),
      auditLogs: auditLogRows.map((a) => ({
        id: a.id,
        module: a.module ?? 'general',
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        operatorId: a.operatorId,
        operatorName: a.operatorName,
        summary: a.summary,
        detailsJson: a.detailsJson,
        previousValuesJson: a.previousValuesJson ?? null,
        newValuesJson: a.newValuesJson ?? null,
        reason: a.reason ?? null,
        outcome: a.outcome ?? 'success',
        technicalContext: a.technicalContext ?? null,
        createdAt: a.createdAt.toISOString(),
      })),
      salesGoals: salesGoalRows.map((g) => ({
        id: g.id,
        title: g.title,
        goalType: g.goalType,
        operatorId: g.operatorId ?? null,
        categoryName: g.categoryName ?? null,
        periodType: g.periodType,
        startsAt: g.startsAt,
        endsAt: g.endsAt,
        targetCents: g.targetCents,
        active: g.active,
        createdAt: g.createdAt.toISOString(),
        updatedAt: g.updatedAt.toISOString(),
      })),
      commissionRules: commissionRuleRows.map((r) => ({
        id: r.id,
        name: r.name,
        scope: r.scope,
        operatorId: r.operatorId ?? null,
        categoryName: r.categoryName ?? null,
        productId: r.productId ?? null,
        ratePercent: r.ratePercent,
        priority: r.priority,
        active: r.active,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      salesCommissions: salesCommissionRows.map((sc) => ({
        id: sc.id,
        saleId: sc.saleId,
        operatorId: sc.operatorId,
        operatorName: sc.operatorName,
        ruleId: sc.ruleId ?? null,
        ratePercent: sc.ratePercent,
        saleNetCents: sc.saleNetCents,
        commissionCents: sc.commissionCents,
        reversedCents: sc.reversedCents,
        status: sc.status,
        approvedBy: sc.approvedBy ?? null,
        approvedAt: sc.approvedAt ? sc.approvedAt.toISOString() : null,
        paidAt: sc.paidAt ? sc.paidAt.toISOString() : null,
        financialEntryId: sc.financialEntryId ?? null,
        note: sc.note ?? null,
        createdAt: sc.createdAt.toISOString(),
        updatedAt: sc.updatedAt.toISOString(),
      })),
    },
  };
}

export function verifyBackupReferentialIntegrity(backup: BackupPayload): void {
  const categoryIds = new Set(backup.data.categories.map((c) => c.id));
  const productIds = new Set(backup.data.products.map((p) => p.id));
  const saleIds = new Set(backup.data.sales.map((s) => s.id));
  const saleItemIds = new Set(backup.data.saleItems.map((si) => si.id));
  const supplierIds = new Set((backup.data.suppliers ?? []).map((s) => s.id));
  const purchaseIds = new Set((backup.data.purchases ?? []).map((p) => p.id));
  const purchaseItemIds = new Set((backup.data.purchaseItems ?? []).map((pi) => pi.id));
  const payableIds = new Set((backup.data.accountsPayable ?? []).map((ap) => ap.id));
  const returnIds = new Set((backup.data.purchaseReturns ?? []).map((r) => r.id));
  const cashSessionIds = new Set((backup.data.cashSessions ?? []).map((cs) => cs.id));
  const customerIds = new Set((backup.data.customers ?? []).map((c) => c.id));
  const receivableIds = new Set((backup.data.customerReceivables ?? []).map((r) => r.id));
  const saleReturnIds = new Set((backup.data.saleReturns ?? []).map((sr) => sr.id));
  const inventoryCountIds = new Set((backup.data.inventoryCounts ?? []).map((ic) => ic.id));
  const operatorIds = new Set((backup.data.operators ?? []).map((o) => o.id));
  const receivablePaymentIds = new Set((backup.data.customerReceivablePayments ?? []).map((p) => p.id));
  const batchIds = new Set((backup.data.productBatches ?? []).map((b) => b.id));
  const commissionRuleIds = new Set((backup.data.commissionRules ?? []).map((r) => r.id));

  for (const s of backup.data.sales) {
    if (s.cashSessionId && !cashSessionIds.has(s.cashSessionId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Venda "${s.id}" referencia sessão de caixa inexistente (${s.cashSessionId}).`
      );
    }
    if (s.customerId && !customerIds.has(s.customerId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Venda "${s.id}" referencia cliente inexistente (${s.customerId}).`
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

  for (const rec of backup.data.customerReceivables ?? []) {
    if (!customerIds.has(rec.customerId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Parcela a receber "${rec.id}" referencia cliente inexistente (${rec.customerId}).`
      );
    }
  }

  for (const rp of backup.data.customerReceivablePayments ?? []) {
    if (!receivableIds.has(rp.receivableId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Recebimento "${rp.id}" referencia parcela inexistente (${rp.receivableId}).`
      );
    }
  }

  for (const sr of backup.data.saleReturns ?? []) {
    if (!saleIds.has(sr.saleId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Devolução de venda "${sr.id}" referencia venda inexistente (${sr.saleId}).`
      );
    }
  }

  for (const sri of backup.data.saleReturnItems ?? []) {
    if (!saleReturnIds.has(sri.returnId) || !saleItemIds.has(sri.saleItemId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Item de devolução de venda "${sri.id}" possui referência inválida.`
      );
    }
  }

  for (const ici of backup.data.inventoryCountItems ?? []) {
    if (!inventoryCountIds.has(ici.inventoryCountId) || !productIds.has(ici.productId)) {
      throw new AppError(
        400,
        'INVALID_BACKUP_REFERENCES',
        `Item de inventário "${ici.id}" possui referência inválida.`
      );
    }
  }

  for (const ci of backup.data.customerInteractions ?? []) {
    if (!customerIds.has(ci.customerId)) {
      throw new AppError(400, 'INVALID_BACKUP_REFERENCES', `Atendimento CRM "${ci.id}" referencia cliente inexistente.`);
    }
  }

  for (const cll of backup.data.customerCreditLimitLogs ?? []) {
    if (!customerIds.has(cll.customerId)) {
      throw new AppError(400, 'INVALID_BACKUP_REFERENCES', `Histórico de limite "${cll.id}" referencia cliente inexistente.`);
    }
  }

  for (const rn of backup.data.receivableRenegotiations ?? []) {
    if (!customerIds.has(rn.customerId)) {
      throw new AppError(400, 'INVALID_BACKUP_REFERENCES', `Renegociação "${rn.id}" referencia cliente inexistente.`);
    }
  }

  for (const rv of backup.data.customerReceivableReversals ?? []) {
    if (!receivablePaymentIds.has(rv.paymentId) || !receivableIds.has(rv.receivableId) || !customerIds.has(rv.customerId)) {
      throw new AppError(400, 'INVALID_BACKUP_REFERENCES', `Estorno "${rv.id}" possui referência inválida.`);
    }
  }

  for (const bm of backup.data.batchMovements ?? []) {
    if (!batchIds.has(bm.batchId) || !productIds.has(bm.productId)) {
      throw new AppError(400, 'INVALID_BACKUP_REFERENCES', `Movimentação de lote "${bm.id}" possui referência inválida.`);
    }
  }

  for (const sc of backup.data.salesCommissions ?? []) {
    if (!saleIds.has(sc.saleId) || !operatorIds.has(sc.operatorId)) {
      throw new AppError(400, 'INVALID_BACKUP_REFERENCES', `Comissão "${sc.id}" possui referência inválida.`);
    }
    if (sc.ruleId && !commissionRuleIds.has(sc.ruleId)) {
      throw new AppError(400, 'INVALID_BACKUP_REFERENCES', `Comissão "${sc.id}" referencia regra inexistente.`);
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
  counts: Record<string, number>;
}> {
  verifyBackupReferentialIntegrity(backup);

  return ctx.db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL pdv.allow_restore = 'on'`);

    // Delete in reverse foreign-key order
    await tx.delete(authSessions);
    await tx.delete(salesCommissions);
    await tx.delete(commissionRules);
    await tx.delete(salesGoals);
    await tx.delete(auditLogs);
    await tx.delete(notifications);
    await tx.delete(batchMovements);
    await tx.delete(productBatches);
    await tx.delete(inventoryCountItems);
    await tx.delete(inventoryCounts);
    await tx.delete(saleCancellations);
    await tx.delete(saleReturnItems);
    await tx.delete(saleReturns);
    await tx.delete(saleItemKitComponents);
    await tx.delete(productKitItems);
    await tx.delete(saleAppliedDiscounts);
    await tx.delete(promotions);
    await tx.delete(customerReceivableReversals);
    await tx.delete(receivableRenegotiations);
    await tx.delete(customerReceivablePayments);
    await tx.delete(customerReceivables);
    await tx.delete(customerCreditLimitLogs);
    await tx.delete(customerInteractions);
    await tx.delete(customerCreditLedger);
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
    await tx.delete(customers);
    await tx.delete(operators);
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

    const operatorList = backup.data.operators ?? [];
    if (operatorList.length > 0) {
      await tx.insert(operators).values(
        operatorList.map((op) => ({
          id: op.id,
          name: op.name,
          login: op.login ?? null,
          passwordHash: op.passwordHash ?? null,
          role: op.role,
          pinCode: op.pinCode,
          defaultCommissionPercent:
            typeof op.defaultCommissionPercent === 'number'
              ? op.defaultCommissionPercent.toFixed(2)
              : (op.defaultCommissionPercent ?? '0.00'),
          canCancelSale: op.canCancelSale,
          canRefundSale: op.canRefundSale,
          canOverrideDiscount: op.canOverrideDiscount,
          maxDiscountPercent:
            typeof op.maxDiscountPercent === 'number'
              ? op.maxDiscountPercent.toFixed(2)
              : op.maxDiscountPercent,
          canApproveInventory: op.canApproveInventory,
          canManagePromotions: op.canManagePromotions,
          canManageSettings: op.canManageSettings,
          canOpenCloseCash: op.canOpenCloseCash ?? false,
          canSell: op.canSell ?? true,
          canChangePrices: op.canChangePrices ?? false,
          canViewCostsMargins: op.canViewCostsMargins ?? false,
          canManageProducts: op.canManageProducts ?? false,
          canAdjustStock: op.canAdjustStock ?? false,
          canManageCustomers: op.canManageCustomers ?? true,
          canAuthorizeCredit: op.canAuthorizeCredit ?? false,
          canReceivePayments: op.canReceivePayments ?? true,
          canReversePayments: op.canReversePayments ?? false,
          canViewFinancialReports: op.canViewFinancialReports ?? false,
          canManageUsers: op.canManageUsers ?? false,
          canViewAuditLogs: op.canViewAuditLogs ?? false,
          canSellExpiredBatch: op.canSellExpiredBatch ?? false,
          canManageGoals: op.canManageGoals ?? false,
          canApproveCommissions: op.canApproveCommissions ?? false,
          canSendAnnouncements: op.canSendAnnouncements ?? false,
          active: op.active,
          createdAt: parseDateOrThrow(op.createdAt, 'operators.createdAt'),
          updatedAt: parseDateOrThrow(op.updatedAt, 'operators.updatedAt'),
        }))
      );
    }

    const customerList = backup.data.customers ?? [];
    if (customerList.length > 0) {
      await tx.insert(customers).values(
        customerList.map((c) => ({
          id: c.id,
          personType: c.personType ?? 'pf',
          name: c.name,
          tradeName: c.tradeName ?? null,
          document: c.document,
          birthDate: c.birthDate ?? null,
          phone: c.phone,
          whatsapp: c.whatsapp,
          email: c.email,
          address: c.address,
          addressZip: c.addressZip ?? null,
          addressStreet: c.addressStreet ?? null,
          addressNumber: c.addressNumber ?? null,
          addressComplement: c.addressComplement ?? null,
          addressNeighborhood: c.addressNeighborhood ?? null,
          addressCity: c.addressCity ?? null,
          addressState: c.addressState ?? null,
          notes: c.notes,
          creditLimitCents: c.creditLimitCents,
          storeCreditCents: c.storeCreditCents,
          active: c.active,
          createdAt: parseDateOrThrow(c.createdAt, 'customers.createdAt'),
          updatedAt: parseDateOrThrow(c.updatedAt, 'customers.updatedAt'),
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
          isKit: p.isKit ?? false,
          trackBatches: p.trackBatches ?? false,
          imageDataUrl: p.imageDataUrl ?? null,
          comboValidFrom: p.comboValidFrom ?? null,
          comboValidTo: p.comboValidTo ?? null,
          createdAt: parseDateOrThrow(p.createdAt, 'products.createdAt'),
          updatedAt: parseDateOrThrow(p.updatedAt, 'products.updatedAt'),
        }))
      );
    }

    const kitItemList = backup.data.productKitItems ?? [];
    if (kitItemList.length > 0) {
      await tx.insert(productKitItems).values(
        kitItemList.map((k) => ({
          id: k.id,
          kitProductId: k.kitProductId,
          componentProductId: k.componentProductId,
          qty: k.qty,
          createdAt: parseDateOrThrow(k.createdAt, 'productKitItems.createdAt'),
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

    const promoList = backup.data.promotions ?? [];
    if (promoList.length > 0) {
      await tx.insert(promotions).values(
        promoList.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          promoType: p.promoType,
          scope: p.scope,
          productId: p.productId,
          categoryName: p.categoryName,
          discountPercent:
            p.discountPercent !== null
              ? typeof p.discountPercent === 'number'
                ? p.discountPercent.toFixed(2)
                : p.discountPercent
              : null,
          discountCents: p.discountCents,
          promotionalPriceCents: p.promotionalPriceCents,
          buyQty: p.buyQty,
          getQty: p.getQty,
          progressiveTiersJson: p.progressiveTiersJson ?? null,
          startsAt: p.startsAt ? parseDateOrThrow(p.startsAt, 'promotions.startsAt') : null,
          endsAt: p.endsAt ? parseDateOrThrow(p.endsAt, 'promotions.endsAt') : null,
          usageLimit: p.usageLimit,
          usageCount: p.usageCount,
          priority: p.priority,
          combinable: p.combinable,
          incompatibleGroup: p.incompatibleGroup,
          validDaysJson: p.validDaysJson ?? null,
          validStartTime: p.validStartTime ?? null,
          validEndTime: p.validEndTime ?? null,
          minQty: p.minQty ?? null,
          minOrderCents: p.minOrderCents ?? null,
          limitPerCustomer: p.limitPerCustomer ?? null,
          allowManualCombine: p.allowManualCombine ?? true,
          status: p.status ?? 'active',
          active: p.active,
          createdAt: parseDateOrThrow(p.createdAt, 'promotions.createdAt'),
          updatedAt: parseDateOrThrow(p.updatedAt, 'promotions.updatedAt'),
        }))
      );
    }

    if (backup.data.sales.length > 0) {
      await tx.insert(sales).values(
        backup.data.sales.map((s) => ({
          id: s.id,
          saleNumber: s.saleNumber ?? null,
          soldAt: parseDateOrThrow(s.soldAt, 'sales.soldAt'),
          subtotalCents: s.subtotalCents,
          discountPercent:
            typeof s.discountPercent === 'number'
              ? s.discountPercent.toFixed(2)
              : s.discountPercent,
          discountCents: s.discountCents,
          promotionDiscountCents: s.promotionDiscountCents ?? 0,
          manualDiscountCents: s.manualDiscountCents ?? 0,
          appliedPromotionsJson: s.appliedPromotionsJson ?? [],
          totalCents: s.totalCents,
          paymentMethod: s.paymentMethod,
          amountReceivedCents: s.amountReceivedCents,
          changeCents: s.changeCents,
          status: s.status,
          cashSessionId: s.cashSessionId ?? null,
          customerId: s.customerId ?? null,
          customerName: s.customerName ?? null,
          operatorId: s.operatorId ?? null,
          operatorName: s.operatorName ?? null,
          returnedCents: s.returnedCents ?? 0,
          cancelledAt: s.cancelledAt ? parseDateOrThrow(s.cancelledAt, 'sales.cancelledAt') : null,
          cancelReason: s.cancelReason ?? null,
          cancelledBy: s.cancelledBy ?? null,
          downPaymentCents: s.downPaymentCents ?? 0,
          downPaymentMethod: s.downPaymentMethod ?? null,
          financedCents: s.financedCents ?? 0,
          creditIntervalDays: s.creditIntervalDays ?? 30,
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
          returnedQty: si.returnedQty ?? 0,
          promotionDiscountCents: si.promotionDiscountCents ?? 0,
          isKit: si.isKit ?? false,
        }))
      );
    }

    const saleKitCompList = backup.data.saleItemKitComponents ?? [];
    if (saleKitCompList.length > 0) {
      await tx.insert(saleItemKitComponents).values(
        saleKitCompList.map((sk) => ({
          id: sk.id,
          saleItemId: sk.saleItemId,
          kitProductId: sk.kitProductId,
          componentProductId: sk.componentProductId,
          componentName: sk.componentName,
          qtyPerKit: sk.qtyPerKit,
          totalQty: sk.totalQty,
          unitCostCents: sk.unitCostCents,
          createdAt: parseDateOrThrow(sk.createdAt, 'saleItemKitComponents.createdAt'),
        }))
      );
    }

    const saleAppliedList = backup.data.saleAppliedDiscounts ?? [];
    if (saleAppliedList.length > 0) {
      await tx.insert(saleAppliedDiscounts).values(
        saleAppliedList.map((d) => ({
          id: d.id,
          saleId: d.saleId,
          promotionId: d.promotionId,
          discountSource: d.discountSource,
          description: d.description,
          discountCents: d.discountCents,
          operatorId: d.operatorId,
          createdAt: parseDateOrThrow(d.createdAt, 'saleAppliedDiscounts.createdAt'),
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

    const saleReturnList = backup.data.saleReturns ?? [];
    if (saleReturnList.length > 0) {
      await tx.insert(saleReturns).values(
        saleReturnList.map((sr) => ({
          id: sr.id,
          saleId: sr.saleId,
          customerId: sr.customerId,
          returnType: sr.returnType,
          reason: sr.reason,
          responsible: sr.responsible,
          operatorId: sr.operatorId,
          refundMethod: sr.refundMethod,
          totalReturnedCents: sr.totalReturnedCents,
          refundAmountCents: sr.refundAmountCents,
          storeCreditCents: sr.storeCreditCents,
          exchangeSaleId: sr.exchangeSaleId,
          exchangeDifferenceCents: sr.exchangeDifferenceCents,
          cashSessionId: sr.cashSessionId,
          idempotencyKey: sr.idempotencyKey,
          createdAt: parseDateOrThrow(sr.createdAt, 'saleReturns.createdAt'),
        }))
      );
    }

    const saleReturnItemList = backup.data.saleReturnItems ?? [];
    if (saleReturnItemList.length > 0) {
      await tx.insert(saleReturnItems).values(
        saleReturnItemList.map((sri) => ({
          id: sri.id,
          returnId: sri.returnId,
          saleItemId: sri.saleItemId,
          productId: sri.productId,
          productName: sri.productName,
          qty: sri.qty,
          unitPriceCents: sri.unitPriceCents,
          lineTotalCents: sri.lineTotalCents,
          restock: sri.restock,
          destination: sri.destination ?? 'restock',
        }))
      );
    }

    const saleCancelList = backup.data.saleCancellations ?? [];
    if (saleCancelList.length > 0) {
      await tx.insert(saleCancellations).values(
        saleCancelList.map((sc) => ({
          id: sc.id,
          saleId: sc.saleId,
          reason: sc.reason,
          operatorId: sc.operatorId,
          operatorName: sc.operatorName,
          refundMethod: sc.refundMethod,
          refundAmountCents: sc.refundAmountCents,
          restocked: sc.restocked,
          cashSessionId: sc.cashSessionId,
          idempotencyKey: sc.idempotencyKey,
          createdAt: parseDateOrThrow(sc.createdAt, 'saleCancellations.createdAt'),
        }))
      );
    }

    const customerInteractionList = backup.data.customerInteractions ?? [];
    if (customerInteractionList.length > 0) {
      await tx.insert(customerInteractions).values(
        customerInteractionList.map((ci) => ({
          id: ci.id,
          customerId: ci.customerId,
          interactionType: ci.interactionType,
          summary: ci.summary,
          details: ci.details ?? null,
          operatorId: ci.operatorId ?? null,
          operatorName: ci.operatorName,
          createdAt: parseDateOrThrow(ci.createdAt, 'customerInteractions.createdAt'),
        }))
      );
    }

    const creditLimitLogList = backup.data.customerCreditLimitLogs ?? [];
    if (creditLimitLogList.length > 0) {
      await tx.insert(customerCreditLimitLogs).values(
        creditLimitLogList.map((cll) => ({
          id: cll.id,
          customerId: cll.customerId,
          previousLimitCents: cll.previousLimitCents,
          newLimitCents: cll.newLimitCents,
          reason: cll.reason,
          operatorId: cll.operatorId ?? null,
          operatorName: cll.operatorName,
          createdAt: parseDateOrThrow(cll.createdAt, 'customerCreditLimitLogs.createdAt'),
        }))
      );
    }

    const creditLedgerList = backup.data.customerCreditLedger ?? [];
    if (creditLedgerList.length > 0) {
      await tx.insert(customerCreditLedger).values(
        creditLedgerList.map((cl) => ({
          id: cl.id,
          customerId: cl.customerId,
          entryType: cl.entryType,
          amountCents: cl.amountCents,
          balanceAfterCents: cl.balanceAfterCents,
          referenceType: cl.referenceType,
          referenceId: cl.referenceId,
          note: cl.note,
          createdAt: parseDateOrThrow(cl.createdAt, 'customerCreditLedger.createdAt'),
        }))
      );
    }

    const receivableList = backup.data.customerReceivables ?? [];
    if (receivableList.length > 0) {
      await tx.insert(customerReceivables).values(
        receivableList.map((r) => ({
          id: r.id,
          saleId: r.saleId,
          customerId: r.customerId,
          installmentNumber: r.installmentNumber,
          totalInstallments: r.totalInstallments,
          description: r.description,
          dueDate: r.dueDate,
          originalAmountCents: r.originalAmountCents,
          paidAmountCents: r.paidAmountCents,
          status: r.status,
          paidAt: r.paidAt ? parseDateOrThrow(r.paidAt, 'customerReceivables.paidAt') : null,
          notes: r.notes,
          renegotiatedFromId: r.renegotiatedFromId ?? null,
          renegotiatedIntoId: r.renegotiatedIntoId ?? null,
          createdAt: parseDateOrThrow(r.createdAt, 'customerReceivables.createdAt'),
          updatedAt: parseDateOrThrow(r.updatedAt, 'customerReceivables.updatedAt'),
        }))
      );
    }

    const receivablePayList = backup.data.customerReceivablePayments ?? [];
    if (receivablePayList.length > 0) {
      await tx.insert(customerReceivablePayments).values(
        receivablePayList.map((rp) => ({
          id: rp.id,
          receivableId: rp.receivableId,
          paymentDate: parseDateOrThrow(rp.paymentDate, 'customerReceivablePayments.paymentDate'),
          method: rp.method,
          amountCents: rp.amountCents,
          principalCents: rp.principalCents || rp.amountCents,
          interestCents: rp.interestCents ?? 0,
          fineCents: rp.fineCents ?? 0,
          discountCents: rp.discountCents ?? 0,
          operatorId: rp.operatorId ?? null,
          operatorName: rp.operatorName ?? null,
          note: rp.note,
          idempotencyKey: rp.idempotencyKey,
          createdAt: parseDateOrThrow(rp.createdAt, 'customerReceivablePayments.createdAt'),
        }))
      );
    }

    const renegotiationList = backup.data.receivableRenegotiations ?? [];
    if (renegotiationList.length > 0) {
      await tx.insert(receivableRenegotiations).values(
        renegotiationList.map((rn) => ({
          id: rn.id,
          customerId: rn.customerId,
          originalReceivableIdsJson: rn.originalReceivableIdsJson ?? [],
          originalRemainingCents: rn.originalRemainingCents,
          discountCents: rn.discountCents,
          interestCents: rn.interestCents,
          newTotalCents: rn.newTotalCents,
          installmentsCount: rn.installmentsCount,
          firstDueDate: rn.firstDueDate,
          intervalDays: rn.intervalDays,
          reason: rn.reason,
          operatorId: rn.operatorId ?? null,
          operatorName: rn.operatorName,
          createdAt: parseDateOrThrow(rn.createdAt, 'receivableRenegotiations.createdAt'),
        }))
      );
    }

    const reversalList = backup.data.customerReceivableReversals ?? [];
    if (reversalList.length > 0) {
      await tx.insert(customerReceivableReversals).values(
        reversalList.map((rv) => ({
          id: rv.id,
          paymentId: rv.paymentId,
          receivableId: rv.receivableId,
          customerId: rv.customerId,
          reversedAmountCents: rv.reversedAmountCents,
          reversedPrincipalCents: rv.reversedPrincipalCents,
          reason: rv.reason,
          operatorId: rv.operatorId ?? null,
          operatorName: rv.operatorName,
          idempotencyKey: rv.idempotencyKey ?? null,
          createdAt: parseDateOrThrow(rv.createdAt, 'customerReceivableReversals.createdAt'),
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

    const invCountList = backup.data.inventoryCounts ?? [];
    if (invCountList.length > 0) {
      await tx.insert(inventoryCounts).values(
        invCountList.map((ic) => ({
          id: ic.id,
          title: ic.title,
          scope: ic.scope,
          categoryFilter: ic.categoryFilter,
          status: ic.status,
          openedBy: ic.openedBy,
          approvedBy: ic.approvedBy,
          openedAt: parseDateOrThrow(ic.openedAt, 'inventoryCounts.openedAt'),
          approvedAt: ic.approvedAt ? parseDateOrThrow(ic.approvedAt, 'inventoryCounts.approvedAt') : null,
          notes: ic.notes,
          approveIdempotencyKey: ic.approveIdempotencyKey,
          createdAt: parseDateOrThrow(ic.createdAt, 'inventoryCounts.createdAt'),
          updatedAt: parseDateOrThrow(ic.updatedAt, 'inventoryCounts.updatedAt'),
        }))
      );
    }

    const invItemList = backup.data.inventoryCountItems ?? [];
    if (invItemList.length > 0) {
      await tx.insert(inventoryCountItems).values(
        invItemList.map((ici) => ({
          id: ici.id,
          inventoryCountId: ici.inventoryCountId,
          productId: ici.productId,
          productName: ici.productName,
          productSku: ici.productSku,
          snapshotStock: ici.snapshotStock,
          countedStock: ici.countedStock,
          concurrentDeltaAtApproval: ici.concurrentDeltaAtApproval,
          systemStockAtApproval: ici.systemStockAtApproval,
          difference: ici.difference,
          reason: ici.reason,
          adjusted: ici.adjusted,
          recountsJson: (ici.recountsJson ?? []) as unknown[],
          updatedAt: parseDateOrThrow(ici.updatedAt, 'inventoryCountItems.updatedAt'),
        }))
      );
    }

    const batchList = backup.data.productBatches ?? [];
    if (batchList.length > 0) {
      await tx.insert(productBatches).values(
        batchList.map((pb) => ({
          id: pb.id,
          productId: pb.productId,
          batchNumber: pb.batchNumber,
          qty: pb.qty,
          initialQty: pb.initialQty,
          unitCostCents: pb.unitCostCents ?? null,
          manufactureDate: pb.manufactureDate,
          expiryDate: pb.expiryDate,
          supplierId: pb.supplierId,
          purchaseId: pb.purchaseId,
          notes: pb.notes,
          active: pb.active,
          createdAt: parseDateOrThrow(pb.createdAt, 'productBatches.createdAt'),
          updatedAt: parseDateOrThrow(pb.updatedAt, 'productBatches.updatedAt'),
        }))
      );
    }

    const batchMovementList = backup.data.batchMovements ?? [];
    if (batchMovementList.length > 0) {
      await tx.insert(batchMovements).values(
        batchMovementList.map((bm) => ({
          id: bm.id,
          batchId: bm.batchId,
          productId: bm.productId,
          movementType: bm.movementType,
          qtyDelta: bm.qtyDelta,
          previousQty: bm.previousQty,
          newQty: bm.newQty,
          referenceType: bm.referenceType,
          referenceId: bm.referenceId,
          operatorId: bm.operatorId ?? null,
          operatorName: bm.operatorName ?? null,
          reason: bm.reason ?? null,
          createdAt: parseDateOrThrow(bm.createdAt, 'batchMovements.createdAt'),
        }))
      );
    }

    const salesGoalList = backup.data.salesGoals ?? [];
    if (salesGoalList.length > 0) {
      await tx.insert(salesGoals).values(
        salesGoalList.map((g) => ({
          id: g.id,
          title: g.title,
          goalType: g.goalType,
          operatorId: g.operatorId,
          categoryName: g.categoryName,
          periodType: g.periodType,
          startsAt: g.startsAt,
          endsAt: g.endsAt,
          targetCents: g.targetCents,
          active: g.active,
          createdAt: parseDateOrThrow(g.createdAt, 'salesGoals.createdAt'),
          updatedAt: parseDateOrThrow(g.updatedAt, 'salesGoals.updatedAt'),
        }))
      );
    }

    const commissionRuleList = backup.data.commissionRules ?? [];
    if (commissionRuleList.length > 0) {
      await tx.insert(commissionRules).values(
        commissionRuleList.map((r) => ({
          id: r.id,
          name: r.name,
          scope: r.scope,
          operatorId: r.operatorId,
          categoryName: r.categoryName,
          productId: r.productId,
          ratePercent:
            typeof r.ratePercent === 'number' ? r.ratePercent.toFixed(2) : r.ratePercent,
          priority: r.priority,
          active: r.active,
          createdAt: parseDateOrThrow(r.createdAt, 'commissionRules.createdAt'),
          updatedAt: parseDateOrThrow(r.updatedAt, 'commissionRules.updatedAt'),
        }))
      );
    }

    const salesCommissionList = backup.data.salesCommissions ?? [];
    if (salesCommissionList.length > 0) {
      await tx.insert(salesCommissions).values(
        salesCommissionList.map((sc) => ({
          id: sc.id,
          saleId: sc.saleId,
          operatorId: sc.operatorId,
          operatorName: sc.operatorName,
          ruleId: sc.ruleId,
          ratePercent:
            typeof sc.ratePercent === 'number' ? sc.ratePercent.toFixed(2) : sc.ratePercent,
          saleNetCents: sc.saleNetCents,
          commissionCents: sc.commissionCents,
          reversedCents: sc.reversedCents,
          status: sc.status,
          approvedBy: sc.approvedBy,
          approvedAt: sc.approvedAt ? parseDateOrThrow(sc.approvedAt, 'salesCommissions.approvedAt') : null,
          paidAt: sc.paidAt ? parseDateOrThrow(sc.paidAt, 'salesCommissions.paidAt') : null,
          financialEntryId: sc.financialEntryId,
          note: sc.note,
          createdAt: parseDateOrThrow(sc.createdAt, 'salesCommissions.createdAt'),
          updatedAt: parseDateOrThrow(sc.updatedAt, 'salesCommissions.updatedAt'),
        }))
      );
    }

    const notificationList = backup.data.notifications ?? [];
    if (notificationList.length > 0) {
      await tx.insert(notifications).values(
        notificationList.map((n) => ({
          id: n.id,
          eventKey: n.eventKey,
          category: n.category,
          severity: n.severity,
          title: n.title,
          message: n.message,
          referenceType: n.referenceType,
          referenceId: n.referenceId,
          targetOperatorId: n.targetOperatorId ?? null,
          targetRole: n.targetRole ?? null,
          isManual: n.isManual ?? false,
          createdBy: n.createdBy ?? null,
          isRead: n.isRead,
          readAt: n.readAt ? parseDateOrThrow(n.readAt, 'notifications.readAt') : null,
          dismissed: n.dismissed,
          createdAt: parseDateOrThrow(n.createdAt, 'notifications.createdAt'),
          updatedAt: parseDateOrThrow(n.updatedAt, 'notifications.updatedAt'),
        }))
      );
    }

    const auditList = backup.data.auditLogs ?? [];
    if (auditList.length > 0) {
      await tx.insert(auditLogs).values(
        auditList.map((a) => ({
          id: a.id,
          module: a.module ?? 'general',
          action: a.action,
          entityType: a.entityType,
          entityId: a.entityId,
          operatorId: a.operatorId,
          operatorName: a.operatorName,
          summary: a.summary,
          detailsJson: (a.detailsJson ?? {}) as Record<string, unknown>,
          previousValuesJson: (a.previousValuesJson ?? null) as Record<string, unknown> | null,
          newValuesJson: (a.newValuesJson ?? null) as Record<string, unknown> | null,
          reason: a.reason ?? null,
          outcome: a.outcome ?? 'success',
          technicalContext: (a.technicalContext ?? null) as Record<string, unknown> | null,
          createdAt: parseDateOrThrow(a.createdAt, 'auditLogs.createdAt'),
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
        operators: operatorList.length,
        customers: customerList.length,
        customerInteractions: customerInteractionList.length,
        customerCreditLimitLogs: creditLimitLogList.length,
        customerReceivables: receivableList.length,
        customerReceivableReversals: reversalList.length,
        receivableRenegotiations: renegotiationList.length,
        promotions: promoList.length,
        productKitItems: kitItemList.length,
        saleReturns: saleReturnList.length,
        saleCancellations: saleCancelList.length,
        inventoryCounts: invCountList.length,
        productBatches: batchList.length,
        batchMovements: batchMovementList.length,
        salesGoals: salesGoalList.length,
        commissionRules: commissionRuleList.length,
        salesCommissions: salesCommissionList.length,
        notifications: notificationList.length,
        auditLogs: auditList.length,
      },
    };
  });
}

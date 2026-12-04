import { desc, eq, inArray } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  categories,
  financialEntries,
  payments,
  products,
  saleItems,
  sales,
  stockMovements,
} from '../db/schema';
import { centsToReais } from '../utils/money';
import {
  buildReconciliationByMethod,
  resolveDateRange,
  toLocalIsoDate,
  type PaymentMethodReconciliationDTO,
} from './cash.service';
import { getCashFlowReport } from './financial.service';
import { getPayablesSummary } from './payables.service';
import { getInventorySummary, resolveStockStatus } from './products.service';

export interface DreReportDTO {
  preset: string;
  startDate: string;
  endDate: string;
  grossRevenueCents: number;
  grossRevenue: number;
  salesGrossRevenueCents: number;
  salesGrossRevenue: number;
  otherRevenueCents: number;
  otherRevenue: number;
  discountsCents: number;
  discounts: number;
  netRevenueCents: number;
  netRevenue: number;
  salesNetRevenueCents: number;
  salesNetRevenue: number;
  cogsCents: number;
  cogs: number;
  grossProfitCents: number;
  grossProfit: number;
  grossMarginPercent: number | null;
  operatingExpensesCents: number;
  operatingExpenses: number;
  operatingExpensesPaidCents: number;
  operatingExpensesPaid: number;
  operatingExpensesPendingCents: number;
  operatingExpensesPending: number;
  operatingExpensesByCategory: {
    category: string;
    amountCents: number;
    amount: number;
  }[];
  operatingResultCents: number;
  operatingResult: number;
  operatingMarginPercent: number | null;
  isCogsComplete: boolean;
  totalSoldUnits: number;
  costedUnits: number;
  uncostedUnits: number;
  uncostedItemsCount: number;
  costCoveragePercent: number;
  uncostedProducts: {
    productId: string | null;
    productName: string;
    qty: number;
    revenueCents: number;
    revenue: number;
  }[];
}

export interface ProductPerformanceItemDTO {
  productId: string | null;
  productName: string;
  sku: string;
  category: string;
  qtySold: number;
  grossRevenueCents: number;
  grossRevenue: number;
  netRevenueCents: number;
  netRevenue: number;
  cogsCents: number | null;
  cogs: number | null;
  estimatedGrossProfitCents: number | null;
  estimatedGrossProfit: number | null;
  estimatedMarginPercent: number | null;
  hasIncompleteCost: boolean;
  uncostedUnits: number;
}

export interface ManagementReportsDTO {
  preset: string;
  startDate: string;
  endDate: string;
  salesReport: {
    salesCount: number;
    grossRevenueCents: number;
    grossRevenue: number;
    discountsCents: number;
    discounts: number;
    netRevenueCents: number;
    netRevenue: number;
    averageTicketCents: number;
    averageTicket: number;
    receivedImmediatelyCents: number;
    receivedImmediately: number;
    pendingSettlementCents: number;
    pendingSettlement: number;
    byPaymentMethod: PaymentMethodReconciliationDTO[];
  };
  productsReport: {
    totalProductsSoldCount: number;
    totalUnitsSold: number;
    incompleteCostProductsCount: number;
    topSelling: ProductPerformanceItemDTO[];
    leastSelling: ProductPerformanceItemDTO[];
    allSoldProducts: ProductPerformanceItemDTO[];
  };
  financialReport: {
    totalRevenuesAccrualCents: number;
    totalRevenuesAccrual: number;
    totalOperationalExpensesAccrualCents: number;
    totalOperationalExpensesAccrual: number;
    pendingOperationalExpensesCents: number;
    pendingOperationalExpenses: number;
    openPayablesTotalCents: number;
    openPayablesTotal: number;
    overduePayablesTotalCents: number;
    overduePayablesTotal: number;
    cashFlowNetInPeriodCents: number;
    cashFlowNetInPeriod: number;
    cashFlowFinalBalanceCents: number;
    cashFlowFinalBalance: number;
    estimatedOperatingResultCents: number;
    estimatedOperatingResult: number;
    isResultEstimateIncomplete: boolean;
  };
  stockReport: {
    totalProducts: number;
    activeProducts: number;
    totalUnitsInStock: number;
    estimatedInventoryCostCents: number;
    estimatedInventoryCost: number;
    estimatedInventorySaleCents: number;
    estimatedInventorySale: number;
    knownCostProductsCount: number;
    unknownCostProductsCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    lowStockProducts: {
      id: string;
      name: string;
      sku: string;
      stock: number;
      minStock: number;
      unit: string;
      stockStatus: string;
    }[];
    outOfStockProducts: {
      id: string;
      name: string;
      sku: string;
      stock: number;
      minStock: number;
      unit: string;
    }[];
    mostMovedProducts: {
      productId: string;
      productName: string;
      sku: string;
      movementsCount: number;
      totalEntriesQty: number;
      totalExitsQty: number;
      totalMovedAbsQty: number;
    }[];
  };
}

export async function getDreReport(
  ctx: DatabaseContext,
  options: {
    preset?: string;
    startDate?: string;
    endDate?: string;
    referenceDate?: string;
  } = {}
): Promise<DreReportDTO> {
  const range = resolveDateRange({
    preset: options.preset ?? 'thisMonth',
    startDate: options.startDate,
    endDate: options.endDate,
    referenceDate: options.referenceDate,
  });

  const [completedSales, allProducts, allEntries] = await Promise.all([
    ctx.db
      .select()
      .from(sales)
      .where(inArray(sales.status, ['completed', 'partially_returned', 'returned'])),
    ctx.db.select().from(products),
    ctx.db.select().from(financialEntries),
  ]);

  const periodSales = completedSales.filter((s) => {
    const iso = toLocalIsoDate(s.soldAt);
    return iso >= range.startDate && iso <= range.endDate;
  });

  const periodSaleIds = periodSales.map((s) => s.id);
  const periodSaleItems =
    periodSaleIds.length > 0
      ? await ctx.db
          .select()
          .from(saleItems)
          .where(inArray(saleItems.saleId, periodSaleIds))
      : [];

  const productCostMap = new Map<string, number | null>();
  for (const p of allProducts) {
    productCostMap.set(p.id, p.costPriceCents);
  }

  let salesGrossRevenueCents = 0;
  let discountsCents = 0;
  let salesNetRevenueCents = 0;
  for (const s of periodSales) {
    const netRatio = s.totalCents > 0 ? Math.max(0, s.totalCents - s.returnedCents) / s.totalCents : 1;
    salesGrossRevenueCents += Math.round(s.subtotalCents * netRatio);
    discountsCents += Math.round(s.discountCents * netRatio);
    salesNetRevenueCents += Math.max(0, s.totalCents - s.returnedCents);
  }

  let cogsCents = 0;
  let totalSoldUnits = 0;
  let costedUnits = 0;
  let uncostedUnits = 0;
  let uncostedItemsCount = 0;
  const uncostedMap = new Map<
    string,
    { productId: string | null; productName: string; qty: number; revenueCents: number }
  >();

  for (const item of periodSaleItems) {
    const netQty = Math.max(0, item.qty - item.returnedQty);
    if (netQty <= 0) continue;
    totalSoldUnits += netQty;
    const resolvedUnitCost =
      item.unitCostCents !== null && item.unitCostCents !== undefined
        ? item.unitCostCents
        : item.productId
          ? (productCostMap.get(item.productId) ?? null)
          : null;

    if (resolvedUnitCost === null) {
      uncostedUnits += netQty;
      uncostedItemsCount += 1;
      const key = item.productId ?? item.productName;
      const prev = uncostedMap.get(key) ?? {
        productId: item.productId,
        productName: item.productName,
        qty: 0,
        revenueCents: 0,
      };
      prev.qty += netQty;
      prev.revenueCents += Math.round((item.lineTotalCents * netQty) / item.qty);
      uncostedMap.set(key, prev);
    } else {
      costedUnits += netQty;
      cogsCents += resolvedUnitCost * netQty;
    }
  }

  let otherRevenueCents = 0;
  let operatingExpensesCents = 0;
  let operatingExpensesPaidCents = 0;
  let operatingExpensesPendingCents = 0;
  const expensesByCategoryMap = new Map<string, number>();

  for (const entry of allEntries) {
    if (entry.status === 'cancelled') continue;
    if (entry.competenceDate < range.startDate || entry.competenceDate > range.endDate) continue;

    if (entry.entryType === 'revenue') {
      if (entry.originType !== 'customer_receivable_payment') {
        otherRevenueCents += entry.amountCents;
      }
    } else if (entry.entryType === 'expense') {
      operatingExpensesCents += entry.amountCents;
      if (entry.status === 'paid') operatingExpensesPaidCents += entry.amountCents;
      if (entry.status === 'pending') operatingExpensesPendingCents += entry.amountCents;
      expensesByCategoryMap.set(
        entry.category,
        (expensesByCategoryMap.get(entry.category) ?? 0) + entry.amountCents
      );
    }
  }

  const grossRevenueCents = salesGrossRevenueCents + otherRevenueCents;
  const netRevenueCents = salesNetRevenueCents + otherRevenueCents;
  const grossProfitCents = netRevenueCents - cogsCents;
  const operatingResultCents = grossProfitCents - operatingExpensesCents;

  const grossMarginPercent =
    netRevenueCents > 0
      ? Math.round((grossProfitCents / netRevenueCents) * 10000) / 100
      : null;
  const operatingMarginPercent =
    netRevenueCents > 0
      ? Math.round((operatingResultCents / netRevenueCents) * 10000) / 100
      : null;

  const costCoveragePercent =
    totalSoldUnits > 0 ? Math.round((costedUnits / totalSoldUnits) * 10000) / 100 : 100;

  return {
    preset: range.preset,
    startDate: range.startDate,
    endDate: range.endDate,
    grossRevenueCents,
    grossRevenue: centsToReais(grossRevenueCents),
    salesGrossRevenueCents,
    salesGrossRevenue: centsToReais(salesGrossRevenueCents),
    otherRevenueCents,
    otherRevenue: centsToReais(otherRevenueCents),
    discountsCents,
    discounts: centsToReais(discountsCents),
    netRevenueCents,
    netRevenue: centsToReais(netRevenueCents),
    salesNetRevenueCents,
    salesNetRevenue: centsToReais(salesNetRevenueCents),
    cogsCents,
    cogs: centsToReais(cogsCents),
    grossProfitCents,
    grossProfit: centsToReais(grossProfitCents),
    grossMarginPercent,
    operatingExpensesCents,
    operatingExpenses: centsToReais(operatingExpensesCents),
    operatingExpensesPaidCents,
    operatingExpensesPaid: centsToReais(operatingExpensesPaidCents),
    operatingExpensesPendingCents,
    operatingExpensesPending: centsToReais(operatingExpensesPendingCents),
    operatingExpensesByCategory: Array.from(expensesByCategoryMap.entries())
      .map(([category, amountCents]) => ({
        category,
        amountCents,
        amount: centsToReais(amountCents),
      }))
      .sort((a, b) => b.amountCents - a.amountCents),
    operatingResultCents,
    operatingResult: centsToReais(operatingResultCents),
    operatingMarginPercent,
    isCogsComplete: uncostedItemsCount === 0,
    totalSoldUnits,
    costedUnits,
    uncostedUnits,
    uncostedItemsCount,
    costCoveragePercent,
    uncostedProducts: Array.from(uncostedMap.values()).map((u) => ({
      ...u,
      revenue: centsToReais(u.revenueCents),
    })),
  };
}

export async function getManagementReports(
  ctx: DatabaseContext,
  options: {
    preset?: string;
    startDate?: string;
    endDate?: string;
    referenceDate?: string;
  } = {}
): Promise<ManagementReportsDTO> {
  const range = resolveDateRange({
    preset: options.preset ?? 'thisMonth',
    startDate: options.startDate,
    endDate: options.endDate,
    referenceDate: options.referenceDate,
  });

  const [
    completedSales,
    allProducts,
    allCategories,
    allMovements,
    dre,
    cashFlow,
    payablesSummary,
    inventorySummary,
  ] = await Promise.all([
    ctx.db
      .select()
      .from(sales)
      .where(inArray(sales.status, ['completed', 'partially_returned', 'returned'])),
    ctx.db.select().from(products),
    ctx.db.select().from(categories),
    ctx.db.select().from(stockMovements).orderBy(desc(stockMovements.createdAt)),
    getDreReport(ctx, range),
    getCashFlowReport(ctx, range),
    getPayablesSummary(ctx, options.referenceDate),
    getInventorySummary(ctx),
  ]);

  const categoryNameMap = new Map<string, string>();
  for (const c of allCategories) categoryNameMap.set(c.id, c.name);

  const productMap = new Map<string, typeof products.$inferSelect>();
  for (const p of allProducts) productMap.set(p.id, p);

  const periodSales = completedSales.filter((s) => {
    const iso = toLocalIsoDate(s.soldAt);
    return iso >= range.startDate && iso <= range.endDate;
  });

  const saleRatioMap = new Map<string, number>();
  for (const s of periodSales) {
    saleRatioMap.set(s.id, s.subtotalCents > 0 ? s.totalCents / s.subtotalCents : 1);
  }

  const periodSaleIds = periodSales.map((s) => s.id);
  const [periodPayments, periodSaleItems] =
    periodSaleIds.length > 0
      ? await Promise.all([
          ctx.db
            .select({
              saleId: payments.saleId,
              method: payments.method,
              amountCents: payments.amountCents,
            })
            .from(payments)
            .where(inArray(payments.saleId, periodSaleIds)),
          ctx.db
            .select()
            .from(saleItems)
            .where(inArray(saleItems.saleId, periodSaleIds)),
        ])
      : [[], []];

  const rec = buildReconciliationByMethod(periodPayments);
  const salesGross = periodSales.reduce((acc, s) => {
    const r = s.totalCents > 0 ? Math.max(0, s.totalCents - s.returnedCents) / s.totalCents : 1;
    return acc + Math.round(s.subtotalCents * r);
  }, 0);
  const salesDiscounts = periodSales.reduce((acc, s) => {
    const r = s.totalCents > 0 ? Math.max(0, s.totalCents - s.returnedCents) / s.totalCents : 1;
    return acc + Math.round(s.discountCents * r);
  }, 0);
  const salesNet = periodSales.reduce(
    (acc, s) => acc + Math.max(0, s.totalCents - s.returnedCents),
    0
  );
  const averageTicketCents =
    periodSales.length > 0 ? Math.round(salesNet / periodSales.length) : 0;

  // Product performance aggregation
  const prodPerfMap = new Map<
    string,
    {
      productId: string | null;
      productName: string;
      sku: string;
      category: string;
      qtySold: number;
      grossRevenueCents: number;
      netRevenueCents: number;
      knownCogsCents: number;
      uncostedUnits: number;
    }
  >();

  let totalUnitsSold = 0;
  for (const item of periodSaleItems) {
    const netQty = Math.max(0, item.qty - item.returnedQty);
    if (netQty <= 0) continue;

    totalUnitsSold += netQty;
    const prod = item.productId ? productMap.get(item.productId) : undefined;
    const key = item.productId ?? `name:${item.productName}`;
    const ratio = saleRatioMap.get(item.saleId) ?? 1;
    const grossForNetQty = Math.round((item.lineTotalCents * netQty) / item.qty);
    const itemNetCents = Math.round(grossForNetQty * ratio);

    const resolvedCost =
      item.unitCostCents !== null && item.unitCostCents !== undefined
        ? item.unitCostCents
        : (prod?.costPriceCents ?? null);

    const cur = prodPerfMap.get(key) ?? {
      productId: item.productId,
      productName: prod?.name ?? item.productName,
      sku: prod?.sku ?? '',
      category: prod?.categoryId ? (categoryNameMap.get(prod.categoryId) ?? 'Geral') : 'Geral',
      qtySold: 0,
      grossRevenueCents: 0,
      netRevenueCents: 0,
      knownCogsCents: 0,
      uncostedUnits: 0,
    };

    cur.qtySold += netQty;
    cur.grossRevenueCents += grossForNetQty;
    cur.netRevenueCents += itemNetCents;
    if (resolvedCost !== null) {
      cur.knownCogsCents += resolvedCost * netQty;
    } else {
      cur.uncostedUnits += netQty;
    }
    prodPerfMap.set(key, cur);
  }

  let incompleteCostProductsCount = 0;
  const allSoldProducts: ProductPerformanceItemDTO[] = Array.from(prodPerfMap.values()).map(
    (entry) => {
      const hasIncompleteCost = entry.uncostedUnits > 0;
      if (hasIncompleteCost) incompleteCostProductsCount += 1;

      const cogsCents = hasIncompleteCost ? null : entry.knownCogsCents;
      const estimatedGrossProfitCents =
        cogsCents !== null ? entry.netRevenueCents - cogsCents : null;
      const estimatedMarginPercent =
        estimatedGrossProfitCents !== null && entry.netRevenueCents > 0
          ? Math.round((estimatedGrossProfitCents / entry.netRevenueCents) * 10000) / 100
          : null;

      return {
        productId: entry.productId,
        productName: entry.productName,
        sku: entry.sku,
        category: entry.category,
        qtySold: entry.qtySold,
        grossRevenueCents: entry.grossRevenueCents,
        grossRevenue: centsToReais(entry.grossRevenueCents),
        netRevenueCents: entry.netRevenueCents,
        netRevenue: centsToReais(entry.netRevenueCents),
        cogsCents,
        cogs: cogsCents !== null ? centsToReais(cogsCents) : null,
        estimatedGrossProfitCents,
        estimatedGrossProfit:
          estimatedGrossProfitCents !== null ? centsToReais(estimatedGrossProfitCents) : null,
        estimatedMarginPercent,
        hasIncompleteCost,
        uncostedUnits: entry.uncostedUnits,
      };
    }
  );

  const topSelling = [...allSoldProducts]
    .sort((a, b) => b.qtySold - a.qtySold || b.netRevenueCents - a.netRevenueCents)
    .slice(0, 10);

  const leastSelling = [...allSoldProducts]
    .sort((a, b) => a.qtySold - b.qtySold || a.netRevenueCents - b.netRevenueCents)
    .slice(0, 10);

  // Stock report
  const lowStockProducts = allProducts
    .filter((p) => p.active && resolveStockStatus(p.stock, p.minStock) === 'low')
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku ?? '',
      stock: p.stock,
      minStock: p.minStock,
      unit: p.unit,
      stockStatus: 'low',
    }));

  const outOfStockProducts = allProducts
    .filter((p) => p.active && resolveStockStatus(p.stock, p.minStock) === 'out')
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku ?? '',
      stock: p.stock,
      minStock: p.minStock,
      unit: p.unit,
    }));

  const movAgg = new Map<
    string,
    {
      productId: string;
      productName: string;
      sku: string;
      movementsCount: number;
      totalEntriesQty: number;
      totalExitsQty: number;
      totalMovedAbsQty: number;
    }
  >();

  for (const m of allMovements) {
    const iso = toLocalIsoDate(m.createdAt);
    if (iso < range.startDate || iso > range.endDate) continue;
    const prod = productMap.get(m.productId);
    const cur = movAgg.get(m.productId) ?? {
      productId: m.productId,
      productName: prod?.name ?? m.productId,
      sku: prod?.sku ?? '',
      movementsCount: 0,
      totalEntriesQty: 0,
      totalExitsQty: 0,
      totalMovedAbsQty: 0,
    };
    cur.movementsCount += 1;
    if (m.qtyDelta > 0) cur.totalEntriesQty += m.qtyDelta;
    else if (m.qtyDelta < 0) cur.totalExitsQty += Math.abs(m.qtyDelta);
    cur.totalMovedAbsQty += Math.abs(m.qtyDelta);
    movAgg.set(m.productId, cur);
  }

  const mostMovedProducts = Array.from(movAgg.values())
    .sort((a, b) => b.totalMovedAbsQty - a.totalMovedAbsQty || b.movementsCount - a.movementsCount)
    .slice(0, 10);

  return {
    preset: range.preset,
    startDate: range.startDate,
    endDate: range.endDate,
    salesReport: {
      salesCount: periodSales.length,
      grossRevenueCents: salesGross,
      grossRevenue: centsToReais(salesGross),
      discountsCents: salesDiscounts,
      discounts: centsToReais(salesDiscounts),
      netRevenueCents: salesNet,
      netRevenue: centsToReais(salesNet),
      averageTicketCents,
      averageTicket: centsToReais(averageTicketCents),
      receivedImmediatelyCents: rec.totalReceivedImmediatelyCents,
      receivedImmediately: centsToReais(rec.totalReceivedImmediatelyCents),
      pendingSettlementCents: rec.totalPendingSettlementCents,
      pendingSettlement: centsToReais(rec.totalPendingSettlementCents),
      byPaymentMethod: rec.byMethod,
    },
    productsReport: {
      totalProductsSoldCount: allSoldProducts.length,
      totalUnitsSold,
      incompleteCostProductsCount,
      topSelling,
      leastSelling,
      allSoldProducts: [...allSoldProducts].sort(
        (a, b) => b.netRevenueCents - a.netRevenueCents
      ),
    },
    financialReport: {
      totalRevenuesAccrualCents: cashFlow.accrualBasis.revenuesCents,
      totalRevenuesAccrual: cashFlow.accrualBasis.revenues,
      totalOperationalExpensesAccrualCents: cashFlow.accrualBasis.operationalExpensesCents,
      totalOperationalExpensesAccrual: cashFlow.accrualBasis.operationalExpenses,
      pendingOperationalExpensesCents: cashFlow.accrualBasis.pendingOperationalExpensesCents,
      pendingOperationalExpenses: cashFlow.accrualBasis.pendingOperationalExpenses,
      openPayablesTotalCents: payablesSummary.totalOpenCents,
      openPayablesTotal: payablesSummary.totalOpen,
      overduePayablesTotalCents: payablesSummary.totalOverdueCents,
      overduePayablesTotal: payablesSummary.totalOverdue,
      cashFlowNetInPeriodCents:
        cashFlow.cashBasis.totalInflowsCents - cashFlow.cashBasis.totalOutflowsCents,
      cashFlowNetInPeriod: centsToReais(
        cashFlow.cashBasis.totalInflowsCents - cashFlow.cashBasis.totalOutflowsCents
      ),
      cashFlowFinalBalanceCents: cashFlow.cashBasis.finalBalanceCents,
      cashFlowFinalBalance: cashFlow.cashBasis.finalBalance,
      estimatedOperatingResultCents: dre.operatingResultCents,
      estimatedOperatingResult: dre.operatingResult,
      isResultEstimateIncomplete: !dre.isCogsComplete,
    },
    stockReport: {
      totalProducts: inventorySummary.totalProducts,
      activeProducts: inventorySummary.activeProducts,
      totalUnitsInStock: inventorySummary.totalUnitsInStock,
      estimatedInventoryCostCents: inventorySummary.estimatedInventoryCostCents,
      estimatedInventoryCost: inventorySummary.estimatedInventoryCost,
      estimatedInventorySaleCents: inventorySummary.estimatedInventorySaleCents,
      estimatedInventorySale: inventorySummary.estimatedInventorySale,
      knownCostProductsCount: inventorySummary.knownCostProductsCount,
      unknownCostProductsCount: inventorySummary.unknownCostProductsCount,
      lowStockCount: inventorySummary.lowStockCount,
      outOfStockCount: inventorySummary.outOfStockCount,
      lowStockProducts,
      outOfStockProducts,
      mostMovedProducts,
    },
  };
}

export type PaymentMethod = 'Dinheiro' | 'Pix' | 'Cartão Débito' | 'Cartão Crédito';

export type StockStatus = 'ok' | 'low' | 'out';

export type StockMovementType =
  | 'initial'
  | 'sale'
  | 'entry'
  | 'exit'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'loss'
  | 'damage'
  | 'inventory'
  | 'correction'
  | 'supplier_return';

export type ManualStockMovementType = Exclude<
  StockMovementType,
  'initial' | 'sale' | 'supplier_return'
>;

export interface Product {
  id: string;
  name: string;
  barcode: string;
  sku?: string;
  description?: string;
  price: number;
  salePriceCents?: number;
  costPrice?: number | null;
  costPriceCents?: number | null;
  grossProfitPerUnit?: number | null;
  grossProfitPerUnitCents?: number | null;
  profitMarginPercent?: number | null;
  category: string;
  categoryId?: string | null;
  stock: number;
  minStock?: number;
  unit?: string;
  active?: boolean;
  stockStatus?: StockStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  productUnit: string;
  movementType: StockMovementType | string;
  qtyDelta: number;
  previousStock: number;
  newStock: number;
  referenceType: string | null;
  referenceId: string | null;
  note: string | null;
  createdAt: string;
}

export interface ProductPriceHistory {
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

export interface InventorySummary {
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

export interface CartItem {
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
}

export interface SaleItem {
  productId: string | null;
  name: string;
  qty: number;
  unitPrice: number;
}

export interface Sale {
  id: string;
  timestamp: string;
  items: SaleItem[];
  paymentMethod: PaymentMethod | string;
  subtotal: number;
  discountPercent: number;
  total: number;
  amountReceived?: number;
  change?: number;
}

// --- Stage 03 Types: Fornecedores, Compras, Contas a Pagar e Devoluções ---

export interface Supplier {
  id: string;
  name: string;
  tradeName: string;
  document: string;
  phone: string;
  whatsapp: string;
  email: string;
  addressStreet: string;
  addressNumber: string;
  addressComplement: string;
  addressNeighborhood: string;
  addressCity: string;
  addressState: string;
  addressZip: string;
  notes: string;
  active: boolean;
  purchasesCount: number;
  receivedPurchasesCount: number;
  totalPurchasedCents: number;
  totalPurchased: number;
  openPayableCents: number;
  openPayable: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierPurchaseHistoryItem {
  id: string;
  documentNumber: string;
  purchaseDate: string;
  receivedAt: string | null;
  status: string;
  paymentMode: string;
  installmentsCount: number;
  totalCents: number;
  total: number;
}

export type EffectivePayableStatus =
  | 'pending'
  | 'partial'
  | 'paid'
  | 'overdue'
  | 'cancelled';

export type PayablePaymentMethod =
  | 'Dinheiro'
  | 'Pix'
  | 'Transferência'
  | 'Boleto'
  | 'Cartão Débito'
  | 'Cartão Crédito';

export interface PurchaseItem {
  id: string;
  purchaseId: string;
  productId: string;
  productName: string;
  unit: string;
  qty: number;
  unitCostCents: number;
  unitCost: number;
  discountCents: number;
  discount: number;
  lineTotalCents: number;
  lineTotal: number;
  returnedQty: number;
  availableToReturnQty: number;
}

export interface PurchasePayableSummary {
  id: string;
  installmentNumber: number;
  totalInstallments: number;
  dueDate: string;
  originalAmountCents: number;
  originalAmount: number;
  creditedAmountCents: number;
  paidAmountCents: number;
  remainingAmountCents: number;
  remainingAmount: number;
  status: string;
  effectiveStatus: EffectivePayableStatus;
}

export interface PurchaseReturnSummaryItem {
  id: string;
  purchaseItemId: string;
  productId: string;
  productName: string;
  qty: number;
  unitCostCents: number;
  lineTotalCents: number;
}

export interface PurchaseReturnSummary {
  id: string;
  returnDate: string;
  reason: string;
  returnType: string;
  totalCents: number;
  total: number;
  financialSettlement: string;
  financialAppliedCents: number;
  supplierCreditCents: number;
  items: PurchaseReturnSummaryItem[];
}

export interface Purchase {
  id: string;
  supplierId: string;
  supplierName: string;
  documentNumber: string;
  purchaseDate: string;
  receivedAt: string | null;
  status: 'draft' | 'received' | 'cancelled' | string;
  paymentMode: 'cash' | 'installments' | string;
  installmentsCount: number;
  firstDueDate: string | null;
  subtotalCents: number;
  subtotal: number;
  discountCents: number;
  discount: number;
  freightCents: number;
  freight: number;
  otherExpensesCents: number;
  otherExpenses: number;
  totalCents: number;
  total: number;
  notes: string;
  items: PurchaseItem[];
  payables: PurchasePayableSummary[];
  returns: PurchaseReturnSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface PayablePayment {
  id: string;
  payableId: string;
  paymentDate: string;
  method: string;
  amountCents: number;
  amount: number;
  entryType: string;
  referenceType: string | null;
  referenceId: string | null;
  note: string | null;
  createdAt: string;
}

export interface AccountPayable {
  id: string;
  purchaseId: string | null;
  supplierId: string;
  supplierName: string;
  installmentNumber: number;
  totalInstallments: number;
  description: string;
  documentNumber: string;
  dueDate: string;
  originalAmountCents: number;
  originalAmount: number;
  creditedAmountCents: number;
  creditedAmount: number;
  paidAmountCents: number;
  paidAmount: number;
  remainingAmountCents: number;
  remainingAmount: number;
  status: string;
  effectiveStatus: EffectivePayableStatus;
  isOverdue: boolean;
  paidAt: string | null;
  notes: string;
  payments: PayablePayment[];
  createdAt: string;
  updatedAt: string;
}

export interface PayablesSummary {
  referenceDate: string;
  totalOpenCents: number;
  totalOpen: number;
  totalPendingNotOverdueCents: number;
  totalPendingNotOverdue: number;
  totalOverdueCents: number;
  totalOverdue: number;
  totalPaidCents: number;
  totalPaid: number;
  totalCreditedCents: number;
  totalCredited: number;
  pendingCount: number;
  partialCount: number;
  overdueCount: number;
  paidCount: number;
  bySupplier: {
    supplierId: string;
    supplierName: string;
    openCents: number;
    open: number;
    overdueCents: number;
    overdue: number;
    paidCents: number;
    paid: number;
    titlesCount: number;
  }[];
}

export interface PurchaseReturnItem {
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

export interface PurchaseReturn {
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
  items: PurchaseReturnItem[];
  createdAt: string;
}

export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

// --- Stage 04 Types: Caixa, Financeiro e Relatórios Gerenciais ---

export type PeriodPreset =
  | 'today'
  | 'yesterday'
  | 'last7days'
  | 'last30days'
  | 'thisMonth'
  | 'lastMonth'
  | 'custom';

export type CashMovementType =
  | 'supply'
  | 'bleed'
  | 'expense'
  | 'withdrawal'
  | 'adjustment';

export interface CashMovement {
  id: string;
  cashSessionId: string;
  movementType: CashMovementType | string;
  direction: 'in' | 'out' | string;
  amountCents: number;
  amount: number;
  description: string;
  responsible: string;
  notes: string;
  occurredAt: string;
  createdAt: string;
  sessionStatus?: string;
}

export interface PaymentMethodReconciliation {
  method: string;
  transactionsCount: number;
  soldCents: number;
  sold: number;
  receivedImmediatelyCents: number;
  receivedImmediately: number;
  pendingSettlementCents: number;
  pendingSettlement: number;
  settlementStatus: 'immediate' | 'pending_settlement';
}

export interface PaymentReconciliation {
  cashSessionId: string | null;
  startDate: string | null;
  endDate: string | null;
  salesCount: number;
  averageTicketCents: number;
  averageTicket: number;
  totalSoldCents: number;
  totalSold: number;
  totalReceivedImmediatelyCents: number;
  totalReceivedImmediately: number;
  totalPendingSettlementCents: number;
  totalPendingSettlement: number;
  byMethod: PaymentMethodReconciliation[];
}

export interface CashSession {
  id: string;
  status: 'open' | 'closed' | string;
  openedAt: string;
  closedAt: string | null;
  openedBy: string;
  closedBy: string | null;
  openingBalanceCents: number;
  openingBalance: number;
  expectedCashCents: number;
  expectedCash: number;
  countedCashCents: number | null;
  countedCash: number | null;
  differenceCents: number | null;
  difference: number | null;
  cashSalesCents: number;
  cashSales: number;
  pixSalesCents: number;
  pixSales: number;
  debitSalesCents: number;
  debitSales: number;
  creditSalesCents: number;
  creditSales: number;
  totalSalesCents: number;
  totalSales: number;
  receivedImmediatelyCents: number;
  receivedImmediately: number;
  pendingSettlementCents: number;
  pendingSettlement: number;
  suppliesCents: number;
  supplies: number;
  bleedsCents: number;
  bleeds: number;
  cashExpensesCents: number;
  cashExpenses: number;
  withdrawalsCents: number;
  withdrawals: number;
  adjustmentsCents: number;
  adjustments: number;
  salesCount: number;
  movementsCount: number;
  openingNotes: string;
  closingNotes: string;
  movements: CashMovement[];
  reconciliation: PaymentMethodReconciliation[];
  createdAt: string;
  updatedAt: string;
}

export interface FinancialEntry {
  id: string;
  entryType: 'revenue' | 'expense' | string;
  originType: 'manual' | 'cash_movement' | 'adjustment' | string;
  originId: string | null;
  category: string;
  description: string;
  amountCents: number;
  amount: number;
  competenceDate: string;
  settlementDate: string | null;
  paymentMethod: string | null;
  status: 'pending' | 'paid' | 'cancelled' | string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntegratedRevenueItem {
  id: string;
  source: 'sale' | 'manual';
  category: string;
  description: string;
  amountCents: number;
  amount: number;
  competenceDate: string;
  settlementDate: string | null;
  paymentMethod: string | null;
  status: string;
  notes: string;
  editable: boolean;
}

export interface IntegratedRevenuesResponse {
  range: { preset: string; startDate: string; endDate: string };
  summary: {
    totalSoldAndOtherCents: number;
    totalSoldAndOther: number;
    salesCents: number;
    sales: number;
    manualPaidCents: number;
    manualPaid: number;
    manualPendingCents: number;
    manualPending: number;
    creditPendingSettlementCents: number;
    creditPendingSettlement: number;
  };
  items: IntegratedRevenueItem[];
}

export interface IntegratedExpenseItem {
  id: string;
  source: 'manual' | 'cash_movement' | 'account_payable';
  category: string;
  description: string;
  supplierName: string | null;
  amountCents: number;
  amount: number;
  paidAmountCents: number;
  paidAmount: number;
  competenceDate: string;
  settlementDate: string | null;
  paymentMethod: string | null;
  status: string;
  notes: string;
  editable: boolean;
}

export interface IntegratedExpensesResponse {
  range: { preset: string; startDate: string; endDate: string };
  summary: {
    operationalTotalCents: number;
    operationalTotal: number;
    operationalPaidCents: number;
    operationalPaid: number;
    operationalPendingCents: number;
    operationalPending: number;
    suppliersOpenCents: number;
    suppliersOpen: number;
    suppliersPaidCents: number;
    suppliersPaid: number;
  };
  items: IntegratedExpenseItem[];
}

export interface CashFlowReport {
  preset: string;
  startDate: string;
  endDate: string;
  cashBasis: {
    initialBalanceCents: number;
    initialBalance: number;
    totalInflowsCents: number;
    totalInflows: number;
    totalOutflowsCents: number;
    totalOutflows: number;
    finalBalanceCents: number;
    finalBalance: number;
    receivedRevenuesCents: number;
    receivedRevenues: number;
    receivedSalesImmediateCents: number;
    receivedSalesImmediate: number;
    receivedOtherRevenuesCents: number;
    receivedOtherRevenues: number;
    paidExpensesCents: number;
    paidExpenses: number;
    paidOperationalExpensesCents: number;
    paidOperationalExpenses: number;
    paidSuppliersCents: number;
    paidSuppliers: number;
    transfersAndAdjustmentsInCents: number;
    transfersAndAdjustmentsIn: number;
    transfersAndAdjustmentsOutCents: number;
    transfersAndAdjustmentsOut: number;
    netTransfersAndAdjustmentsCents: number;
    netTransfersAndAdjustments: number;
    creditSalesPendingCents: number;
    creditSalesPending: number;
  };
  accrualBasis: {
    revenuesCents: number;
    revenues: number;
    salesRevenuesCents: number;
    salesRevenues: number;
    otherRevenuesCents: number;
    otherRevenues: number;
    operationalExpensesCents: number;
    operationalExpenses: number;
    pendingOperationalExpensesCents: number;
    pendingOperationalExpenses: number;
    openPayablesDueInPeriodCents: number;
    openPayablesDueInPeriod: number;
    accrualOperatingNetBeforeCogsCents: number;
    accrualOperatingNetBeforeCogs: number;
  };
  dailySeries: {
    date: string;
    inflowsCents: number;
    inflows: number;
    outflowsCents: number;
    outflows: number;
    netCents: number;
    net: number;
    runningBalanceCents: number;
    runningBalance: number;
  }[];
}

export interface DreReport {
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

export interface ProductPerformanceItem {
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

export interface ManagementReports {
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
    byPaymentMethod: PaymentMethodReconciliation[];
  };
  productsReport: {
    totalProductsSoldCount: number;
    totalUnitsSold: number;
    incompleteCostProductsCount: number;
    topSelling: ProductPerformanceItem[];
    leastSelling: ProductPerformanceItem[];
    allSoldProducts: ProductPerformanceItem[];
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


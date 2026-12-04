export type PaymentMethod =
  | 'Dinheiro'
  | 'Pix'
  | 'Cartão Débito'
  | 'Cartão Crédito'
  | 'Crediário'
  | 'Crédito Cliente';

export type StockStatus = 'ok' | 'low' | 'out';

export type StockMovementType =
  | 'initial'
  | 'sale'
  | 'sale_return'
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

export interface ProductKitComponent {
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
  isKit?: boolean;
  trackBatches?: boolean;
  imageDataUrl?: string | null;
  comboValidFrom?: string | null;
  comboValidTo?: string | null;
  comboExpired?: boolean;
  kitComponents?: ProductKitComponent[];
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

export interface SaleItemKitComponent {
  id: string;
  kitProductId: string | null;
  componentProductId: string | null;
  componentName: string;
  qtyPerKit: number;
  totalQty: number;
  unitCostCents: number | null;
}

export interface SaleItem {
  id?: string;
  productId: string | null;
  name: string;
  qty: number;
  returnedQty?: number;
  availableReturnQty?: number;
  unitPrice: number;
  unitPriceCents?: number;
  lineTotalCents?: number;
  lineTotal?: number;
  promotionDiscountCents?: number;
  isKit?: boolean;
  kitComponents?: SaleItemKitComponent[];
}

export interface SaleAppliedDiscount {
  id: string;
  promotionId: string | null;
  discountSource: string;
  description: string;
  discountCents: number;
  discount: number;
  operatorId: string | null;
}

export interface SalePayment {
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

export interface Sale {
  id: string;
  saleNumber?: number | null;
  timestamp: string;
  soldAt?: string;
  items: SaleItem[];
  payments?: SalePayment[];
  appliedDiscounts?: SaleAppliedDiscount[];
  paymentMethod: PaymentMethod | string;
  subtotal: number;
  subtotalCents?: number;
  discountPercent: number;
  discountCents?: number;
  promotionDiscountCents?: number;
  promotionDiscount?: number;
  manualDiscountCents?: number;
  manualDiscount?: number;
  total: number;
  totalCents?: number;
  returnedCents?: number;
  returned?: number;
  netTotalCents?: number;
  netTotal?: number;
  amountReceived?: number;
  change?: number;
  cashSessionId?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  operatorId?: string | null;
  operatorName?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  cancelledBy?: string | null;
  downPaymentCents?: number;
  downPayment?: number;
  downPaymentMethod?: string | null;
  financedCents?: number;
  financed?: number;
  creditIntervalDays?: number;
  status?: 'completed' | 'partially_returned' | 'returned' | 'cancelled' | string;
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
  refundsCents?: number;
  refunds?: number;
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

// --- Stage 05 & Migration 0007 Types ---

export type OperatorPermission =
  | 'canCancelSale'
  | 'canRefundSale'
  | 'canOverrideDiscount'
  | 'canApproveInventory'
  | 'canManagePromotions'
  | 'canManageSettings'
  | 'canOpenCloseCash'
  | 'canSell'
  | 'canChangePrices'
  | 'canViewCostsMargins'
  | 'canManageProducts'
  | 'canAdjustStock'
  | 'canManageCustomers'
  | 'canAuthorizeCredit'
  | 'canReceivePayments'
  | 'canReversePayments'
  | 'canViewFinancialReports'
  | 'canManageUsers'
  | 'canViewAuditLogs'
  | 'canSellExpiredBatch'
  | 'canManageGoals'
  | 'canApproveCommissions'
  | 'canSendAnnouncements';

export interface Operator {
  id: string;
  name: string;
  login?: string | null;
  hasPassword?: boolean;
  role: 'admin' | 'manager' | 'cashier' | 'custom' | string;
  hasPin: boolean;
  defaultCommissionPercent?: number;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
  lastLoginAt?: string | null;
  canCancelSale: boolean;
  canRefundSale: boolean;
  canOverrideDiscount: boolean;
  maxDiscountPercent: number;
  canApproveInventory: boolean;
  canManagePromotions: boolean;
  canManageSettings: boolean;
  canOpenCloseCash: boolean;
  canSell: boolean;
  canChangePrices: boolean;
  canViewCostsMargins: boolean;
  canManageProducts: boolean;
  canAdjustStock: boolean;
  canManageCustomers: boolean;
  canAuthorizeCredit: boolean;
  canReceivePayments: boolean;
  canReversePayments: boolean;
  canViewFinancialReports: boolean;
  canManageUsers: boolean;
  canViewAuditLogs: boolean;
  canSellExpiredBatch: boolean;
  canManageGoals: boolean;
  canApproveCommissions: boolean;
  canSendAnnouncements: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthStatus {
  needsBootstrap: boolean;
  hasPasswordUsers: boolean;
  sessionTtlHours: number;
}

export interface AuthMeResponse {
  authenticated: boolean;
  operator: Operator | null;
  needsBootstrap: boolean;
}

export interface AuditLog {
  id: string;
  module?: string;
  action: string;
  entityType: string;
  entityId: string;
  operatorId: string | null;
  operatorName: string;
  summary: string;
  details: Record<string, unknown>;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  reason?: string | null;
  outcome?: string;
  technicalContext?: Record<string, unknown> | null;
  createdAt: string;
}

export interface CustomerInteraction {
  id: string;
  customerId: string;
  interactionType: 'note' | 'call' | 'whatsapp' | 'visit' | 'collection' | 'other' | string;
  summary: string;
  details: string;
  operatorId: string | null;
  operatorName: string;
  createdAt: string;
}

export interface CustomerCreditLimitLog {
  id: string;
  customerId: string;
  previousLimitCents: number;
  previousLimit: number;
  newLimitCents: number;
  newLimit: number;
  reason: string;
  operatorId: string | null;
  operatorName: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  personType?: 'pf' | 'pj' | string;
  name: string;
  tradeName?: string;
  document: string;
  birthDate?: string | null;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  addressZip?: string;
  addressStreet?: string;
  addressNumber?: string;
  addressComplement?: string;
  addressNeighborhood?: string;
  addressCity?: string;
  addressState?: string;
  notes: string;
  creditLimitCents: number;
  creditLimit: number;
  storeCreditCents: number;
  storeCredit: number;
  openReceivablesCents: number;
  openReceivables: number;
  overdueReceivablesCents?: number;
  overdueReceivables?: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedCustomersResult {
  customers: Customer[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface CustomerCreditLedgerEntry {
  id: string;
  customerId: string;
  entryType: 'credit' | 'debit' | string;
  amountCents: number;
  amount: number;
  balanceAfterCents: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  note: string;
  createdAt: string;
}

export interface CustomerReceivablePayment {
  id: string;
  receivableId: string;
  paymentDate: string;
  method: string;
  amountCents: number;
  amount: number;
  principalCents?: number;
  principal?: number;
  interestCents?: number;
  interest?: number;
  fineCents?: number;
  fine?: number;
  discountCents?: number;
  discount?: number;
  operatorId?: string | null;
  operatorName?: string | null;
  note: string;
  reversed?: boolean;
  reversal?: {
    id: string;
    reason: string;
    operatorName: string;
    createdAt: string;
  } | null;
  createdAt: string;
}

export interface CustomerReceivable {
  id: string;
  saleId: string | null;
  customerId: string;
  customerName: string;
  installmentNumber: number;
  totalInstallments: number;
  description: string;
  dueDate: string;
  originalAmountCents: number;
  originalAmount: number;
  paidAmountCents: number;
  paidAmount: number;
  remainingCents: number;
  remaining: number;
  status: 'pending' | 'partial' | 'paid' | 'overdue' | 'cancelled' | 'renegotiated' | string;
  paidAt: string | null;
  notes: string;
  renegotiatedFromId?: string | null;
  renegotiatedIntoId?: string | null;
  payments: CustomerReceivablePayment[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomerCrmProfile {
  customer: Customer;
  classification: 'active' | 'inactive' | 'recurrent' | 'delinquent';
  kpis: {
    totalSalesCount: number;
    nonCancelledSalesCount: number;
    cancelledSalesCount: number;
    totalSpentCents: number;
    totalSpent: number;
    averageTicketCents: number;
    averageTicket: number;
    lastPurchaseAt: string | null;
    daysSinceLastPurchase: number | null;
    totalReturnedCents: number;
    totalReturned: number;
    openReceivablesCents: number;
    openReceivables: number;
    overdueReceivablesCents: number;
    overdueReceivables: number;
    paidReceivablesCents: number;
    paidReceivables: number;
    storeCreditCents: number;
    storeCredit: number;
  };
  salesHistory: {
    id: string;
    saleNumber: number | null;
    soldAt: string;
    status: string;
    paymentMethod: string;
    totalCents: number;
    total: number;
    returnedCents: number;
    netTotalCents: number;
    netTotal: number;
    downPaymentCents: number;
    financedCents: number;
    items: {
      id: string;
      productId: string | null;
      productName: string;
      qty: number;
      returnedQty: number;
      unitPriceCents: number;
      lineTotalCents: number;
    }[];
    payments: {
      id: string;
      method: string;
      amountCents: number;
      paidAt: string;
    }[];
  }[];
  returnsHistory: {
    id: string;
    saleId: string;
    returnType: string;
    reason: string;
    refundMethod: string;
    totalReturnedCents: number;
    createdAt: string;
  }[];
  receivables: CustomerReceivable[];
  renegotiations: {
    id: string;
    originalRemainingCents: number;
    discountCents: number;
    interestCents: number;
    newTotalCents: number;
    installmentsCount: number;
    firstDueDate: string;
    intervalDays: number;
    reason: string;
    operatorName: string;
    createdAt: string;
  }[];
  creditLedger: CustomerCreditLedgerEntry[];
  creditLimitLogs: CustomerCreditLimitLog[];
  interactions: CustomerInteraction[];
}

export interface ReceivablesReport {
  summary: {
    openCount: number;
    openCents: number;
    overdueCount: number;
    overdueCents: number;
    dueSoonCount: number;
    dueSoonCents: number;
    paidCount: number;
    receivedInPeriodCents: number;
    reversedInPeriodCents: number;
  };
  receivables: CustomerReceivable[];
}

export type PromoType =
  | 'percent'
  | 'fixed'
  | 'promotional_price'
  | 'buy_x_get_y'
  | 'progressive_qty';

export interface ProgressiveTier {
  minQty: number;
  discountPercent: number;
}

export interface Promotion {
  id: string;
  name: string;
  description: string;
  promoType: PromoType | string;
  scope: 'product' | 'category' | 'all' | string;
  productId: string | null;
  productName: string | null;
  categoryName: string | null;
  discountPercent: number | null;
  discountCents: number | null;
  promotionalPriceCents: number | null;
  buyQty: number | null;
  getQty: number | null;
  progressiveTiers: ProgressiveTier[];
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usageCount: number;
  priority: number;
  combinable: boolean;
  incompatibleGroup: string | null;
  validDays?: number[] | null;
  validStartTime?: string | null;
  validEndTime?: string | null;
  minQty?: number | null;
  minOrderCents?: number | null;
  limitPerCustomer?: number | null;
  allowManualCombine?: boolean;
  status?: 'active' | 'paused' | 'ended' | string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluatedPromotionApplication {
  promotionId: string;
  promotionName: string;
  promoType: string;
  scope: string;
  productId: string | null;
  discountCents: number;
  description: string;
}

export interface CartPromotionsEvaluation {
  subtotalCents: number;
  promotionDiscountCents: number;
  manualDiscountPercent: number;
  manualDiscountCents: number;
  manualDiscountBlocked?: boolean;
  totalDiscountCents: number;
  totalCents: number;
  items: {
    productId: string;
    productName: string;
    categoryName: string;
    qty: number;
    unitPriceCents: number;
    grossLineTotalCents: number;
    promotionDiscountCents: number;
    netLineTotalCents: number;
    appliedPromotions: EvaluatedPromotionApplication[];
  }[];
  appliedPromotions: EvaluatedPromotionApplication[];
  skippedPromotions: { promotionId: string; promotionName: string; reason: string }[];
}

export type RefundMethod =
  | 'cash'
  | 'pix'
  | 'debit'
  | 'credit_reversal'
  | 'store_credit'
  | 'none';

export type ReturnItemDestination = 'restock' | 'damage' | 'loss' | 'other';

export interface SaleReturnItem {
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
  destination?: ReturnItemDestination | string;
}

export interface SaleReturn {
  id: string;
  saleId: string;
  saleNumber: number | null;
  customerId: string | null;
  customerName: string | null;
  returnType: 'partial' | 'total' | 'exchange' | string;
  reason: string;
  responsible: string;
  operatorId: string | null;
  refundMethod: RefundMethod | string;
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
  items: SaleReturnItem[];
  createdAt: string;
}

export interface SaleCancellation {
  id: string;
  saleId: string;
  reason: string;
  operatorId: string | null;
  operatorName: string;
  refundMethod: RefundMethod | string;
  refundAmountCents: number;
  refundAmount: number;
  restocked: boolean;
  cashSessionId: string | null;
  createdAt: string;
}

export interface InventoryRecountEntry {
  countIndex: number;
  countedStock: number;
  previousStock: number | null;
  reason: string | null;
  responsible: string | null;
  recordedAt: string;
}

export interface InventoryCountItem {
  id: string;
  inventoryCountId: string;
  productId: string;
  productName: string;
  productSku: string;
  snapshotStock: number;
  countedStock: number | null;
  concurrentDelta: number;
  systemStockAtApproval: number | null;
  difference: number | null;
  reason: string;
  recounts?: InventoryRecountEntry[];
  adjusted: boolean;
  updatedAt: string;
}

export interface InventoryCount {
  id: string;
  title: string;
  scope: 'all' | 'category' | 'selected' | string;
  categoryFilter: string | null;
  status: 'open' | 'approved' | string;
  openedBy: string;
  approvedBy: string | null;
  openedAt: string;
  approvedAt: string | null;
  notes: string;
  itemsCount: number;
  countedItemsCount: number;
  divergentItemsCount: number;
  items: InventoryCountItem[];
  createdAt: string;
  updatedAt: string;
}

export interface InventoryDivergenceReport {
  inventoryCount: InventoryCount;
  summary: {
    countedItemsCount: number;
    divergentItemsCount: number;
    surplusUnits: number;
    shortageUnits: number;
    netUnitsDelta: number;
    surplusCostCents: number;
    shortageCostCents: number;
    netCostImpactCents: number;
  };
  items: (InventoryCountItem & {
    barcode: string | null;
    unitCostCents: number;
    costImpactCents: number;
  })[];
  allItems: (InventoryCountItem & {
    barcode: string | null;
    unitCostCents: number;
    costImpactCents: number;
  })[];
}

export type BatchExpiryStatus = 'expired' | 'expiring_soon' | 'valid' | 'empty';

export interface ProductBatch {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  batchNumber: string;
  qty: number;
  initialQty: number;
  unitCostCents?: number | null;
  unitCost?: number | null;
  manufactureDate: string | null;
  expiryDate: string;
  daysUntilExpiry: number;
  expiryStatus: BatchExpiryStatus;
  supplierId: string | null;
  supplierName: string | null;
  purchaseId: string | null;
  notes: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BatchMovement {
  id: string;
  batchId: string;
  productId: string;
  movementType: string;
  qtyDelta: number;
  previousQty: number;
  newQty: number;
  referenceType: string | null;
  referenceId: string | null;
  reason: string | null;
  operatorId: string | null;
  operatorName: string | null;
  createdAt: string;
}

export interface BatchesSummary {
  totalBatches: number;
  activeBatches: number;
  expiredCount: number;
  expiringSoonCount: number;
  alertDays: number;
  totalUnitsInBatches: number;
}

export interface CommercialSettings {
  storeName: string;
  legalName: string | null;
  document: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  logoDataUrl: string | null;
  receiptHeaderText: string | null;
  receiptFooterText: string | null;
  defaultPrintFormat: '80mm' | 'a4';
  currencySymbol: string;
  dateFormat: 'dd/MM/yyyy' | 'yyyy-MM-dd';
  maxDiscountPercentDefault: number;
  expiryAlertDays: number;
  lowStockAlertEnabled: boolean;
  dailySalesGoalCents: number;
  monthlySalesGoalCents: number;
  uiCompactMode: boolean;
}

export interface AppNotification {
  id: string;
  eventKey: string;
  category: string;
  severity: 'info' | 'warning' | 'critical' | string;
  title: string;
  message: string;
  referenceType: string | null;
  referenceId: string | null;
  targetOperatorId?: string | null;
  targetRole?: string | null;
  isManual?: boolean;
  createdBy?: string | null;
  isRead: boolean;
  readAt: string | null;
  dismissed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SalesGoal {
  id: string;
  title: string;
  goalType: 'store' | 'operator' | 'category' | string;
  operatorId: string | null;
  operatorName: string | null;
  categoryName: string | null;
  periodType: 'daily' | 'weekly' | 'monthly' | 'custom' | string;
  startsAt: string;
  endsAt: string;
  targetCents: number;
  target: number;
  achievedCents: number;
  achieved: number;
  remainingCents: number;
  remaining: number;
  progressPercent: number;
  status: 'achieved' | 'near' | 'in_progress' | 'ended';
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommissionRule {
  id: string;
  name: string;
  scope: 'global' | 'operator' | 'category' | 'product' | string;
  operatorId: string | null;
  operatorName: string | null;
  categoryName: string | null;
  productId: string | null;
  productName: string | null;
  ratePercent: number;
  priority: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SalesCommission {
  id: string;
  saleId: string;
  saleNumber: number | null;
  soldAt: string | null;
  operatorId: string;
  operatorName: string;
  ruleId: string | null;
  ratePercent: number;
  saleNetCents: number;
  saleNet: number;
  commissionCents: number;
  commission: number;
  reversedCents: number;
  reversed: number;
  netCommissionCents: number;
  netCommission: number;
  status: 'pending' | 'approved' | 'paid' | 'cancelled' | string;
  approvedBy: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  financialEntryId: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SellerRanking {
  operatorId: string;
  operatorName: string;
  salesCount: number;
  grossTotalCents: number;
  netTotalCents: number;
  averageTicketCents: number;
  commissionTotalCents: number;
  commissionPendingCents: number;
  commissionPaidCents: number;
}

export type CsvEntity = 'products' | 'inventory' | 'customers' | 'suppliers';

export interface CsvRowError {
  line: number;
  field: string;
  message: string;
}

export interface CsvPreviewResult {
  entity: CsvEntity;
  totalRows: number;
  validRows: number;
  createCount: number;
  updateCount: number;
  overwriteRequired: boolean;
  errors: CsvRowError[];
  previewRows: {
    line: number;
    action: 'create' | 'update' | 'error';
    identifier: string;
    label: string;
    detail: string;
  }[];
}




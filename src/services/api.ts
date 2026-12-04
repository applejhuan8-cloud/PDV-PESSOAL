import {
  AccountPayable,
  AppNotification,
  AuditLog,
  AuthMeResponse,
  AuthStatus,
  BatchesSummary,
  BatchMovement,
  CartPromotionsEvaluation,
  CashFlowReport,
  CashMovement,
  CashMovementType,
  CashSession,
  CommercialSettings,
  CommissionRule,
  CsvEntity,
  CsvPreviewResult,
  CsvRowError,
  Customer,
  CustomerCreditLedgerEntry,
  CustomerCrmProfile,
  CustomerInteraction,
  CustomerReceivable,
  DreReport,
  EffectivePayableStatus,
  FinancialEntry,
  IntegratedExpensesResponse,
  IntegratedRevenuesResponse,
  InventoryCount,
  InventoryDivergenceReport,
  InventorySummary,
  ManagementReports,
  ManualStockMovementType,
  Operator,
  PaginatedCustomersResult,
  PayablePayment,
  PayablePaymentMethod,
  PayablesSummary,
  PaymentMethod,
  PaymentReconciliation,
  PeriodPreset,
  Product,
  ProductBatch,
  ProductPriceHistory,
  ProgressiveTier,
  Promotion,
  Purchase,
  PurchaseReturn,
  ReceivablesReport,
  RefundMethod,
  ReturnItemDestination,
  Sale,
  SaleCancellation,
  SaleReturn,
  SalesCommission,
  SalesGoal,
  SellerRanking,
  StockMovement,
  StockStatus,
  Supplier,
  SupplierPurchaseHistoryItem,
} from '../types';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let activeOperatorId: string | null = null;
let authTokenInMemory: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setApiOperatorId(operatorId: string | null) {
  activeOperatorId = operatorId;
}

export function getApiOperatorId(): string | null {
  return activeOperatorId;
}

export function setApiAuthToken(token: string | null) {
  authTokenInMemory = token;
}

export function getApiAuthToken(): string | null {
  return authTokenInMemory;
}

export function setOnUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorizedCallback = handler;
}

const SKIP_UNAUTH_CALLBACK_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/bootstrap',
  '/api/auth/change-password',
  '/api/auth/status',
  '/api/auth/me',
]);

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (authTokenInMemory) {
    headers['Authorization'] = `Bearer ${authTokenInMemory}`;
  }
  if (activeOperatorId) {
    headers['x-operator-id'] = activeOperatorId;
  }
  const response = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: {
      ...headers,
      ...(init?.headers ?? {}),
    },
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errObj = (parsed as { error?: { code?: string; message?: string; details?: unknown } })
      ?.error;
    if (response.status === 401 && !SKIP_UNAUTH_CALLBACK_PATHS.has(url)) {
      authTokenInMemory = null;
      onUnauthorizedCallback?.();
    }
    throw new ApiClientError(
      response.status,
      errObj?.code ?? 'API_ERROR',
      errObj?.message ?? `Erro na requisição (${response.status}).`,
      errObj?.details
    );
  }

  return parsed as T;
}

export interface CreateProductInput {
  id?: string;
  name: string;
  barcode?: string | null;
  sku?: string | null;
  description?: string | null;
  category?: string;
  salePriceCents: number;
  costPriceCents?: number | null;
  stock: number;
  minStock?: number;
  unit?: string;
  active?: boolean;
  isKit?: boolean;
  trackBatches?: boolean;
  imageDataUrl?: string | null;
  comboValidFrom?: string | null;
  comboValidTo?: string | null;
  kitComponents?: { componentProductId: string; qty: number }[];
  priceReason?: string;
}

export interface UpdateProductInput {
  name?: string;
  barcode?: string | null;
  sku?: string | null;
  description?: string | null;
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

export interface CreateStockMovementInput {
  productId: string;
  movementType: ManualStockMovementType;
  quantity?: number;
  countedStock?: number;
  correctionDirection?: 'in' | 'out';
  unitCostCents?: number | null;
  note: string;
  referenceType?: string | null;
  referenceId?: string | null;
}

export interface SalePaymentSplitInput {
  method: 'Dinheiro' | 'Pix' | 'Cartão Débito' | 'Cartão Crédito' | 'Crédito Cliente';
  amountCents: number;
  amountReceivedCents?: number | null;
}

export interface CreateSaleInput {
  items: { productId: string; qty: number }[];
  discountPercent: number;
  manualDiscountReason?: string | null;
  paymentMethod: PaymentMethod;
  amountReceivedCents?: number | null;
  payments?: SalePaymentSplitInput[];
  downPaymentCents?: number;
  downPaymentMethod?: 'Dinheiro' | 'Pix' | 'Cartão Débito' | 'Cartão Crédito' | 'Crédito Cliente' | null;
  creditIntervalDays?: number;
  creditInstallments?: { dueDate: string; amountCents: number }[];
  customerId?: string | null;
  operatorId?: string | null;
  applyPromotions?: boolean;
  creditInstallmentsCount?: number;
  creditFirstDueDate?: string | null;
  allowCreditLimitOverride?: boolean;
  creditOverrideReason?: string | null;
  allowExpiredBatchOverride?: boolean;
  expiredBatchReason?: string | null;
  idempotencyKey?: string;
}

export interface SupplierInput {
  id?: string;
  name: string;
  tradeName?: string | null;
  document?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  addressStreet?: string | null;
  addressNumber?: string | null;
  addressComplement?: string | null;
  addressNeighborhood?: string | null;
  addressCity?: string | null;
  addressState?: string | null;
  addressZip?: string | null;
  notes?: string | null;
  active?: boolean;
}

export interface PurchaseItemInput {
  productId: string;
  qty: number;
  unit?: string;
  unitCostCents: number;
  discountCents: number;
}

export interface CreatePurchaseInput {
  supplierId: string;
  documentNumber?: string | null;
  purchaseDate?: string;
  paymentMode: 'cash' | 'installments';
  installmentsCount: number;
  firstDueDate?: string | null;
  discountCents: number;
  freightCents: number;
  otherExpensesCents: number;
  notes?: string | null;
  items: PurchaseItemInput[];
  receiveNow?: boolean;
  receivedAt?: string;
  payCashNow?: boolean;
  cashPaymentMethod?: string;
  installments?: { dueDate: string; amountCents: number }[];
  idempotencyKey?: string | null;
}

export interface ReceivePurchaseBatchInput {
  productId: string;
  batchNumber: string;
  qty: number;
  unitCostCents?: number | null;
  manufactureDate?: string | null;
  expiryDate: string;
  notes?: string | null;
}

export interface ReceivePurchaseInput {
  receivedAt?: string;
  paymentMode?: 'cash' | 'installments';
  installmentsCount?: number;
  firstDueDate?: string | null;
  installments?: { dueDate: string; amountCents: number }[];
  payCashNow?: boolean;
  cashPaymentMethod?: string;
  batches?: ReceivePurchaseBatchInput[];
  idempotencyKey?: string | null;
}

export interface CreatePayableInput {
  supplierId: string;
  description: string;
  documentNumber?: string | null;
  dueDate: string;
  originalAmountCents: number;
  notes?: string | null;
}

export interface RegisterPayablePaymentInput {
  amountCents: number;
  method: PayablePaymentMethod;
  paymentDate?: string;
  note?: string | null;
  idempotencyKey?: string | null;
}

export interface CreatePurchaseReturnInput {
  reason: string;
  items: { purchaseItemId: string; qty: number }[];
  financialSettlement?: 'payable_deduction' | 'supplier_credit' | 'refund_received';
  idempotencyKey?: string | null;
}

export interface LegacyImportStatus {
  completed: boolean;
  importedAt: string | null;
  importedProductsCount: number;
  importedSalesCount: number;
  themeImported: string | null;
}

export interface LegacyImportPayload {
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

export interface BackupValidationResult {
  valid: boolean;
  format: string;
  version: number;
  exportedAt: string;
  counts: {
    categories: number;
    products: number;
    sales: number;
    saleItems: number;
    payments: number;
    stockMovements: number;
    productPriceHistory?: number;
    appSettings: number;
    suppliers?: number;
    purchases?: number;
    purchaseItems?: number;
    accountsPayable?: number;
    payablePayments?: number;
    purchaseReturns?: number;
    purchaseReturnItems?: number;
    cashSessions?: number;
    cashMovements?: number;
    financialEntries?: number;
    operators?: number;
    customers?: number;
    customerReceivables?: number;
    promotions?: number;
    saleReturns?: number;
    saleCancellations?: number;
    inventoryCounts?: number;
    productBatches?: number;
  };
}

export interface RestoreBackupResult {
  restoredAt: string;
  counts: BackupValidationResult['counts'];
}

export const api = {
  async fetchHealth(): Promise<{ status: string; engine: string }> {
    return requestJson('/api/health');
  },

  // --- Migration 0007: Authentication ---
  async fetchAuthStatus(): Promise<AuthStatus> {
    return requestJson<AuthStatus>('/api/auth/status');
  },

  async fetchCurrentUser(): Promise<AuthMeResponse> {
    return requestJson<AuthMeResponse>('/api/auth/me');
  },

  async bootstrapAdmin(input: {
    name: string;
    login: string;
    password: string;
  }): Promise<{ token: string; expiresAt: string; operator: Operator }> {
    const res = await requestJson<{ token: string; expiresAt: string; operator: Operator }>(
      '/api/auth/bootstrap',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    authTokenInMemory = res.token;
    return res;
  },

  async login(input: {
    login: string;
    password: string;
  }): Promise<{ token: string; expiresAt: string; operator: Operator }> {
    const res = await requestJson<{ token: string; expiresAt: string; operator: Operator }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    authTokenInMemory = res.token;
    return res;
  },

  async logout(): Promise<void> {
    try {
      await requestJson('/api/auth/logout', { method: 'POST' });
    } finally {
      authTokenInMemory = null;
    }
  },

  async changePassword(input: {
    currentPassword: string;
    newPassword: string;
  }): Promise<void> {
    await requestJson('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async fetchProducts(options?: {
    status?: 'active' | 'inactive' | 'all';
    includeInactive?: boolean;
    search?: string;
    category?: string;
    stockStatus?: 'all' | StockStatus;
  }): Promise<Product[]> {
    const params = new URLSearchParams();
    if (options?.status) params.set('status', options.status);
    if (options?.includeInactive) params.set('includeInactive', 'true');
    if (options?.search) params.set('search', options.search);
    if (options?.category && options.category !== 'Todos') {
      params.set('category', options.category);
    }
    if (options?.stockStatus && options.stockStatus !== 'all') {
      params.set('stockStatus', options.stockStatus);
    }
    const qs = params.toString();
    const res = await requestJson<{ products: Product[] }>(
      `/api/products${qs ? `?${qs}` : ''}`
    );
    return res.products;
  },

  async generateBarcode(): Promise<{ barcode: string; suggestedSku: string }> {
    return requestJson<{ barcode: string; suggestedSku: string }>(
      '/api/products/generate-barcode',
      { method: 'POST' }
    );
  },

  async fetchInventorySummary(): Promise<InventorySummary> {
    const res = await requestJson<{ summary: InventorySummary }>('/api/products/summary');
    return res.summary;
  },

  async createProduct(input: CreateProductInput): Promise<Product> {
    const res = await requestJson<{ product: Product }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.product;
  },

  async updateProduct(id: string, input: UpdateProductInput): Promise<Product> {
    const res = await requestJson<{ product: Product }>(`/api/products/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return res.product;
  },

  async deleteProduct(
    id: string,
    options?: { hard?: boolean }
  ): Promise<{ product: Product | null; archived: boolean; physicallyDeleted: boolean }> {
    const qs = options?.hard ? '?hard=true' : '';
    return requestJson<{
      product: Product | null;
      archived: boolean;
      physicallyDeleted: boolean;
    }>(`/api/products/${encodeURIComponent(id)}${qs}`, {
      method: 'DELETE',
    });
  },

  async fetchProductMovements(id: string): Promise<StockMovement[]> {
    const res = await requestJson<{ movements: StockMovement[] }>(
      `/api/products/${encodeURIComponent(id)}/movements`
    );
    return res.movements;
  },

  async fetchProductPriceHistory(id: string): Promise<ProductPriceHistory[]> {
    const res = await requestJson<{ history: ProductPriceHistory[] }>(
      `/api/products/${encodeURIComponent(id)}/price-history`
    );
    return res.history;
  },

  async fetchStockMovements(options?: {
    productId?: string;
    movementType?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
  }): Promise<StockMovement[]> {
    const params = new URLSearchParams();
    if (options?.productId) params.set('productId', options.productId);
    if (options?.movementType && options.movementType !== 'all') {
      params.set('movementType', options.movementType);
    }
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    if (options?.limit) params.set('limit', String(options.limit));
    const qs = params.toString();
    const res = await requestJson<{ movements: StockMovement[] }>(
      `/api/stock-movements${qs ? `?${qs}` : ''}`
    );
    return res.movements;
  },

  async createStockMovement(
    input: CreateStockMovementInput
  ): Promise<{ movement: StockMovement; product: Product }> {
    return requestJson<{ movement: StockMovement; product: Product }>('/api/stock-movements', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async fetchSales(options?: {
    date?: string;
    search?: string;
    status?: string;
    customerId?: string;
  }): Promise<Sale[]> {
    const params = new URLSearchParams();
    if (options?.date) params.set('date', options.date);
    if (options?.search) params.set('search', options.search);
    if (options?.status && options.status !== 'all') params.set('status', options.status);
    if (options?.customerId) params.set('customerId', options.customerId);
    const qs = params.toString();
    const res = await requestJson<{ sales: Sale[] }>(`/api/sales${qs ? `?${qs}` : ''}`);
    return res.sales;
  },

  async createSale(input: CreateSaleInput): Promise<{ sale: Sale; deduplicated: boolean }> {
    return requestJson<{ sale: Sale; deduplicated: boolean }>('/api/sales', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async fetchSaleReturns(options?: { saleId?: string }): Promise<SaleReturn[]> {
    const qs = options?.saleId ? `?saleId=${encodeURIComponent(options.saleId)}` : '';
    const res = await requestJson<{ returns: SaleReturn[] }>(`/api/sales/returns${qs}`);
    return res.returns;
  },

  async createSaleReturn(
    saleId: string,
    input: {
      returnType: 'partial' | 'total' | 'exchange';
      reason: string;
      responsible: string;
      operatorId?: string | null;
      refundMethod: RefundMethod;
      restock?: boolean;
      items: {
        saleItemId: string;
        qty: number;
        restock?: boolean;
        destination?: ReturnItemDestination;
      }[];
      exchangeItems?: { productId: string; qty: number }[];
      exchangePaymentMethod?: PaymentMethod;
      exchangeAmountReceivedCents?: number | null;
      idempotencyKey?: string;
    }
  ): Promise<{
    saleReturn: SaleReturn;
    sale: Sale;
    exchangeSale: Sale | null;
    deduplicated: boolean;
  }> {
    return requestJson(`/api/sales/${encodeURIComponent(saleId)}/returns`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async cancelSale(
    saleId: string,
    input: {
      reason: string;
      operatorId?: string | null;
      operatorName?: string;
      refundMethod?: RefundMethod;
      restock?: boolean;
      idempotencyKey?: string;
    }
  ): Promise<{
    cancellation: SaleCancellation;
    sale: Sale;
    deduplicated: boolean;
  }> {
    return requestJson(`/api/sales/${encodeURIComponent(saleId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // --- Stage 03: Suppliers ---
  async fetchSuppliers(options?: {
    status?: 'active' | 'inactive' | 'all';
    search?: string;
  }): Promise<Supplier[]> {
    const params = new URLSearchParams();
    if (options?.status) params.set('status', options.status);
    if (options?.search) params.set('search', options.search);
    const qs = params.toString();
    const res = await requestJson<{ suppliers: Supplier[] }>(
      `/api/suppliers${qs ? `?${qs}` : ''}`
    );
    return res.suppliers;
  },

  async getSupplierDetail(
    id: string
  ): Promise<{ supplier: Supplier; purchaseHistory: SupplierPurchaseHistoryItem[] }> {
    return requestJson<{ supplier: Supplier; purchaseHistory: SupplierPurchaseHistoryItem[] }>(
      `/api/suppliers/${encodeURIComponent(id)}`
    );
  },

  async createSupplier(input: SupplierInput): Promise<Supplier> {
    const res = await requestJson<{ supplier: Supplier }>('/api/suppliers', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.supplier;
  },

  async updateSupplier(id: string, input: Partial<SupplierInput>): Promise<Supplier> {
    const res = await requestJson<{ supplier: Supplier }>(
      `/api/suppliers/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.supplier;
  },

  async deleteSupplier(
    id: string,
    options?: { hard?: boolean }
  ): Promise<{ supplier: Supplier; archived: boolean; physicallyDeleted: boolean }> {
    const qs = options?.hard ? '?hard=true' : '';
    return requestJson<{ supplier: Supplier; archived: boolean; physicallyDeleted: boolean }>(
      `/api/suppliers/${encodeURIComponent(id)}${qs}`,
      { method: 'DELETE' }
    );
  },

  // --- Stage 03: Purchases ---
  async fetchPurchases(options?: {
    status?: 'all' | 'draft' | 'received' | 'cancelled';
    supplierId?: string;
    search?: string;
  }): Promise<Purchase[]> {
    const params = new URLSearchParams();
    if (options?.status && options.status !== 'all') params.set('status', options.status);
    if (options?.supplierId) params.set('supplierId', options.supplierId);
    if (options?.search) params.set('search', options.search);
    const qs = params.toString();
    const res = await requestJson<{ purchases: Purchase[] }>(
      `/api/purchases${qs ? `?${qs}` : ''}`
    );
    return res.purchases;
  },

  async getPurchase(id: string): Promise<Purchase> {
    const res = await requestJson<{ purchase: Purchase }>(
      `/api/purchases/${encodeURIComponent(id)}`
    );
    return res.purchase;
  },

  async createPurchase(input: CreatePurchaseInput): Promise<Purchase> {
    const res = await requestJson<{ purchase: Purchase }>('/api/purchases', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.purchase;
  },

  async updatePurchase(id: string, input: Partial<CreatePurchaseInput>): Promise<Purchase> {
    const res = await requestJson<{ purchase: Purchase }>(
      `/api/purchases/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.purchase;
  },

  async receivePurchase(
    id: string,
    input: ReceivePurchaseInput
  ): Promise<{ purchase: Purchase; deduplicated: boolean }> {
    return requestJson<{ purchase: Purchase; deduplicated: boolean }>(
      `/api/purchases/${encodeURIComponent(id)}/receive`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  },

  async deletePurchase(id: string, mode: 'cancel' | 'delete' = 'delete'): Promise<void> {
    await requestJson(`/api/purchases/${encodeURIComponent(id)}?mode=${mode}`, {
      method: 'DELETE',
    });
  },

  // --- Stage 03: Accounts Payable ---
  async fetchPayables(options?: {
    status?: 'all' | EffectivePayableStatus;
    supplierId?: string;
    purchaseId?: string;
    dueStart?: string;
    dueEnd?: string;
    search?: string;
  }): Promise<AccountPayable[]> {
    const params = new URLSearchParams();
    if (options?.status && options.status !== 'all') params.set('status', options.status);
    if (options?.supplierId) params.set('supplierId', options.supplierId);
    if (options?.purchaseId) params.set('purchaseId', options.purchaseId);
    if (options?.dueStart) params.set('dueStart', options.dueStart);
    if (options?.dueEnd) params.set('dueEnd', options.dueEnd);
    if (options?.search) params.set('search', options.search);
    const qs = params.toString();
    const res = await requestJson<{ payables: AccountPayable[] }>(
      `/api/payables${qs ? `?${qs}` : ''}`
    );
    return res.payables;
  },

  async fetchPayablesSummary(): Promise<PayablesSummary> {
    const res = await requestJson<{ summary: PayablesSummary }>('/api/payables/summary');
    return res.summary;
  },

  async createPayable(input: CreatePayableInput): Promise<AccountPayable> {
    const res = await requestJson<{ payable: AccountPayable }>('/api/payables', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.payable;
  },

  async payPayable(
    id: string,
    input: RegisterPayablePaymentInput
  ): Promise<{ payable: AccountPayable; payment: PayablePayment; deduplicated: boolean }> {
    return requestJson<{
      payable: AccountPayable;
      payment: PayablePayment;
      deduplicated: boolean;
    }>(`/api/payables/${encodeURIComponent(id)}/payments`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // --- Stage 03: Purchase Returns ---
  async fetchPurchaseReturns(options?: {
    purchaseId?: string;
    supplierId?: string;
  }): Promise<PurchaseReturn[]> {
    const params = new URLSearchParams();
    if (options?.purchaseId) params.set('purchaseId', options.purchaseId);
    if (options?.supplierId) params.set('supplierId', options.supplierId);
    const qs = params.toString();
    const res = await requestJson<{ returns: PurchaseReturn[] }>(
      `/api/purchase-returns${qs ? `?${qs}` : ''}`
    );
    return res.returns;
  },

  async createPurchaseReturn(
    purchaseId: string,
    input: CreatePurchaseReturnInput
  ): Promise<{ purchaseReturn: PurchaseReturn; deduplicated: boolean }> {
    return requestJson<{ purchaseReturn: PurchaseReturn; deduplicated: boolean }>(
      `/api/purchases/${encodeURIComponent(purchaseId)}/returns`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  },

  async fetchSettings(): Promise<Record<string, unknown>> {
    const res = await requestJson<{ settings: Record<string, unknown> }>('/api/settings');
    return res.settings;
  },

  async saveSetting(key: string, value: unknown): Promise<void> {
    await requestJson(`/api/settings/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ value }),
    });
  },

  async fetchImportStatus(): Promise<LegacyImportStatus> {
    return requestJson<LegacyImportStatus>('/api/import/localstorage/status');
  },

  async importLegacyData(payload: LegacyImportPayload): Promise<LegacyImportStatus> {
    return requestJson<LegacyImportStatus>('/api/import/localstorage', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async exportBackup(): Promise<unknown> {
    return requestJson<unknown>('/api/backup/export');
  },

  async validateBackup(backup: unknown): Promise<BackupValidationResult> {
    return requestJson<BackupValidationResult>('/api/backup/validate', {
      method: 'POST',
      body: JSON.stringify(backup),
    });
  },

  async restoreBackup(backup: unknown): Promise<RestoreBackupResult> {
    return requestJson<RestoreBackupResult>('/api/backup/restore', {
      method: 'POST',
      body: JSON.stringify({ confirm: true, backup }),
    });
  },

  // --- Stage 04: Cash Control ---
  async fetchActiveCashSession(): Promise<CashSession | null> {
    const res = await requestJson<{ session: CashSession | null }>('/api/cash-sessions/active');
    return res.session;
  },

  async fetchCashSessions(status: 'all' | 'open' | 'closed' = 'all'): Promise<CashSession[]> {
    const qs = status !== 'all' ? `?status=${status}` : '';
    const res = await requestJson<{ sessions: CashSession[] }>(`/api/cash-sessions${qs}`);
    return res.sessions;
  },

  async getCashSession(id: string): Promise<CashSession> {
    const res = await requestJson<{ session: CashSession }>(
      `/api/cash-sessions/${encodeURIComponent(id)}`
    );
    return res.session;
  },

  async openCashSession(input: {
    openingBalanceCents: number;
    openedBy: string;
    openingNotes?: string | null;
    idempotencyKey?: string;
  }): Promise<{ session: CashSession; deduplicated: boolean }> {
    return requestJson<{ session: CashSession; deduplicated: boolean }>('/api/cash-sessions/open', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async createCashMovement(
    sessionId: string,
    input: {
      movementType: CashMovementType;
      direction?: 'in' | 'out';
      amountCents: number;
      description: string;
      responsible: string;
      category?: string;
      notes?: string | null;
      idempotencyKey?: string;
    }
  ): Promise<{ session: CashSession; movement: CashMovement; deduplicated: boolean }> {
    return requestJson<{ session: CashSession; movement: CashMovement; deduplicated: boolean }>(
      `/api/cash-sessions/${encodeURIComponent(sessionId)}/movements`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  },

  async closeCashSession(
    sessionId: string,
    input: {
      countedCashCents: number;
      closedBy: string;
      closingNotes?: string | null;
      idempotencyKey?: string;
    }
  ): Promise<{ session: CashSession; deduplicated: boolean }> {
    return requestJson<{ session: CashSession; deduplicated: boolean }>(
      `/api/cash-sessions/${encodeURIComponent(sessionId)}/close`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  },

  async fetchCashMovements(options?: {
    cashSessionId?: string;
    movementType?: string;
    limit?: number;
  }): Promise<CashMovement[]> {
    const params = new URLSearchParams();
    if (options?.cashSessionId) params.set('cashSessionId', options.cashSessionId);
    if (options?.movementType && options.movementType !== 'all') {
      params.set('movementType', options.movementType);
    }
    if (options?.limit) params.set('limit', String(options.limit));
    const qs = params.toString();
    const res = await requestJson<{ movements: CashMovement[] }>(
      `/api/cash-sessions/movements${qs ? `?${qs}` : ''}`
    );
    return res.movements;
  },

  async fetchPaymentReconciliation(options?: {
    cashSessionId?: string;
    preset?: PeriodPreset;
    startDate?: string;
    endDate?: string;
  }): Promise<PaymentReconciliation> {
    const params = new URLSearchParams();
    if (options?.cashSessionId) params.set('cashSessionId', options.cashSessionId);
    if (options?.preset) params.set('preset', options.preset);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    const qs = params.toString();
    const res = await requestJson<{ reconciliation: PaymentReconciliation }>(
      `/api/cash-sessions/reconciliation${qs ? `?${qs}` : ''}`
    );
    return res.reconciliation;
  },

  // --- Stage 04: Financial Module & Cash Flow ---
  async createFinancialEntry(input: {
    entryType: 'revenue' | 'expense';
    category: string;
    description: string;
    amountCents: number;
    competenceDate: string;
    settlementDate?: string | null;
    paymentMethod?: string | null;
    status: 'pending' | 'paid';
    notes?: string | null;
    idempotencyKey?: string;
  }): Promise<{ entry: FinancialEntry; deduplicated: boolean }> {
    return requestJson<{ entry: FinancialEntry; deduplicated: boolean }>('/api/financial/entries', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateFinancialEntry(
    id: string,
    input: {
      category?: string;
      description?: string;
      amountCents?: number;
      competenceDate?: string;
      settlementDate?: string | null;
      paymentMethod?: string | null;
      status?: 'pending' | 'paid' | 'cancelled';
      notes?: string | null;
    }
  ): Promise<FinancialEntry> {
    const res = await requestJson<{ entry: FinancialEntry }>(
      `/api/financial/entries/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.entry;
  },

  async fetchIntegratedRevenues(options?: {
    preset?: PeriodPreset;
    startDate?: string;
    endDate?: string;
    search?: string;
  }): Promise<IntegratedRevenuesResponse> {
    const params = new URLSearchParams();
    if (options?.preset) params.set('preset', options.preset);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    if (options?.search) params.set('search', options.search);
    const qs = params.toString();
    return requestJson<IntegratedRevenuesResponse>(
      `/api/financial/revenues${qs ? `?${qs}` : ''}`
    );
  },

  async fetchIntegratedExpenses(options?: {
    preset?: PeriodPreset;
    startDate?: string;
    endDate?: string;
    category?: string;
    status?: string;
    search?: string;
  }): Promise<IntegratedExpensesResponse> {
    const params = new URLSearchParams();
    if (options?.preset) params.set('preset', options.preset);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    if (options?.category && options.category !== 'Todas') params.set('category', options.category);
    if (options?.status && options.status !== 'all') params.set('status', options.status);
    if (options?.search) params.set('search', options.search);
    const qs = params.toString();
    return requestJson<IntegratedExpensesResponse>(
      `/api/financial/expenses${qs ? `?${qs}` : ''}`
    );
  },

  async fetchCashFlow(options?: {
    preset?: PeriodPreset;
    startDate?: string;
    endDate?: string;
  }): Promise<CashFlowReport> {
    const params = new URLSearchParams();
    if (options?.preset) params.set('preset', options.preset);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    const qs = params.toString();
    const res = await requestJson<{ cashFlow: CashFlowReport }>(
      `/api/financial/cash-flow${qs ? `?${qs}` : ''}`
    );
    return res.cashFlow;
  },

  // --- Stage 04: Management Reports & DRE ---
  async fetchManagementReports(options?: {
    preset?: PeriodPreset;
    startDate?: string;
    endDate?: string;
  }): Promise<ManagementReports> {
    const params = new URLSearchParams();
    if (options?.preset) params.set('preset', options.preset);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    const qs = params.toString();
    const res = await requestJson<{ reports: ManagementReports }>(
      `/api/reports/management${qs ? `?${qs}` : ''}`
    );
    return res.reports;
  },

  async fetchDreReport(options?: {
    preset?: PeriodPreset;
    startDate?: string;
    endDate?: string;
  }): Promise<DreReport> {
    const params = new URLSearchParams();
    if (options?.preset) params.set('preset', options.preset);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    const qs = params.toString();
    const res = await requestJson<{ dre: DreReport }>(
      `/api/reports/dre${qs ? `?${qs}` : ''}`
    );
    return res.dre;
  },

  // --- Stage 05 & 0007: Operators & Audit ---
  async fetchOperators(includeInactive = false): Promise<Operator[]> {
    const qs = includeInactive ? '?includeInactive=true' : '';
    const res = await requestJson<{ operators: Operator[] }>(`/api/operators${qs}`);
    return res.operators;
  },

  async createOperator(input: {
    name: string;
    login?: string | null;
    password?: string;
    role: 'admin' | 'manager' | 'cashier' | 'custom';
    pinCode?: string | null;
    defaultCommissionPercent?: number;
    canCancelSale?: boolean;
    canRefundSale?: boolean;
    canOverrideDiscount?: boolean;
    maxDiscountPercent?: number;
    canApproveInventory?: boolean;
    canManagePromotions?: boolean;
    canManageSettings?: boolean;
    canOpenCloseCash?: boolean;
    canSell?: boolean;
    canChangePrices?: boolean;
    canViewCostsMargins?: boolean;
    canManageProducts?: boolean;
    canAdjustStock?: boolean;
    canManageCustomers?: boolean;
    canAuthorizeCredit?: boolean;
    canReceivePayments?: boolean;
    canReversePayments?: boolean;
    canViewFinancialReports?: boolean;
    canManageUsers?: boolean;
    canViewAuditLogs?: boolean;
    canSellExpiredBatch?: boolean;
    canManageGoals?: boolean;
    canApproveCommissions?: boolean;
    canSendAnnouncements?: boolean;
    active?: boolean;
  }): Promise<Operator> {
    const res = await requestJson<{ operator: Operator }>('/api/operators', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.operator;
  },

  async updateOperator(
    id: string,
    input: Partial<{
      name: string;
      login: string | null;
      role: 'admin' | 'manager' | 'cashier' | 'custom';
      pinCode: string | null;
      defaultCommissionPercent: number;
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
    }>
  ): Promise<Operator> {
    const res = await requestJson<{ operator: Operator }>(
      `/api/operators/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.operator;
  },

  async resetOperatorPassword(
    id: string,
    input: { newPassword: string; reason?: string | null }
  ): Promise<void> {
    await requestJson(`/api/operators/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async fetchAuditLogs(options?: {
    entityType?: string;
    entityId?: string;
    module?: string;
    action?: string;
    operatorId?: string;
    outcome?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    limit?: number;
  }): Promise<AuditLog[]> {
    const params = new URLSearchParams();
    if (options?.entityType) params.set('entityType', options.entityType);
    if (options?.entityId) params.set('entityId', options.entityId);
    if (options?.module && options.module !== 'all') params.set('module', options.module);
    if (options?.action) params.set('action', options.action);
    if (options?.operatorId) params.set('operatorId', options.operatorId);
    if (options?.outcome && options.outcome !== 'all') params.set('outcome', options.outcome);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    if (options?.search) params.set('search', options.search);
    if (options?.limit) params.set('limit', String(options.limit));
    const qs = params.toString();
    const res = await requestJson<{ logs: AuditLog[] }>(
      `/api/operators/audit-logs${qs ? `?${qs}` : ''}`
    );
    return res.logs;
  },

  // --- Stage 05 & 0007: Customers, CRM & Crediário ---
  async fetchCustomers(options?: {
    includeInactive?: boolean;
    status?: 'active' | 'inactive' | 'all';
    personType?: 'pf' | 'pj' | 'all';
    search?: string;
  }): Promise<Customer[]> {
    const params = new URLSearchParams();
    if (options?.includeInactive) params.set('includeInactive', 'true');
    if (options?.status) params.set('status', options.status);
    if (options?.personType && options.personType !== 'all') params.set('personType', options.personType);
    if (options?.search) params.set('search', options.search);
    const qs = params.toString();
    const res = await requestJson<{ customers: Customer[] }>(
      `/api/customers${qs ? `?${qs}` : ''}`
    );
    return res.customers;
  },

  async fetchCustomersPaginated(options?: {
    status?: 'active' | 'inactive' | 'all';
    personType?: 'pf' | 'pj' | 'all';
    search?: string;
    page?: number;
    pageSize?: number;
    sortBy?: 'name' | 'createdAt' | 'creditLimit' | 'openReceivables';
    sortDir?: 'asc' | 'desc';
  }): Promise<PaginatedCustomersResult> {
    const params = new URLSearchParams();
    if (options?.status) params.set('status', options.status);
    if (options?.personType && options.personType !== 'all') {
      params.set('personType', options.personType);
    }
    if (options?.search) params.set('search', options.search);
    if (options?.page) params.set('page', String(options.page));
    if (options?.pageSize) params.set('pageSize', String(options.pageSize));
    if (options?.sortBy) params.set('sortBy', options.sortBy);
    if (options?.sortDir) params.set('sortDir', options.sortDir);
    const qs = params.toString();
    return requestJson<PaginatedCustomersResult>(`/api/customers${qs ? `?${qs}` : ''}`);
  },

  async getCustomerDetail(id: string): Promise<{
    customer: Customer;
    creditLedger: CustomerCreditLedgerEntry[];
    receivables: CustomerReceivable[];
  }> {
    return requestJson(`/api/customers/${encodeURIComponent(id)}`);
  },

  async fetchCustomerCrmProfile(
    id: string,
    options?: { startDate?: string; endDate?: string }
  ): Promise<CustomerCrmProfile> {
    const params = new URLSearchParams();
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    const qs = params.toString();
    return requestJson<CustomerCrmProfile>(
      `/api/customers/${encodeURIComponent(id)}/crm${qs ? `?${qs}` : ''}`
    );
  },

  async createCustomerInteraction(
    customerId: string,
    input: {
      interactionType: 'note' | 'call' | 'whatsapp' | 'visit' | 'collection' | 'other';
      summary: string;
      details?: string | null;
    }
  ): Promise<CustomerInteraction> {
    const res = await requestJson<{ interaction: CustomerInteraction }>(
      `/api/customers/${encodeURIComponent(customerId)}/interactions`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return res.interaction;
  },

  async createCustomer(input: {
    personType?: 'pf' | 'pj';
    name: string;
    tradeName?: string | null;
    document?: string | null;
    birthDate?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
    email?: string | null;
    address?: string | null;
    addressZip?: string | null;
    addressStreet?: string | null;
    addressNumber?: string | null;
    addressComplement?: string | null;
    addressNeighborhood?: string | null;
    addressCity?: string | null;
    addressState?: string | null;
    notes?: string | null;
    creditLimitCents: number;
    creditLimitReason?: string | null;
    active?: boolean;
  }): Promise<Customer> {
    const res = await requestJson<{ customer: Customer }>('/api/customers', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.customer;
  },

  async updateCustomer(
    id: string,
    input: Partial<{
      personType: 'pf' | 'pj';
      name: string;
      tradeName: string | null;
      document: string | null;
      birthDate: string | null;
      phone: string | null;
      whatsapp: string | null;
      email: string | null;
      address: string | null;
      addressZip: string | null;
      addressStreet: string | null;
      addressNumber: string | null;
      addressComplement: string | null;
      addressNeighborhood: string | null;
      addressCity: string | null;
      addressState: string | null;
      notes: string | null;
      creditLimitCents: number;
      creditLimitReason: string | null;
      active: boolean;
    }>
  ): Promise<Customer> {
    const res = await requestJson<{ customer: Customer }>(
      `/api/customers/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.customer;
  },

  async updateCustomerCreditLimit(
    id: string,
    input: { creditLimitCents: number; reason: string; operatorId?: string | null }
  ): Promise<Customer> {
    const res = await requestJson<{ customer: Customer }>(
      `/api/customers/${encodeURIComponent(id)}/credit-limit`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return res.customer;
  },

  async deleteCustomer(
    id: string,
    options?: { hard?: boolean }
  ): Promise<{ customer: Customer | null; archived: boolean; physicallyDeleted: boolean }> {
    const qs = options?.hard ? '?hard=true' : '';
    return requestJson(`/api/customers/${encodeURIComponent(id)}${qs}`, {
      method: 'DELETE',
    });
  },

  async adjustCustomerCredit(
    id: string,
    input: { entryType: 'credit' | 'debit'; amountCents: number; note: string }
  ): Promise<{ customer: Customer; entry: CustomerCreditLedgerEntry }> {
    return requestJson(`/api/customers/${encodeURIComponent(id)}/credit`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async fetchCustomerReceivables(options?: {
    customerId?: string;
    status?: string;
  }): Promise<CustomerReceivable[]> {
    const params = new URLSearchParams();
    if (options?.customerId) params.set('customerId', options.customerId);
    if (options?.status && options.status !== 'all') params.set('status', options.status);
    const qs = params.toString();
    const res = await requestJson<{ receivables: CustomerReceivable[] }>(
      `/api/customers/receivables/list${qs ? `?${qs}` : ''}`
    );
    return res.receivables;
  },

  async fetchReceivablesReport(options?: {
    customerId?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<ReceivablesReport> {
    const params = new URLSearchParams();
    if (options?.customerId) params.set('customerId', options.customerId);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    const qs = params.toString();
    return requestJson<ReceivablesReport>(`/api/customers/receivables/report${qs ? `?${qs}` : ''}`);
  },

  async payCustomerReceivable(
    receivableId: string,
    input: {
      amountCents?: number;
      principalCents?: number;
      interestCents?: number;
      fineCents?: number;
      discountCents?: number;
      method: 'Dinheiro' | 'Pix' | 'Transferência' | 'Cartão Débito' | 'Cartão Crédito';
      paymentDate?: string;
      note?: string | null;
      operatorId?: string | null;
      idempotencyKey?: string;
    }
  ): Promise<{ receivable: CustomerReceivable; paymentId: string; deduplicated: boolean }> {
    return requestJson(
      `/api/customers/receivables/${encodeURIComponent(receivableId)}/payments`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  },

  async reverseReceivablePayment(
    paymentId: string,
    input: { reason: string; operatorId?: string | null; idempotencyKey?: string }
  ): Promise<{ receivable: CustomerReceivable; reversalId: string; deduplicated: boolean }> {
    return requestJson(
      `/api/customers/receivables/payments/${encodeURIComponent(paymentId)}/reverse`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  },

  async renegotiateReceivables(
    customerId: string,
    input: {
      receivableIds: string[];
      discountCents?: number;
      interestCents?: number;
      installmentsCount: number;
      firstDueDate: string;
      intervalDays?: number;
      reason: string;
      operatorId?: string | null;
    }
  ): Promise<{ renegotiationId: string; newReceivables: CustomerReceivable[] }> {
    return requestJson(`/api/customers/${encodeURIComponent(customerId)}/receivables/renegotiate`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // --- Stage 05 & 0007: Promotions ---
  async fetchPromotions(activeOnly = false): Promise<Promotion[]> {
    const qs = activeOnly ? '?activeOnly=true' : '';
    const res = await requestJson<{ promotions: Promotion[] }>(`/api/promotions${qs}`);
    return res.promotions;
  },

  async createPromotion(input: {
    name: string;
    description?: string | null;
    promoType: string;
    scope: 'product' | 'category' | 'all';
    productId?: string | null;
    categoryName?: string | null;
    discountPercent?: number | null;
    discountCents?: number | null;
    promotionalPriceCents?: number | null;
    buyQty?: number | null;
    getQty?: number | null;
    progressiveTiers?: ProgressiveTier[] | null;
    startsAt?: string | null;
    endsAt?: string | null;
    usageLimit?: number | null;
    priority?: number;
    combinable?: boolean;
    incompatibleGroup?: string | null;
    validDays?: number[] | null;
    validStartTime?: string | null;
    validEndTime?: string | null;
    minQty?: number | null;
    minOrderCents?: number | null;
    limitPerCustomer?: number | null;
    allowManualCombine?: boolean;
    status?: 'active' | 'paused' | 'ended';
    active?: boolean;
  }): Promise<Promotion> {
    const res = await requestJson<{ promotion: Promotion }>('/api/promotions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.promotion;
  },

  async updatePromotion(
    id: string,
    input: Record<string, unknown>
  ): Promise<Promotion> {
    const res = await requestJson<{ promotion: Promotion }>(
      `/api/promotions/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.promotion;
  },

  async evaluatePromotions(input: {
    items: { productId: string; qty: number }[];
    manualDiscountPercent?: number;
    customerId?: string | null;
  }): Promise<CartPromotionsEvaluation> {
    const res = await requestJson<{ evaluation: CartPromotionsEvaluation }>(
      '/api/promotions/evaluate',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return res.evaluation;
  },

  // --- Stage 05 & 0007: Physical Inventory Counts ---
  async fetchInventoryCounts(): Promise<InventoryCount[]> {
    const res = await requestJson<{ inventoryCounts: InventoryCount[] }>('/api/inventories');
    return res.inventoryCounts;
  },

  async fetchInventoryDivergenceReport(id: string): Promise<InventoryDivergenceReport> {
    return requestJson<InventoryDivergenceReport>(
      `/api/inventories/${encodeURIComponent(id)}/divergence-report`
    );
  },

  async createInventoryCount(input: {
    title: string;
    scope: 'all' | 'category' | 'selected';
    categoryFilter?: string | null;
    productIds?: string[];
    openedBy: string;
    notes?: string | null;
  }): Promise<InventoryCount> {
    const res = await requestJson<{ inventoryCount: InventoryCount }>('/api/inventories', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.inventoryCount;
  },

  async updateInventoryCountItems(
    id: string,
    items: { productId: string; countedStock: number | null; reason?: string | null }[],
    responsible?: string | null
  ): Promise<InventoryCount> {
    const res = await requestJson<{ inventoryCount: InventoryCount }>(
      `/api/inventories/${encodeURIComponent(id)}/items`,
      {
        method: 'PUT',
        body: JSON.stringify({ items, responsible: responsible ?? undefined }),
      }
    );
    return res.inventoryCount;
  },

  async approveInventoryCount(
    id: string,
    input: {
      approvedBy: string;
      notes?: string | null;
      idempotencyKey?: string;
    }
  ): Promise<{
    inventoryCount: InventoryCount;
    adjustmentsCount: number;
    deduplicated: boolean;
  }> {
    return requestJson(`/api/inventories/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // --- Stage 05 & 0007: Product Batches & Expiry ---
  async fetchBatches(options?: {
    productId?: string;
    status?: string;
  }): Promise<ProductBatch[]> {
    const params = new URLSearchParams();
    if (options?.productId) params.set('productId', options.productId);
    if (options?.status && options.status !== 'all') params.set('status', options.status);
    const qs = params.toString();
    const res = await requestJson<{ batches: ProductBatch[] }>(
      `/api/batches${qs ? `?${qs}` : ''}`
    );
    return res.batches;
  },

  async fetchBatchesSummary(): Promise<BatchesSummary> {
    const res = await requestJson<{ summary: BatchesSummary }>('/api/batches/summary');
    return res.summary;
  },

  async fetchBatchMovements(batchId: string): Promise<BatchMovement[]> {
    const res = await requestJson<{ movements: BatchMovement[] }>(
      `/api/batches/${encodeURIComponent(batchId)}/movements`
    );
    return res.movements;
  },

  async createBatch(input: {
    productId: string;
    batchNumber: string;
    qty: number;
    unitCostCents?: number | null;
    manufactureDate?: string | null;
    expiryDate: string;
    supplierId?: string | null;
    purchaseId?: string | null;
    notes?: string | null;
  }): Promise<ProductBatch> {
    const res = await requestJson<{ batch: ProductBatch }>('/api/batches', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.batch;
  },

  async adjustBatchStock(
    batchId: string,
    input: {
      movementType: 'loss' | 'adjustment' | 'expired_writeoff';
      qty: number;
      direction?: 'in' | 'out';
      reason: string;
    }
  ): Promise<ProductBatch> {
    const res = await requestJson<{ batch: ProductBatch }>(
      `/api/batches/${encodeURIComponent(batchId)}/adjust`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return res.batch;
  },

  async updateBatch(
    id: string,
    input: Partial<{
      qty: number;
      unitCostCents: number | null;
      manufactureDate: string | null;
      expiryDate: string;
      notes: string | null;
      active: boolean;
    }>
  ): Promise<ProductBatch> {
    const res = await requestJson<{ batch: ProductBatch }>(
      `/api/batches/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.batch;
  },

  // --- Migration 0007: Sales Goals & Commissions ---
  async fetchSalesGoals(options?: {
    activeOnly?: boolean;
    operatorId?: string;
  }): Promise<SalesGoal[]> {
    const params = new URLSearchParams();
    if (options?.activeOnly) params.set('activeOnly', 'true');
    if (options?.operatorId) params.set('operatorId', options.operatorId);
    const qs = params.toString();
    const res = await requestJson<{ goals: SalesGoal[] }>(`/api/goals${qs ? `?${qs}` : ''}`);
    return res.goals;
  },

  async createSalesGoal(input: {
    title: string;
    goalType: 'store' | 'operator' | 'category';
    operatorId?: string | null;
    categoryName?: string | null;
    periodType: 'daily' | 'weekly' | 'monthly' | 'custom';
    startsAt: string;
    endsAt: string;
    targetCents: number;
    active?: boolean;
  }): Promise<SalesGoal> {
    const res = await requestJson<{ goal: SalesGoal }>('/api/goals', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.goal;
  },

  async updateSalesGoal(
    id: string,
    input: Partial<{
      title: string;
      goalType: 'store' | 'operator' | 'category';
      operatorId: string | null;
      categoryName: string | null;
      periodType: 'daily' | 'weekly' | 'monthly' | 'custom';
      startsAt: string;
      endsAt: string;
      targetCents: number;
      active: boolean;
    }>
  ): Promise<SalesGoal> {
    const res = await requestJson<{ goal: SalesGoal }>(`/api/goals/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
    return res.goal;
  },

  async fetchSellersRanking(options?: {
    startDate?: string;
    endDate?: string;
  }): Promise<SellerRanking[]> {
    const params = new URLSearchParams();
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    const qs = params.toString();
    const res = await requestJson<{ ranking: SellerRanking[] }>(
      `/api/goals/ranking${qs ? `?${qs}` : ''}`
    );
    return res.ranking;
  },

  async fetchCommissionRules(): Promise<CommissionRule[]> {
    const res = await requestJson<{ rules: CommissionRule[] }>('/api/commissions/rules');
    return res.rules;
  },

  async createCommissionRule(input: {
    name: string;
    scope: 'global' | 'operator' | 'category' | 'product';
    operatorId?: string | null;
    categoryName?: string | null;
    productId?: string | null;
    ratePercent: number;
    priority?: number;
    active?: boolean;
  }): Promise<CommissionRule> {
    const res = await requestJson<{ rule: CommissionRule }>('/api/commissions/rules', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.rule;
  },

  async updateCommissionRule(
    id: string,
    input: Partial<{
      name: string;
      scope: 'global' | 'operator' | 'category' | 'product';
      operatorId: string | null;
      categoryName: string | null;
      productId: string | null;
      ratePercent: number;
      priority: number;
      active: boolean;
    }>
  ): Promise<CommissionRule> {
    const res = await requestJson<{ rule: CommissionRule }>(
      `/api/commissions/rules/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      }
    );
    return res.rule;
  },

  async fetchSalesCommissions(options?: {
    operatorId?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<SalesCommission[]> {
    const params = new URLSearchParams();
    if (options?.operatorId) params.set('operatorId', options.operatorId);
    if (options?.status && options.status !== 'all') params.set('status', options.status);
    if (options?.startDate) params.set('startDate', options.startDate);
    if (options?.endDate) params.set('endDate', options.endDate);
    const qs = params.toString();
    const res = await requestJson<{ commissions: SalesCommission[] }>(
      `/api/commissions${qs ? `?${qs}` : ''}`
    );
    return res.commissions;
  },

  async approveCommission(id: string): Promise<SalesCommission> {
    const res = await requestJson<{ commission: SalesCommission }>(
      `/api/commissions/${encodeURIComponent(id)}/approve`,
      { method: 'POST' }
    );
    return res.commission;
  },

  async payCommission(
    id: string,
    input: {
      paymentMethod: 'Dinheiro' | 'Pix' | 'Transferência' | 'Boleto' | 'Cartão Débito' | 'Cartão Crédito';
      settlementDate?: string;
      note?: string | null;
    }
  ): Promise<SalesCommission> {
    const res = await requestJson<{ commission: SalesCommission }>(
      `/api/commissions/${encodeURIComponent(id)}/pay`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return res.commission;
  },

  // --- Stage 05: Commercial Settings ---
  async fetchCommercialSettings(): Promise<CommercialSettings> {
    const res = await requestJson<{ settings: CommercialSettings }>(
      '/api/settings/commercial'
    );
    return res.settings;
  },

  async saveCommercialSettings(
    settings: CommercialSettings
  ): Promise<CommercialSettings> {
    const res = await requestJson<{ settings: CommercialSettings }>(
      '/api/settings/commercial',
      {
        method: 'PUT',
        body: JSON.stringify(settings),
      }
    );
    return res.settings;
  },

  // --- Stage 05 & 0007: Notifications ---
  async fetchNotifications(options?: {
    sync?: boolean;
    includeDismissed?: boolean;
  }): Promise<{ notifications: AppNotification[]; unreadCount: number }> {
    const params = new URLSearchParams();
    if (options?.sync) params.set('sync', 'true');
    if (options?.includeDismissed) params.set('includeDismissed', 'true');
    const qs = params.toString();
    return requestJson(`/api/notifications${qs ? `?${qs}` : ''}`);
  },

  async syncNotifications(): Promise<{
    notifications: AppNotification[];
    unreadCount: number;
  }> {
    return requestJson('/api/notifications/sync', { method: 'POST' });
  },

  async createManualAnnouncement(input: {
    title: string;
    message: string;
    severity?: 'info' | 'warning' | 'critical';
    targetOperatorId?: string | null;
    targetRole?: 'admin' | 'manager' | 'cashier' | 'custom' | null;
  }): Promise<AppNotification> {
    const res = await requestJson<{ notification: AppNotification }>(
      '/api/notifications/announcements',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
    return res.notification;
  },

  async markNotificationRead(id: string, isRead = true): Promise<AppNotification> {
    const res = await requestJson<{ notification: AppNotification }>(
      `/api/notifications/${encodeURIComponent(id)}/read`,
      {
        method: 'POST',
        body: JSON.stringify({ isRead }),
      }
    );
    return res.notification;
  },

  async markAllNotificationsRead(): Promise<void> {
    await requestJson('/api/notifications/read-all', { method: 'POST' });
  },

  async dismissNotification(id: string): Promise<void> {
    await requestJson(`/api/notifications/${encodeURIComponent(id)}/dismiss`, {
      method: 'POST',
    });
  },

  // --- Stage 05: CSV Export / Import ---
  async exportCsv(
    entity: CsvEntity,
    options?: { inventoryCountId?: string }
  ): Promise<{ filename: string; csv: string }> {
    const qs = options?.inventoryCountId
      ? `?inventoryCountId=${encodeURIComponent(options.inventoryCountId)}`
      : '';
    return requestJson(`/api/csv/export/${entity}${qs}`);
  },

  async previewCsvImport(input: {
    entity: CsvEntity;
    csvText: string;
    inventoryCountId?: string;
  }): Promise<CsvPreviewResult> {
    const res = await requestJson<{ preview: CsvPreviewResult }>('/api/csv/preview', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.preview;
  },

  async commitCsvImport(input: {
    entity: CsvEntity;
    csvText: string;
    inventoryCountId?: string;
    confirmOverwrite?: boolean;
  }): Promise<{
    entity: CsvEntity;
    created: number;
    updated: number;
    errorsCount: number;
    errors: CsvRowError[];
  }> {
    const res = await requestJson<{
      result: {
        entity: CsvEntity;
        created: number;
        updated: number;
        errorsCount: number;
        errors: CsvRowError[];
      };
    }>('/api/csv/import', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.result;
  },
};

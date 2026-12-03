import {
  AccountPayable,
  CashFlowReport,
  CashMovement,
  CashMovementType,
  CashSession,
  DreReport,
  EffectivePayableStatus,
  FinancialEntry,
  IntegratedExpensesResponse,
  IntegratedRevenuesResponse,
  InventorySummary,
  ManagementReports,
  ManualStockMovementType,
  PayablePayment,
  PayablePaymentMethod,
  PayablesSummary,
  PaymentMethod,
  PaymentReconciliation,
  PeriodPreset,
  Product,
  ProductPriceHistory,
  Purchase,
  PurchaseReturn,
  Sale,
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

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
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

export interface CreateSaleInput {
  items: { productId: string; qty: number }[];
  discountPercent: number;
  paymentMethod: PaymentMethod;
  amountReceivedCents?: number | null;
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

export interface ReceivePurchaseInput {
  receivedAt?: string;
  paymentMode?: 'cash' | 'installments';
  installmentsCount?: number;
  firstDueDate?: string | null;
  installments?: { dueDate: string; amountCents: number }[];
  payCashNow?: boolean;
  cashPaymentMethod?: string;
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

  async fetchSales(): Promise<Sale[]> {
    const res = await requestJson<{ sales: Sale[] }>('/api/sales');
    return res.sales;
  },

  async createSale(input: CreateSaleInput): Promise<{ sale: Sale; deduplicated: boolean }> {
    return requestJson<{ sale: Sale; deduplicated: boolean }>('/api/sales', {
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
};

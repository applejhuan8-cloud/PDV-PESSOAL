import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const categories = pgTable(
  'categories',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_categories_name_unique').on(table.name),
  ]
);

export const products = pgTable(
  'products',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    barcode: text('barcode'),
    sku: text('sku'),
    description: text('description'),
    categoryId: text('category_id').references(() => categories.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    salePriceCents: integer('sale_price_cents').notNull(),
    costPriceCents: integer('cost_price_cents'),
    stock: integer('stock').notNull().default(0),
    minStock: integer('min_stock').notNull().default(0),
    unit: text('unit').notNull().default('un'),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_products_name').on(table.name),
    index('idx_products_category_id').on(table.categoryId),
    index('idx_products_active').on(table.active),
    uniqueIndex('idx_products_barcode_unique')
      .on(table.barcode)
      .where(sql`${table.barcode} IS NOT NULL AND ${table.barcode} <> ''`),
    uniqueIndex('idx_products_sku_unique')
      .on(table.sku)
      .where(sql`${table.sku} IS NOT NULL AND ${table.sku} <> ''`),
    check('chk_products_sale_price_nonneg', sql`${table.salePriceCents} >= 0`),
    check(
      'chk_products_cost_price_nonneg',
      sql`${table.costPriceCents} IS NULL OR ${table.costPriceCents} >= 0`
    ),
    check('chk_products_stock_nonneg', sql`${table.stock} >= 0`),
    check('chk_products_min_stock_nonneg', sql`${table.minStock} >= 0`),
  ]
);

export const sales = pgTable(
  'sales',
  {
    id: text('id').primaryKey(),
    soldAt: timestamp('sold_at', { withTimezone: true }).notNull(),
    subtotalCents: integer('subtotal_cents').notNull(),
    discountPercent: numeric('discount_percent', { precision: 5, scale: 2 })
      .notNull()
      .default('0.00'),
    discountCents: integer('discount_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull(),
    paymentMethod: text('payment_method').notNull(),
    amountReceivedCents: integer('amount_received_cents'),
    changeCents: integer('change_cents'),
    status: text('status').notNull().default('completed'),
    cashSessionId: text('cash_session_id').references(() => cashSessions.id, {
      onDelete: 'restrict',
      onUpdate: 'cascade',
    }),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_sales_sold_at').on(table.soldAt),
    index('idx_sales_payment_method').on(table.paymentMethod),
    index('idx_sales_status').on(table.status),
    index('idx_sales_cash_session_id').on(table.cashSessionId),
    uniqueIndex('idx_sales_idempotency_key')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('chk_sales_subtotal_nonneg', sql`${table.subtotalCents} >= 0`),
    check('chk_sales_discount_nonneg', sql`${table.discountCents} >= 0`),
    check('chk_sales_total_nonneg', sql`${table.totalCents} >= 0`),
    check(
      'chk_sales_received_nonneg',
      sql`${table.amountReceivedCents} IS NULL OR ${table.amountReceivedCents} >= 0`
    ),
    check(
      'chk_sales_change_nonneg',
      sql`${table.changeCents} IS NULL OR ${table.changeCents} >= 0`
    ),
  ]
);

export const saleItems = pgTable(
  'sale_items',
  {
    id: text('id').primaryKey(),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    productId: text('product_id').references(() => products.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    productName: text('product_name').notNull(),
    qty: integer('qty').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    unitCostCents: integer('unit_cost_cents'),
    lineTotalCents: integer('line_total_cents').notNull(),
  },
  (table) => [
    index('idx_sale_items_sale_id').on(table.saleId),
    index('idx_sale_items_product_id').on(table.productId),
    check('chk_sale_items_qty_pos', sql`${table.qty} > 0`),
    check('chk_sale_items_unit_price_nonneg', sql`${table.unitPriceCents} >= 0`),
    check(
      'chk_sale_items_unit_cost_nonneg',
      sql`${table.unitCostCents} IS NULL OR ${table.unitCostCents} >= 0`
    ),
    check('chk_sale_items_line_total_nonneg', sql`${table.lineTotalCents} >= 0`),
  ]
);

export const payments = pgTable(
  'payments',
  {
    id: text('id').primaryKey(),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    method: text('method').notNull(),
    amountCents: integer('amount_cents').notNull(),
    amountReceivedCents: integer('amount_received_cents'),
    changeCents: integer('change_cents'),
    paidAt: timestamp('paid_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_payments_sale_id').on(table.saleId),
    index('idx_payments_method').on(table.method),
    check('chk_payments_amount_nonneg', sql`${table.amountCents} >= 0`),
    check(
      'chk_payments_received_nonneg',
      sql`${table.amountReceivedCents} IS NULL OR ${table.amountReceivedCents} >= 0`
    ),
    check(
      'chk_payments_change_nonneg',
      sql`${table.changeCents} IS NULL OR ${table.changeCents} >= 0`
    ),
  ]
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    movementType: text('movement_type').notNull(),
    qtyDelta: integer('qty_delta').notNull(),
    previousStock: integer('previous_stock').notNull(),
    newStock: integer('new_stock').notNull(),
    referenceType: text('reference_type'),
    referenceId: text('reference_id'),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_stock_movements_product_id').on(table.productId),
    index('idx_stock_movements_created_at').on(table.createdAt),
    index('idx_stock_movements_reference').on(table.referenceType, table.referenceId),
    check('chk_stock_movements_prev_nonneg', sql`${table.previousStock} >= 0`),
    check('chk_stock_movements_new_nonneg', sql`${table.newStock} >= 0`),
  ]
);

export const productPriceHistory = pgTable(
  'product_price_history',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    changeType: text('change_type').notNull(),
    previousSalePriceCents: integer('previous_sale_price_cents'),
    newSalePriceCents: integer('new_sale_price_cents').notNull(),
    previousCostPriceCents: integer('previous_cost_price_cents'),
    newCostPriceCents: integer('new_cost_price_cents'),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_price_history_product_id').on(table.productId),
    index('idx_price_history_created_at').on(table.createdAt),
    check(
      'chk_price_history_prev_sale_nonneg',
      sql`${table.previousSalePriceCents} IS NULL OR ${table.previousSalePriceCents} >= 0`
    ),
    check('chk_price_history_new_sale_nonneg', sql`${table.newSalePriceCents} >= 0`),
    check(
      'chk_price_history_prev_cost_nonneg',
      sql`${table.previousCostPriceCents} IS NULL OR ${table.previousCostPriceCents} >= 0`
    ),
    check(
      'chk_price_history_new_cost_nonneg',
      sql`${table.newCostPriceCents} IS NULL OR ${table.newCostPriceCents} >= 0`
    ),
  ]
);

export const suppliers = pgTable(
  'suppliers',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    tradeName: text('trade_name'),
    document: text('document'),
    phone: text('phone'),
    whatsapp: text('whatsapp'),
    email: text('email'),
    addressStreet: text('address_street'),
    addressNumber: text('address_number'),
    addressComplement: text('address_complement'),
    addressNeighborhood: text('address_neighborhood'),
    addressCity: text('address_city'),
    addressState: text('address_state'),
    addressZip: text('address_zip'),
    notes: text('notes'),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_suppliers_name').on(table.name),
    index('idx_suppliers_active').on(table.active),
    uniqueIndex('idx_suppliers_document_unique')
      .on(table.document)
      .where(sql`${table.document} IS NOT NULL AND ${table.document} <> ''`),
  ]
);

export const purchases = pgTable(
  'purchases',
  {
    id: text('id').primaryKey(),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    documentNumber: text('document_number'),
    purchaseDate: timestamp('purchase_date', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    status: text('status').notNull().default('draft'),
    paymentMode: text('payment_mode').notNull().default('cash'),
    installmentsCount: integer('installments_count').notNull().default(1),
    firstDueDate: text('first_due_date'),
    subtotalCents: integer('subtotal_cents').notNull(),
    discountCents: integer('discount_cents').notNull().default(0),
    freightCents: integer('freight_cents').notNull().default(0),
    otherExpensesCents: integer('other_expenses_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull(),
    notes: text('notes'),
    receiveIdempotencyKey: text('receive_idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_purchases_supplier_id').on(table.supplierId),
    index('idx_purchases_status').on(table.status),
    index('idx_purchases_date').on(table.purchaseDate),
    uniqueIndex('idx_purchases_receive_idem')
      .on(table.receiveIdempotencyKey)
      .where(sql`${table.receiveIdempotencyKey} IS NOT NULL`),
    check('chk_purchases_installments_pos', sql`${table.installmentsCount} >= 1`),
    check('chk_purchases_subtotal_nonneg', sql`${table.subtotalCents} >= 0`),
    check('chk_purchases_discount_nonneg', sql`${table.discountCents} >= 0`),
    check('chk_purchases_freight_nonneg', sql`${table.freightCents} >= 0`),
    check('chk_purchases_other_nonneg', sql`${table.otherExpensesCents} >= 0`),
    check('chk_purchases_total_nonneg', sql`${table.totalCents} >= 0`),
  ]
);

export const purchaseItems = pgTable(
  'purchase_items',
  {
    id: text('id').primaryKey(),
    purchaseId: text('purchase_id')
      .notNull()
      .references(() => purchases.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    productName: text('product_name').notNull(),
    unit: text('unit').notNull().default('un'),
    qty: integer('qty').notNull(),
    unitCostCents: integer('unit_cost_cents').notNull(),
    discountCents: integer('discount_cents').notNull().default(0),
    lineTotalCents: integer('line_total_cents').notNull(),
    returnedQty: integer('returned_qty').notNull().default(0),
  },
  (table) => [
    index('idx_purchase_items_purchase_id').on(table.purchaseId),
    index('idx_purchase_items_product_id').on(table.productId),
    check('chk_purchase_items_qty_pos', sql`${table.qty} > 0`),
    check('chk_purchase_items_unit_cost_nonneg', sql`${table.unitCostCents} >= 0`),
    check('chk_purchase_items_discount_nonneg', sql`${table.discountCents} >= 0`),
    check('chk_purchase_items_line_total_nonneg', sql`${table.lineTotalCents} >= 0`),
    check(
      'chk_purchase_items_returned_bounds',
      sql`${table.returnedQty} >= 0 AND ${table.returnedQty} <= ${table.qty}`
    ),
  ]
);

export const accountsPayable = pgTable(
  'accounts_payable',
  {
    id: text('id').primaryKey(),
    purchaseId: text('purchase_id').references(() => purchases.id, {
      onDelete: 'restrict',
      onUpdate: 'cascade',
    }),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    installmentNumber: integer('installment_number').notNull().default(1),
    totalInstallments: integer('total_installments').notNull().default(1),
    description: text('description').notNull(),
    documentNumber: text('document_number'),
    dueDate: text('due_date').notNull(),
    originalAmountCents: integer('original_amount_cents').notNull(),
    creditedAmountCents: integer('credited_amount_cents').notNull().default(0),
    paidAmountCents: integer('paid_amount_cents').notNull().default(0),
    status: text('status').notNull().default('pending'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_accounts_payable_purchase_id').on(table.purchaseId),
    index('idx_accounts_payable_supplier_id').on(table.supplierId),
    index('idx_accounts_payable_due_date').on(table.dueDate),
    index('idx_accounts_payable_status').on(table.status),
    check('chk_payable_inst_num_pos', sql`${table.installmentNumber} >= 1`),
    check('chk_payable_total_inst_pos', sql`${table.totalInstallments} >= 1`),
    check('chk_payable_orig_nonneg', sql`${table.originalAmountCents} >= 0`),
    check('chk_payable_credited_nonneg', sql`${table.creditedAmountCents} >= 0`),
    check('chk_payable_paid_nonneg', sql`${table.paidAmountCents} >= 0`),
    check(
      'chk_payable_settled_lte_orig',
      sql`${table.paidAmountCents} + ${table.creditedAmountCents} <= ${table.originalAmountCents}`
    ),
  ]
);

export const payablePayments = pgTable(
  'payable_payments',
  {
    id: text('id').primaryKey(),
    payableId: text('payable_id')
      .notNull()
      .references(() => accountsPayable.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    paymentDate: timestamp('payment_date', { withTimezone: true }).notNull().defaultNow(),
    method: text('method').notNull(),
    amountCents: integer('amount_cents').notNull(),
    entryType: text('entry_type').notNull().default('payment'),
    referenceType: text('reference_type'),
    referenceId: text('reference_id'),
    note: text('note'),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_payable_payments_payable_id').on(table.payableId),
    index('idx_payable_payments_date').on(table.paymentDate),
    uniqueIndex('idx_payable_payments_idem')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('chk_payable_payments_amount_pos', sql`${table.amountCents} > 0`),
  ]
);

export const purchaseReturns = pgTable(
  'purchase_returns',
  {
    id: text('id').primaryKey(),
    purchaseId: text('purchase_id')
      .notNull()
      .references(() => purchases.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    returnDate: timestamp('return_date', { withTimezone: true }).notNull().defaultNow(),
    reason: text('reason').notNull(),
    returnType: text('return_type').notNull(),
    totalCents: integer('total_cents').notNull(),
    financialSettlement: text('financial_settlement').notNull().default('payable_deduction'),
    financialAppliedCents: integer('financial_applied_cents').notNull().default(0),
    supplierCreditCents: integer('supplier_credit_cents').notNull().default(0),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_purchase_returns_purchase_id').on(table.purchaseId),
    index('idx_purchase_returns_supplier_id').on(table.supplierId),
    index('idx_purchase_returns_date').on(table.returnDate),
    uniqueIndex('idx_purchase_returns_idem')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('chk_purchase_returns_total_nonneg', sql`${table.totalCents} >= 0`),
    check('chk_purchase_returns_applied_nonneg', sql`${table.financialAppliedCents} >= 0`),
    check('chk_purchase_returns_credit_nonneg', sql`${table.supplierCreditCents} >= 0`),
  ]
);

export const purchaseReturnItems = pgTable(
  'purchase_return_items',
  {
    id: text('id').primaryKey(),
    returnId: text('return_id')
      .notNull()
      .references(() => purchaseReturns.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    purchaseItemId: text('purchase_item_id')
      .notNull()
      .references(() => purchaseItems.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    productName: text('product_name').notNull(),
    qty: integer('qty').notNull(),
    unitCostCents: integer('unit_cost_cents').notNull(),
    lineTotalCents: integer('line_total_cents').notNull(),
  },
  (table) => [
    index('idx_purchase_return_items_return_id').on(table.returnId),
    index('idx_purchase_return_items_purchase_item_id').on(table.purchaseItemId),
    index('idx_purchase_return_items_product_id').on(table.productId),
    check('chk_purchase_return_items_qty_pos', sql`${table.qty} > 0`),
    check('chk_purchase_return_items_unit_cost_nonneg', sql`${table.unitCostCents} >= 0`),
    check('chk_purchase_return_items_line_total_nonneg', sql`${table.lineTotalCents} >= 0`),
  ]
);

export const cashSessions = pgTable(
  'cash_sessions',
  {
    id: text('id').primaryKey(),
    status: text('status').notNull().default('open'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    openedBy: text('opened_by').notNull(),
    closedBy: text('closed_by'),
    openingBalanceCents: integer('opening_balance_cents').notNull(),
    expectedCashCents: integer('expected_cash_cents'),
    countedCashCents: integer('counted_cash_cents'),
    differenceCents: integer('difference_cents'),
    cashSalesCents: integer('cash_sales_cents'),
    pixSalesCents: integer('pix_sales_cents'),
    debitSalesCents: integer('debit_sales_cents'),
    creditSalesCents: integer('credit_sales_cents'),
    suppliesCents: integer('supplies_cents'),
    bleedsCents: integer('bleeds_cents'),
    cashExpensesCents: integer('cash_expenses_cents'),
    withdrawalsCents: integer('withdrawals_cents'),
    adjustmentsCents: integer('adjustments_cents'),
    openingNotes: text('opening_notes'),
    closingNotes: text('closing_notes'),
    openIdempotencyKey: text('open_idempotency_key'),
    closeIdempotencyKey: text('close_idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_cash_sessions_status').on(table.status),
    index('idx_cash_sessions_opened_at').on(table.openedAt),
    uniqueIndex('idx_cash_sessions_single_open')
      .on(sql`(1)`)
      .where(sql`${table.status} = 'open'`),
    uniqueIndex('idx_cash_sessions_open_idem')
      .on(table.openIdempotencyKey)
      .where(sql`${table.openIdempotencyKey} IS NOT NULL`),
    uniqueIndex('idx_cash_sessions_close_idem')
      .on(table.closeIdempotencyKey)
      .where(sql`${table.closeIdempotencyKey} IS NOT NULL`),
    check('chk_cash_sessions_opening_nonneg', sql`${table.openingBalanceCents} >= 0`),
    check(
      'chk_cash_sessions_counted_nonneg',
      sql`${table.countedCashCents} IS NULL OR ${table.countedCashCents} >= 0`
    ),
  ]
);

export const cashMovements = pgTable(
  'cash_movements',
  {
    id: text('id').primaryKey(),
    cashSessionId: text('cash_session_id')
      .notNull()
      .references(() => cashSessions.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    movementType: text('movement_type').notNull(),
    direction: text('direction').notNull(),
    amountCents: integer('amount_cents').notNull(),
    description: text('description').notNull(),
    responsible: text('responsible').notNull(),
    notes: text('notes'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_cash_movements_session_id').on(table.cashSessionId),
    index('idx_cash_movements_type').on(table.movementType),
    index('idx_cash_movements_occurred_at').on(table.occurredAt),
    uniqueIndex('idx_cash_movements_idem')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('chk_cash_movements_amount_pos', sql`${table.amountCents} > 0`),
    check('chk_cash_movements_direction', sql`${table.direction} IN ('in', 'out')`),
  ]
);

export const financialEntries = pgTable(
  'financial_entries',
  {
    id: text('id').primaryKey(),
    entryType: text('entry_type').notNull(),
    originType: text('origin_type').notNull().default('manual'),
    originId: text('origin_id'),
    category: text('category').notNull(),
    description: text('description').notNull(),
    amountCents: integer('amount_cents').notNull(),
    competenceDate: text('competence_date').notNull(),
    settlementDate: text('settlement_date'),
    paymentMethod: text('payment_method'),
    status: text('status').notNull().default('pending'),
    notes: text('notes'),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_financial_entries_type').on(table.entryType),
    index('idx_financial_entries_status').on(table.status),
    index('idx_financial_entries_competence').on(table.competenceDate),
    index('idx_financial_entries_settlement').on(table.settlementDate),
    uniqueIndex('idx_financial_entries_origin_unique')
      .on(table.originType, table.originId)
      .where(sql`${table.originId} IS NOT NULL`),
    uniqueIndex('idx_financial_entries_idem')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('chk_financial_entries_type', sql`${table.entryType} IN ('revenue', 'expense')`),
    check('chk_financial_entries_amount_pos', sql`${table.amountCents} > 0`),
    check(
      'chk_financial_entries_status',
      sql`${table.status} IN ('pending', 'paid', 'cancelled')`
    ),
  ]
);

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const schemaMigrations = pgTable('schema_migrations', {
  version: text('version').primaryKey(),
  name: text('name').notNull(),
  appliedAt: timestamp('applied_at', { withTimezone: true }).notNull().defaultNow(),
});

export const schema = {
  categories,
  products,
  sales,
  saleItems,
  payments,
  stockMovements,
  productPriceHistory,
  suppliers,
  purchases,
  purchaseItems,
  accountsPayable,
  payablePayments,
  purchaseReturns,
  purchaseReturnItems,
  cashSessions,
  cashMovements,
  financialEntries,
  appSettings,
  schemaMigrations,
};

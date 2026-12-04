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
    isKit: boolean('is_kit').notNull().default(false),
    trackBatches: boolean('track_batches').notNull().default(false),
    imageDataUrl: text('image_data_url'),
    comboValidFrom: text('combo_valid_from'),
    comboValidTo: text('combo_valid_to'),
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
    saleNumber: integer('sale_number'),
    customerId: text('customer_id').references(() => customers.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    customerName: text('customer_name'),
    operatorId: text('operator_id'),
    operatorName: text('operator_name'),
    promotionDiscountCents: integer('promotion_discount_cents').notNull().default(0),
    manualDiscountCents: integer('manual_discount_cents').notNull().default(0),
    appliedPromotionsJson: jsonb('applied_promotions_json').notNull().default([]),
    returnedCents: integer('returned_cents').notNull().default(0),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    cancelledBy: text('cancelled_by'),
    downPaymentCents: integer('down_payment_cents').notNull().default(0),
    downPaymentMethod: text('down_payment_method'),
    financedCents: integer('financed_cents').notNull().default(0),
    creditIntervalDays: integer('credit_interval_days').notNull().default(30),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_sales_sold_at').on(table.soldAt),
    index('idx_sales_payment_method').on(table.paymentMethod),
    index('idx_sales_status').on(table.status),
    index('idx_sales_cash_session_id').on(table.cashSessionId),
    index('idx_sales_customer_id').on(table.customerId),
    index('idx_sales_sale_number').on(table.saleNumber),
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
    returnedQty: integer('returned_qty').notNull().default(0),
    promotionDiscountCents: integer('promotion_discount_cents').notNull().default(0),
    isKit: boolean('is_kit').notNull().default(false),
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
    check(
      'chk_sale_items_returned_bounds',
      sql`${table.returnedQty} >= 0 AND ${table.returnedQty} <= ${table.qty}`
    ),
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

// --- Stage 05 Tables: Operação Avançada, Pós-Venda, Promoções, Kits, Inventário, Lotes e Automação ---

export const operators = pgTable(
  'operators',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    role: text('role').notNull().default('cashier'),
    pinCode: text('pin_code'),
    login: text('login'),
    passwordHash: text('password_hash'),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    defaultCommissionPercent: numeric('default_commission_percent', { precision: 5, scale: 2 })
      .notNull()
      .default('0.00'),
    canCancelSale: boolean('can_cancel_sale').notNull().default(false),
    canRefundSale: boolean('can_refund_sale').notNull().default(false),
    canOverrideDiscount: boolean('can_override_discount').notNull().default(false),
    maxDiscountPercent: numeric('max_discount_percent', { precision: 5, scale: 2 })
      .notNull()
      .default('10.00'),
    canApproveInventory: boolean('can_approve_inventory').notNull().default(false),
    canManagePromotions: boolean('can_manage_promotions').notNull().default(false),
    canManageSettings: boolean('can_manage_settings').notNull().default(false),
    canOpenCloseCash: boolean('can_open_close_cash').notNull().default(false),
    canSell: boolean('can_sell').notNull().default(true),
    canChangePrices: boolean('can_change_prices').notNull().default(false),
    canViewCostsMargins: boolean('can_view_costs_margins').notNull().default(false),
    canManageProducts: boolean('can_manage_products').notNull().default(false),
    canAdjustStock: boolean('can_adjust_stock').notNull().default(false),
    canManageCustomers: boolean('can_manage_customers').notNull().default(true),
    canAuthorizeCredit: boolean('can_authorize_credit').notNull().default(false),
    canReceivePayments: boolean('can_receive_payments').notNull().default(true),
    canReversePayments: boolean('can_reverse_payments').notNull().default(false),
    canViewFinancialReports: boolean('can_view_financial_reports').notNull().default(false),
    canManageUsers: boolean('can_manage_users').notNull().default(false),
    canViewAuditLogs: boolean('can_view_audit_logs').notNull().default(false),
    canSellExpiredBatch: boolean('can_sell_expired_batch').notNull().default(false),
    canManageGoals: boolean('can_manage_goals').notNull().default(false),
    canApproveCommissions: boolean('can_approve_commissions').notNull().default(false),
    canSendAnnouncements: boolean('can_send_announcements').notNull().default(false),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_operators_active').on(table.active),
    uniqueIndex('idx_operators_login_unique')
      .on(table.login)
      .where(sql`${table.login} IS NOT NULL AND ${table.login} <> ''`),
  ]
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(),
    operatorId: text('operator_id')
      .notNull()
      .references(() => operators.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_auth_sessions_token_hash').on(table.tokenHash),
    index('idx_auth_sessions_operator_id').on(table.operatorId),
  ]
);

export const customers = pgTable(
  'customers',
  {
    id: text('id').primaryKey(),
    personType: text('person_type').notNull().default('pf'),
    name: text('name').notNull(),
    tradeName: text('trade_name'),
    document: text('document'),
    birthDate: text('birth_date'),
    phone: text('phone'),
    whatsapp: text('whatsapp'),
    email: text('email'),
    address: text('address'),
    addressZip: text('address_zip'),
    addressStreet: text('address_street'),
    addressNumber: text('address_number'),
    addressComplement: text('address_complement'),
    addressNeighborhood: text('address_neighborhood'),
    addressCity: text('address_city'),
    addressState: text('address_state'),
    notes: text('notes'),
    creditLimitCents: integer('credit_limit_cents').notNull().default(0),
    storeCreditCents: integer('store_credit_cents').notNull().default(0),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_customers_name').on(table.name),
    index('idx_customers_active').on(table.active),
    uniqueIndex('idx_customers_document_unique')
      .on(table.document)
      .where(sql`${table.document} IS NOT NULL AND ${table.document} <> ''`),
    check('chk_customers_credit_limit_nonneg', sql`${table.creditLimitCents} >= 0`),
    check('chk_customers_store_credit_nonneg', sql`${table.storeCreditCents} >= 0`),
    check('chk_customers_person_type', sql`${table.personType} IN ('pf', 'pj')`),
  ]
);

export const customerInteractions = pgTable(
  'customer_interactions',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    interactionType: text('interaction_type').notNull().default('note'),
    summary: text('summary').notNull(),
    details: text('details'),
    operatorId: text('operator_id'),
    operatorName: text('operator_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_customer_interactions_cust').on(table.customerId, table.createdAt)]
);

export const customerCreditLimitLogs = pgTable(
  'customer_credit_limit_logs',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    previousLimitCents: integer('previous_limit_cents').notNull(),
    newLimitCents: integer('new_limit_cents').notNull(),
    reason: text('reason').notNull(),
    operatorId: text('operator_id'),
    operatorName: text('operator_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_cust_credit_limit_logs_cust').on(table.customerId, table.createdAt),
    check('chk_cust_credit_log_prev', sql`${table.previousLimitCents} >= 0`),
    check('chk_cust_credit_log_new', sql`${table.newLimitCents} >= 0`),
  ]
);

export const customerCreditLedger = pgTable(
  'customer_credit_ledger',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    entryType: text('entry_type').notNull(),
    amountCents: integer('amount_cents').notNull(),
    balanceAfterCents: integer('balance_after_cents').notNull(),
    referenceType: text('reference_type'),
    referenceId: text('reference_id'),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_customer_credit_ledger_cust').on(table.customerId),
    check('chk_customer_credit_amount_pos', sql`${table.amountCents} > 0`),
    check('chk_customer_credit_bal_nonneg', sql`${table.balanceAfterCents} >= 0`),
  ]
);

export const customerReceivables = pgTable(
  'customer_receivables',
  {
    id: text('id').primaryKey(),
    saleId: text('sale_id').references(() => sales.id, {
      onDelete: 'restrict',
      onUpdate: 'cascade',
    }),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    installmentNumber: integer('installment_number').notNull().default(1),
    totalInstallments: integer('total_installments').notNull().default(1),
    description: text('description').notNull(),
    dueDate: text('due_date').notNull(),
    originalAmountCents: integer('original_amount_cents').notNull(),
    paidAmountCents: integer('paid_amount_cents').notNull().default(0),
    status: text('status').notNull().default('pending'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    notes: text('notes'),
    renegotiatedFromId: text('renegotiated_from_id'),
    renegotiatedIntoId: text('renegotiated_into_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_cust_receivables_customer_id').on(table.customerId),
    index('idx_cust_receivables_sale_id').on(table.saleId),
    index('idx_cust_receivables_due_date').on(table.dueDate),
    index('idx_cust_receivables_status').on(table.status),
    check('chk_cust_rec_orig_nonneg', sql`${table.originalAmountCents} >= 0`),
    check('chk_cust_rec_paid_nonneg', sql`${table.paidAmountCents} >= 0`),
    check(
      'chk_cust_rec_paid_lte_orig',
      sql`${table.paidAmountCents} <= ${table.originalAmountCents}`
    ),
  ]
);

export const customerReceivablePayments = pgTable(
  'customer_receivable_payments',
  {
    id: text('id').primaryKey(),
    receivableId: text('receivable_id')
      .notNull()
      .references(() => customerReceivables.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    paymentDate: timestamp('payment_date', { withTimezone: true }).notNull().defaultNow(),
    method: text('method').notNull(),
    amountCents: integer('amount_cents').notNull(),
    principalCents: integer('principal_cents').notNull().default(0),
    interestCents: integer('interest_cents').notNull().default(0),
    fineCents: integer('fine_cents').notNull().default(0),
    discountCents: integer('discount_cents').notNull().default(0),
    operatorId: text('operator_id'),
    operatorName: text('operator_name'),
    note: text('note'),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_cust_rec_payments_rec_id').on(table.receivableId),
    uniqueIndex('idx_cust_rec_payments_idem')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('chk_cust_rec_payments_amount_pos', sql`${table.amountCents} > 0`),
  ]
);

export const receivableRenegotiations = pgTable(
  'receivable_renegotiations',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    originalReceivableIdsJson: jsonb('original_receivable_ids_json').notNull(),
    originalRemainingCents: integer('original_remaining_cents').notNull(),
    discountCents: integer('discount_cents').notNull().default(0),
    interestCents: integer('interest_cents').notNull().default(0),
    newTotalCents: integer('new_total_cents').notNull(),
    installmentsCount: integer('installments_count').notNull(),
    firstDueDate: text('first_due_date').notNull(),
    intervalDays: integer('interval_days').notNull().default(30),
    reason: text('reason').notNull(),
    operatorId: text('operator_id'),
    operatorName: text('operator_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_rec_renegotiations_cust').on(table.customerId, table.createdAt),
    check('chk_rec_reneg_orig_pos', sql`${table.originalRemainingCents} > 0`),
    check('chk_rec_reneg_new_pos', sql`${table.newTotalCents} > 0`),
    check('chk_rec_reneg_inst_pos', sql`${table.installmentsCount} >= 1`),
  ]
);

export const customerReceivableReversals = pgTable(
  'customer_receivable_reversals',
  {
    id: text('id').primaryKey(),
    paymentId: text('payment_id')
      .notNull()
      .references(() => customerReceivablePayments.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    receivableId: text('receivable_id')
      .notNull()
      .references(() => customerReceivables.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    reversedAmountCents: integer('reversed_amount_cents').notNull(),
    reversedPrincipalCents: integer('reversed_principal_cents').notNull(),
    reason: text('reason').notNull(),
    operatorId: text('operator_id'),
    operatorName: text('operator_name').notNull(),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_cust_rec_reversals_payment_unique').on(table.paymentId),
    uniqueIndex('idx_cust_rec_reversals_idem')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('chk_cust_rec_rev_amt_pos', sql`${table.reversedAmountCents} > 0`),
    check('chk_cust_rec_rev_prin_pos', sql`${table.reversedPrincipalCents} > 0`),
  ]
);

export const promotions = pgTable(
  'promotions',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    promoType: text('promo_type').notNull(),
    scope: text('scope').notNull().default('product'),
    productId: text('product_id').references(() => products.id, {
      onDelete: 'cascade',
      onUpdate: 'cascade',
    }),
    categoryName: text('category_name'),
    discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }),
    discountCents: integer('discount_cents'),
    promotionalPriceCents: integer('promotional_price_cents'),
    buyQty: integer('buy_qty'),
    getQty: integer('get_qty'),
    progressiveTiersJson: jsonb('progressive_tiers_json'),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    usageLimit: integer('usage_limit'),
    usageCount: integer('usage_count').notNull().default(0),
    priority: integer('priority').notNull().default(10),
    combinable: boolean('combinable').notNull().default(false),
    incompatibleGroup: text('incompatible_group'),
    validDaysJson: jsonb('valid_days_json'),
    validStartTime: text('valid_start_time'),
    validEndTime: text('valid_end_time'),
    minQty: integer('min_qty'),
    minOrderCents: integer('min_order_cents'),
    limitPerCustomer: integer('limit_per_customer'),
    allowManualCombine: boolean('allow_manual_combine').notNull().default(true),
    status: text('status').notNull().default('active'),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_promotions_active').on(table.active),
    index('idx_promotions_product_id').on(table.productId),
    index('idx_promotions_priority').on(table.priority),
  ]
);

export const saleAppliedDiscounts = pgTable(
  'sale_applied_discounts',
  {
    id: text('id').primaryKey(),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    promotionId: text('promotion_id').references(() => promotions.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    discountSource: text('discount_source').notNull(),
    description: text('description').notNull(),
    discountCents: integer('discount_cents').notNull(),
    operatorId: text('operator_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_sale_applied_discounts_sale_id').on(table.saleId),
    check('chk_sale_applied_discounts_nonneg', sql`${table.discountCents} >= 0`),
  ]
);

export const productKitItems = pgTable(
  'product_kit_items',
  {
    id: text('id').primaryKey(),
    kitProductId: text('kit_product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    componentProductId: text('component_product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    qty: integer('qty').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_kit_items_kit_id').on(table.kitProductId),
    index('idx_kit_items_component_id').on(table.componentProductId),
    uniqueIndex('idx_kit_items_unique_pair').on(table.kitProductId, table.componentProductId),
    check('chk_kit_items_qty_pos', sql`${table.qty} > 0`),
    check('chk_kit_items_no_self', sql`${table.kitProductId} <> ${table.componentProductId}`),
  ]
);

export const saleItemKitComponents = pgTable(
  'sale_item_kit_components',
  {
    id: text('id').primaryKey(),
    saleItemId: text('sale_item_id')
      .notNull()
      .references(() => saleItems.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    kitProductId: text('kit_product_id'),
    componentProductId: text('component_product_id').references(() => products.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    componentName: text('component_name').notNull(),
    qtyPerKit: integer('qty_per_kit').notNull(),
    totalQty: integer('total_qty').notNull(),
    unitCostCents: integer('unit_cost_cents'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_sale_kit_comp_sale_item_id').on(table.saleItemId),
    index('idx_sale_kit_comp_component_id').on(table.componentProductId),
  ]
);

export const saleReturns = pgTable(
  'sale_returns',
  {
    id: text('id').primaryKey(),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    customerId: text('customer_id').references(() => customers.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    returnType: text('return_type').notNull(),
    reason: text('reason').notNull(),
    responsible: text('responsible').notNull(),
    operatorId: text('operator_id'),
    refundMethod: text('refund_method').notNull(),
    totalReturnedCents: integer('total_returned_cents').notNull(),
    refundAmountCents: integer('refund_amount_cents').notNull().default(0),
    storeCreditCents: integer('store_credit_cents').notNull().default(0),
    exchangeSaleId: text('exchange_sale_id').references(() => sales.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    exchangeDifferenceCents: integer('exchange_difference_cents').notNull().default(0),
    cashSessionId: text('cash_session_id').references(() => cashSessions.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_sale_returns_sale_id').on(table.saleId),
    index('idx_sale_returns_created_at').on(table.createdAt),
    uniqueIndex('idx_sale_returns_idem')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('chk_sale_returns_total_nonneg', sql`${table.totalReturnedCents} >= 0`),
    check('chk_sale_returns_refund_nonneg', sql`${table.refundAmountCents} >= 0`),
    check('chk_sale_returns_credit_nonneg', sql`${table.storeCreditCents} >= 0`),
  ]
);

export const saleReturnItems = pgTable(
  'sale_return_items',
  {
    id: text('id').primaryKey(),
    returnId: text('return_id')
      .notNull()
      .references(() => saleReturns.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    saleItemId: text('sale_item_id')
      .notNull()
      .references(() => saleItems.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    productId: text('product_id').references(() => products.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    productName: text('product_name').notNull(),
    qty: integer('qty').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    lineTotalCents: integer('line_total_cents').notNull(),
    restock: boolean('restock').notNull().default(true),
    destination: text('destination').notNull().default('restock'),
  },
  (table) => [
    index('idx_sale_return_items_return_id').on(table.returnId),
    index('idx_sale_return_items_sale_item_id').on(table.saleItemId),
    check('chk_sale_return_items_qty_pos', sql`${table.qty} > 0`),
  ]
);

export const saleCancellations = pgTable(
  'sale_cancellations',
  {
    id: text('id').primaryKey(),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    reason: text('reason').notNull(),
    operatorId: text('operator_id'),
    operatorName: text('operator_name').notNull(),
    refundMethod: text('refund_method').notNull(),
    refundAmountCents: integer('refund_amount_cents').notNull().default(0),
    restocked: boolean('restocked').notNull().default(true),
    cashSessionId: text('cash_session_id').references(() => cashSessions.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_sale_cancellations_sale_unique').on(table.saleId),
    uniqueIndex('idx_sale_cancellations_idem')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check('chk_sale_cancellations_refund_nonneg', sql`${table.refundAmountCents} >= 0`),
  ]
);

export const inventoryCounts = pgTable(
  'inventory_counts',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    scope: text('scope').notNull().default('all'),
    categoryFilter: text('category_filter'),
    status: text('status').notNull().default('open'),
    openedBy: text('opened_by').notNull(),
    approvedBy: text('approved_by'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    notes: text('notes'),
    approveIdempotencyKey: text('approve_idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_inventory_counts_status').on(table.status),
    uniqueIndex('idx_inventory_counts_approve_idem')
      .on(table.approveIdempotencyKey)
      .where(sql`${table.approveIdempotencyKey} IS NOT NULL`),
  ]
);

export const inventoryCountItems = pgTable(
  'inventory_count_items',
  {
    id: text('id').primaryKey(),
    inventoryCountId: text('inventory_count_id')
      .notNull()
      .references(() => inventoryCounts.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    productName: text('product_name').notNull(),
    productSku: text('product_sku'),
    snapshotStock: integer('snapshot_stock').notNull(),
    countedStock: integer('counted_stock'),
    concurrentDeltaAtApproval: integer('concurrent_delta_at_approval').notNull().default(0),
    systemStockAtApproval: integer('system_stock_at_approval'),
    difference: integer('difference'),
    reason: text('reason'),
    adjusted: boolean('adjusted').notNull().default(false),
    recountsJson: jsonb('recounts_json').notNull().default([]),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_inv_count_items_count_id').on(table.inventoryCountId),
    uniqueIndex('idx_inv_count_items_unique').on(table.inventoryCountId, table.productId),
    check('chk_inv_count_snapshot_nonneg', sql`${table.snapshotStock} >= 0`),
    check(
      'chk_inv_count_counted_nonneg',
      sql`${table.countedStock} IS NULL OR ${table.countedStock} >= 0`
    ),
  ]
);

export const productBatches = pgTable(
  'product_batches',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    batchNumber: text('batch_number').notNull(),
    qty: integer('qty').notNull().default(0),
    initialQty: integer('initial_qty').notNull(),
    unitCostCents: integer('unit_cost_cents'),
    manufactureDate: text('manufacture_date'),
    expiryDate: text('expiry_date').notNull(),
    supplierId: text('supplier_id').references(() => suppliers.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    purchaseId: text('purchase_id').references(() => purchases.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    notes: text('notes'),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_product_batches_product_id').on(table.productId),
    index('idx_product_batches_expiry_date').on(table.expiryDate),
    uniqueIndex('idx_product_batches_unique_prod_lot').on(table.productId, table.batchNumber),
    check('chk_product_batches_qty_nonneg', sql`${table.qty} >= 0`),
    check('chk_product_batches_init_pos', sql`${table.initialQty} > 0`),
  ]
);

export const batchMovements = pgTable(
  'batch_movements',
  {
    id: text('id').primaryKey(),
    batchId: text('batch_id')
      .notNull()
      .references(() => productBatches.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    movementType: text('movement_type').notNull(),
    qtyDelta: integer('qty_delta').notNull(),
    previousQty: integer('previous_qty').notNull(),
    newQty: integer('new_qty').notNull(),
    referenceType: text('reference_type'),
    referenceId: text('reference_id'),
    operatorId: text('operator_id'),
    operatorName: text('operator_name'),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_batch_movements_batch_id').on(table.batchId, table.createdAt),
    index('idx_batch_movements_product_id').on(table.productId, table.createdAt),
    check('chk_batch_movements_prev', sql`${table.previousQty} >= 0`),
    check('chk_batch_movements_new', sql`${table.newQty} >= 0`),
  ]
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    eventKey: text('event_key').notNull(),
    category: text('category').notNull(),
    severity: text('severity').notNull().default('warning'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    referenceType: text('reference_type'),
    referenceId: text('reference_id'),
    targetOperatorId: text('target_operator_id'),
    targetRole: text('target_role'),
    isManual: boolean('is_manual').notNull().default(false),
    createdBy: text('created_by'),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at', { withTimezone: true }),
    dismissed: boolean('dismissed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_notifications_event_key').on(table.eventKey),
    index('idx_notifications_is_read').on(table.isRead),
    index('idx_notifications_category').on(table.category),
    index('idx_notifications_target_op').on(table.targetOperatorId),
    index('idx_notifications_target_role').on(table.targetRole),
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    module: text('module').notNull().default('general'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    operatorId: text('operator_id'),
    operatorName: text('operator_name').notNull(),
    summary: text('summary').notNull(),
    detailsJson: jsonb('details_json').notNull().default({}),
    previousValuesJson: jsonb('previous_values_json'),
    newValuesJson: jsonb('new_values_json'),
    reason: text('reason'),
    outcome: text('outcome').notNull().default('success'),
    technicalContext: jsonb('technical_context'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_audit_logs_entity').on(table.entityType, table.entityId),
    index('idx_audit_logs_created_at').on(table.createdAt),
    index('idx_audit_logs_module_action').on(table.module, table.action, table.createdAt),
    index('idx_audit_logs_operator').on(table.operatorId, table.createdAt),
  ]
);

export const salesGoals = pgTable(
  'sales_goals',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    goalType: text('goal_type').notNull().default('store'),
    operatorId: text('operator_id').references(() => operators.id, {
      onDelete: 'cascade',
      onUpdate: 'cascade',
    }),
    categoryName: text('category_name'),
    periodType: text('period_type').notNull().default('monthly'),
    startsAt: text('starts_at').notNull(),
    endsAt: text('ends_at').notNull(),
    targetCents: integer('target_cents').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_sales_goals_active_dates').on(table.active, table.startsAt, table.endsAt),
    check('chk_sales_goals_target_pos', sql`${table.targetCents} > 0`),
    check('chk_sales_goals_type', sql`${table.goalType} IN ('store', 'operator', 'category')`),
  ]
);

export const commissionRules = pgTable(
  'commission_rules',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    scope: text('scope').notNull().default('global'),
    operatorId: text('operator_id').references(() => operators.id, {
      onDelete: 'cascade',
      onUpdate: 'cascade',
    }),
    categoryName: text('category_name'),
    productId: text('product_id').references(() => products.id, {
      onDelete: 'cascade',
      onUpdate: 'cascade',
    }),
    ratePercent: numeric('rate_percent', { precision: 5, scale: 2 }).notNull(),
    priority: integer('priority').notNull().default(10),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_commission_rules_active').on(table.active, table.priority),
    check(
      'chk_commission_rules_scope',
      sql`${table.scope} IN ('global', 'operator', 'category', 'product')`
    ),
    check(
      'chk_commission_rules_rate',
      sql`${table.ratePercent} >= 0 AND ${table.ratePercent} <= 100`
    ),
  ]
);

export const salesCommissions = pgTable(
  'sales_commissions',
  {
    id: text('id').primaryKey(),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    operatorId: text('operator_id')
      .notNull()
      .references(() => operators.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    operatorName: text('operator_name').notNull(),
    ruleId: text('rule_id').references(() => commissionRules.id, {
      onDelete: 'set null',
      onUpdate: 'cascade',
    }),
    ratePercent: numeric('rate_percent', { precision: 5, scale: 2 }).notNull(),
    saleNetCents: integer('sale_net_cents').notNull(),
    commissionCents: integer('commission_cents').notNull(),
    reversedCents: integer('reversed_cents').notNull().default(0),
    status: text('status').notNull().default('pending'),
    approvedBy: text('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    financialEntryId: text('financial_entry_id'),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_sales_commissions_sale_op_unique').on(table.saleId, table.operatorId),
    index('idx_sales_commissions_operator').on(table.operatorId, table.status),
    check('chk_sales_commissions_net_nonneg', sql`${table.saleNetCents} >= 0`),
    check('chk_sales_commissions_amt_nonneg', sql`${table.commissionCents} >= 0`),
    check('chk_sales_commissions_rev_nonneg', sql`${table.reversedCents} >= 0`),
    check(
      'chk_sales_commissions_status',
      sql`${table.status} IN ('pending', 'approved', 'paid', 'cancelled')`
    ),
  ]
);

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
  operators,
  authSessions,
  customers,
  customerInteractions,
  customerCreditLimitLogs,
  customerCreditLedger,
  customerReceivables,
  customerReceivablePayments,
  receivableRenegotiations,
  customerReceivableReversals,
  promotions,
  saleAppliedDiscounts,
  productKitItems,
  saleItemKitComponents,
  saleReturns,
  saleReturnItems,
  saleCancellations,
  inventoryCounts,
  inventoryCountItems,
  productBatches,
  batchMovements,
  notifications,
  auditLogs,
  salesGoals,
  commissionRules,
  salesCommissions,
};

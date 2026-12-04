import type { PGlite } from '@electric-sql/pglite';

interface MigrationDefinition {
  version: string;
  name: string;
  upSql: string;
}

export const MIGRATIONS: MigrationDefinition[] = [
  {
    version: '0001',
    name: 'initial_schema',
    upSql: `
      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name_unique ON categories (name);

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        barcode TEXT,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL ON UPDATE CASCADE,
        sale_price_cents INTEGER NOT NULL,
        cost_price_cents INTEGER,
        stock INTEGER NOT NULL DEFAULT 0,
        min_stock INTEGER NOT NULL DEFAULT 0,
        unit TEXT NOT NULL DEFAULT 'un',
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_products_sale_price_nonneg CHECK (sale_price_cents >= 0),
        CONSTRAINT chk_products_cost_price_nonneg CHECK (cost_price_cents IS NULL OR cost_price_cents >= 0),
        CONSTRAINT chk_products_stock_nonneg CHECK (stock >= 0),
        CONSTRAINT chk_products_min_stock_nonneg CHECK (min_stock >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_products_name ON products (name);
      CREATE INDEX IF NOT EXISTS idx_products_category_id ON products (category_id);
      CREATE INDEX IF NOT EXISTS idx_products_active ON products (active);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode_unique
        ON products (barcode)
        WHERE barcode IS NOT NULL AND barcode <> '';

      CREATE TABLE IF NOT EXISTS sales (
        id TEXT PRIMARY KEY,
        sold_at TIMESTAMPTZ NOT NULL,
        subtotal_cents INTEGER NOT NULL,
        discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
        discount_cents INTEGER NOT NULL DEFAULT 0,
        total_cents INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        amount_received_cents INTEGER,
        change_cents INTEGER,
        status TEXT NOT NULL DEFAULT 'completed',
        idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_sales_subtotal_nonneg CHECK (subtotal_cents >= 0),
        CONSTRAINT chk_sales_discount_nonneg CHECK (discount_cents >= 0),
        CONSTRAINT chk_sales_total_nonneg CHECK (total_cents >= 0),
        CONSTRAINT chk_sales_received_nonneg CHECK (amount_received_cents IS NULL OR amount_received_cents >= 0),
        CONSTRAINT chk_sales_change_nonneg CHECK (change_cents IS NULL OR change_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_sales_sold_at ON sales (sold_at);
      CREATE INDEX IF NOT EXISTS idx_sales_payment_method ON sales (payment_method);
      CREATE INDEX IF NOT EXISTS idx_sales_status ON sales (status);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_idempotency_key
        ON sales (idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS sale_items (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        product_id TEXT REFERENCES products(id) ON DELETE SET NULL ON UPDATE CASCADE,
        product_name TEXT NOT NULL,
        qty INTEGER NOT NULL,
        unit_price_cents INTEGER NOT NULL,
        line_total_cents INTEGER NOT NULL,
        CONSTRAINT chk_sale_items_qty_pos CHECK (qty > 0),
        CONSTRAINT chk_sale_items_unit_price_nonneg CHECK (unit_price_cents >= 0),
        CONSTRAINT chk_sale_items_line_total_nonneg CHECK (line_total_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items (sale_id);
      CREATE INDEX IF NOT EXISTS idx_sale_items_product_id ON sale_items (product_id);

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        method TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        amount_received_cents INTEGER,
        change_cents INTEGER,
        paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_payments_amount_nonneg CHECK (amount_cents >= 0),
        CONSTRAINT chk_payments_received_nonneg CHECK (amount_received_cents IS NULL OR amount_received_cents >= 0),
        CONSTRAINT chk_payments_change_nonneg CHECK (change_cents IS NULL OR change_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_payments_sale_id ON payments (sale_id);
      CREATE INDEX IF NOT EXISTS idx_payments_method ON payments (method);

      CREATE TABLE IF NOT EXISTS stock_movements (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        movement_type TEXT NOT NULL,
        qty_delta INTEGER NOT NULL,
        previous_stock INTEGER NOT NULL,
        new_stock INTEGER NOT NULL,
        reference_type TEXT,
        reference_id TEXT,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_stock_movements_prev_nonneg CHECK (previous_stock >= 0),
        CONSTRAINT chk_stock_movements_new_nonneg CHECK (new_stock >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_stock_movements_product_id ON stock_movements (product_id);
      CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at ON stock_movements (created_at);
      CREATE INDEX IF NOT EXISTS idx_stock_movements_reference ON stock_movements (reference_type, reference_id);

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `,
  },
  {
    version: '0002',
    name: 'sales_immutability_protection',
    upSql: `
      CREATE OR REPLACE FUNCTION pdv_protect_finalized_sales()
      RETURNS TRIGGER AS $$
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;

        IF TG_OP = 'DELETE' THEN
          RAISE EXCEPTION 'Exclusão física de vendas finalizadas não é permitida.';
        END IF;

        IF TG_OP = 'UPDATE' THEN
          RAISE EXCEPTION 'Alteração silenciosa de vendas finalizadas não é permitida.';
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_sales ON sales;
      CREATE TRIGGER trg_protect_sales
        BEFORE UPDATE OR DELETE ON sales
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_finalized_sales();

      DROP TRIGGER IF EXISTS trg_protect_sale_items ON sale_items;
      CREATE TRIGGER trg_protect_sale_items
        BEFORE UPDATE OR DELETE ON sale_items
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_finalized_sales();

      DROP TRIGGER IF EXISTS trg_protect_payments ON payments;
      CREATE TRIGGER trg_protect_payments
        BEFORE UPDATE OR DELETE ON payments
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_finalized_sales();
    `,
  },
  {
    version: '0003',
    name: 'advanced_products_and_stock',
    upSql: `
      ALTER TABLE products ADD COLUMN IF NOT EXISTS sku TEXT;
      ALTER TABLE products ADD COLUMN IF NOT EXISTS description TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku_unique
        ON products (sku)
        WHERE sku IS NOT NULL AND sku <> '';

      CREATE TABLE IF NOT EXISTS product_price_history (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        change_type TEXT NOT NULL,
        previous_sale_price_cents INTEGER,
        new_sale_price_cents INTEGER NOT NULL,
        previous_cost_price_cents INTEGER,
        new_cost_price_cents INTEGER,
        reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_price_history_prev_sale_nonneg CHECK (previous_sale_price_cents IS NULL OR previous_sale_price_cents >= 0),
        CONSTRAINT chk_price_history_new_sale_nonneg CHECK (new_sale_price_cents >= 0),
        CONSTRAINT chk_price_history_prev_cost_nonneg CHECK (previous_cost_price_cents IS NULL OR previous_cost_price_cents >= 0),
        CONSTRAINT chk_price_history_new_cost_nonneg CHECK (new_cost_price_cents IS NULL OR new_cost_price_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_price_history_product_id ON product_price_history (product_id);
      CREATE INDEX IF NOT EXISTS idx_price_history_created_at ON product_price_history (created_at);

      CREATE OR REPLACE FUNCTION pdv_protect_immutable_ledger()
      RETURNS TRIGGER AS $$
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;

        IF TG_OP = 'DELETE' THEN
          RAISE EXCEPTION 'Exclusão física do histórico imutável não é permitida.';
        END IF;

        IF TG_OP = 'UPDATE' THEN
          RAISE EXCEPTION 'Alteração de histórico já finalizado não é permitida. Utilize um novo lançamento compensatório.';
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_stock_movements ON stock_movements;
      CREATE TRIGGER trg_protect_stock_movements
        BEFORE UPDATE OR DELETE ON stock_movements
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_price_history ON product_price_history;
      CREATE TRIGGER trg_protect_price_history
        BEFORE UPDATE OR DELETE ON product_price_history
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();
    `,
  },
  {
    version: '0004',
    name: 'purchases_suppliers_payables_returns',
    upSql: `
      CREATE TABLE IF NOT EXISTS suppliers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        trade_name TEXT,
        document TEXT,
        phone TEXT,
        whatsapp TEXT,
        email TEXT,
        address_street TEXT,
        address_number TEXT,
        address_complement TEXT,
        address_neighborhood TEXT,
        address_city TEXT,
        address_state TEXT,
        address_zip TEXT,
        notes TEXT,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_suppliers_name ON suppliers (name);
      CREATE INDEX IF NOT EXISTS idx_suppliers_active ON suppliers (active);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_suppliers_document_unique
        ON suppliers (document)
        WHERE document IS NOT NULL AND document <> '';

      CREATE TABLE IF NOT EXISTS purchases (
        id TEXT PRIMARY KEY,
        supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        document_number TEXT,
        purchase_date TIMESTAMPTZ NOT NULL,
        received_at TIMESTAMPTZ,
        status TEXT NOT NULL DEFAULT 'draft',
        payment_mode TEXT NOT NULL DEFAULT 'cash',
        installments_count INTEGER NOT NULL DEFAULT 1,
        first_due_date TEXT,
        subtotal_cents INTEGER NOT NULL,
        discount_cents INTEGER NOT NULL DEFAULT 0,
        freight_cents INTEGER NOT NULL DEFAULT 0,
        other_expenses_cents INTEGER NOT NULL DEFAULT 0,
        total_cents INTEGER NOT NULL,
        notes TEXT,
        receive_idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_purchases_installments_pos CHECK (installments_count >= 1),
        CONSTRAINT chk_purchases_subtotal_nonneg CHECK (subtotal_cents >= 0),
        CONSTRAINT chk_purchases_discount_nonneg CHECK (discount_cents >= 0),
        CONSTRAINT chk_purchases_freight_nonneg CHECK (freight_cents >= 0),
        CONSTRAINT chk_purchases_other_nonneg CHECK (other_expenses_cents >= 0),
        CONSTRAINT chk_purchases_total_nonneg CHECK (total_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_purchases_supplier_id ON purchases (supplier_id);
      CREATE INDEX IF NOT EXISTS idx_purchases_status ON purchases (status);
      CREATE INDEX IF NOT EXISTS idx_purchases_date ON purchases (purchase_date);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_receive_idem
        ON purchases (receive_idempotency_key)
        WHERE receive_idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS purchase_items (
        id TEXT PRIMARY KEY,
        purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE ON UPDATE CASCADE,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        product_name TEXT NOT NULL,
        unit TEXT NOT NULL DEFAULT 'un',
        qty INTEGER NOT NULL,
        unit_cost_cents INTEGER NOT NULL,
        discount_cents INTEGER NOT NULL DEFAULT 0,
        line_total_cents INTEGER NOT NULL,
        returned_qty INTEGER NOT NULL DEFAULT 0,
        CONSTRAINT chk_purchase_items_qty_pos CHECK (qty > 0),
        CONSTRAINT chk_purchase_items_unit_cost_nonneg CHECK (unit_cost_cents >= 0),
        CONSTRAINT chk_purchase_items_discount_nonneg CHECK (discount_cents >= 0),
        CONSTRAINT chk_purchase_items_line_total_nonneg CHECK (line_total_cents >= 0),
        CONSTRAINT chk_purchase_items_returned_bounds CHECK (returned_qty >= 0 AND returned_qty <= qty)
      );
      CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase_id ON purchase_items (purchase_id);
      CREATE INDEX IF NOT EXISTS idx_purchase_items_product_id ON purchase_items (product_id);

      CREATE TABLE IF NOT EXISTS accounts_payable (
        id TEXT PRIMARY KEY,
        purchase_id TEXT REFERENCES purchases(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        installment_number INTEGER NOT NULL DEFAULT 1,
        total_installments INTEGER NOT NULL DEFAULT 1,
        description TEXT NOT NULL,
        document_number TEXT,
        due_date TEXT NOT NULL,
        original_amount_cents INTEGER NOT NULL,
        credited_amount_cents INTEGER NOT NULL DEFAULT 0,
        paid_amount_cents INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        paid_at TIMESTAMPTZ,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_payable_inst_num_pos CHECK (installment_number >= 1),
        CONSTRAINT chk_payable_total_inst_pos CHECK (total_installments >= 1),
        CONSTRAINT chk_payable_orig_nonneg CHECK (original_amount_cents >= 0),
        CONSTRAINT chk_payable_credited_nonneg CHECK (credited_amount_cents >= 0),
        CONSTRAINT chk_payable_paid_nonneg CHECK (paid_amount_cents >= 0),
        CONSTRAINT chk_payable_settled_lte_orig CHECK (paid_amount_cents + credited_amount_cents <= original_amount_cents)
      );
      CREATE INDEX IF NOT EXISTS idx_accounts_payable_purchase_id ON accounts_payable (purchase_id);
      CREATE INDEX IF NOT EXISTS idx_accounts_payable_supplier_id ON accounts_payable (supplier_id);
      CREATE INDEX IF NOT EXISTS idx_accounts_payable_due_date ON accounts_payable (due_date);
      CREATE INDEX IF NOT EXISTS idx_accounts_payable_status ON accounts_payable (status);

      CREATE TABLE IF NOT EXISTS payable_payments (
        id TEXT PRIMARY KEY,
        payable_id TEXT NOT NULL REFERENCES accounts_payable(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        payment_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        method TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        entry_type TEXT NOT NULL DEFAULT 'payment',
        reference_type TEXT,
        reference_id TEXT,
        note TEXT,
        idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_payable_payments_amount_pos CHECK (amount_cents > 0)
      );
      CREATE INDEX IF NOT EXISTS idx_payable_payments_payable_id ON payable_payments (payable_id);
      CREATE INDEX IF NOT EXISTS idx_payable_payments_date ON payable_payments (payment_date);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_payable_payments_idem
        ON payable_payments (idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS purchase_returns (
        id TEXT PRIMARY KEY,
        purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        return_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        reason TEXT NOT NULL,
        return_type TEXT NOT NULL,
        total_cents INTEGER NOT NULL,
        financial_settlement TEXT NOT NULL DEFAULT 'payable_deduction',
        financial_applied_cents INTEGER NOT NULL DEFAULT 0,
        supplier_credit_cents INTEGER NOT NULL DEFAULT 0,
        idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_purchase_returns_total_nonneg CHECK (total_cents >= 0),
        CONSTRAINT chk_purchase_returns_applied_nonneg CHECK (financial_applied_cents >= 0),
        CONSTRAINT chk_purchase_returns_credit_nonneg CHECK (supplier_credit_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_purchase_returns_purchase_id ON purchase_returns (purchase_id);
      CREATE INDEX IF NOT EXISTS idx_purchase_returns_supplier_id ON purchase_returns (supplier_id);
      CREATE INDEX IF NOT EXISTS idx_purchase_returns_date ON purchase_returns (return_date);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_purchase_returns_idem
        ON purchase_returns (idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS purchase_return_items (
        id TEXT PRIMARY KEY,
        return_id TEXT NOT NULL REFERENCES purchase_returns(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        purchase_item_id TEXT NOT NULL REFERENCES purchase_items(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        product_name TEXT NOT NULL,
        qty INTEGER NOT NULL,
        unit_cost_cents INTEGER NOT NULL,
        line_total_cents INTEGER NOT NULL,
        CONSTRAINT chk_purchase_return_items_qty_pos CHECK (qty > 0),
        CONSTRAINT chk_purchase_return_items_unit_cost_nonneg CHECK (unit_cost_cents >= 0),
        CONSTRAINT chk_purchase_return_items_line_total_nonneg CHECK (line_total_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_purchase_return_items_return_id ON purchase_return_items (return_id);
      CREATE INDEX IF NOT EXISTS idx_purchase_return_items_purchase_item_id ON purchase_return_items (purchase_item_id);
      CREATE INDEX IF NOT EXISTS idx_purchase_return_items_product_id ON purchase_return_items (product_id);

      CREATE OR REPLACE FUNCTION pdv_protect_received_purchases()
      RETURNS TRIGGER AS $$
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;

        IF OLD.status = 'received' THEN
          IF TG_OP = 'DELETE' THEN
            RAISE EXCEPTION 'Exclusão física de compras já recebidas não é permitida.';
          END IF;
          IF TG_OP = 'UPDATE' THEN
            IF NEW.status IS DISTINCT FROM OLD.status
              OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
              OR NEW.subtotal_cents IS DISTINCT FROM OLD.subtotal_cents
              OR NEW.discount_cents IS DISTINCT FROM OLD.discount_cents
              OR NEW.freight_cents IS DISTINCT FROM OLD.freight_cents
              OR NEW.other_expenses_cents IS DISTINCT FROM OLD.other_expenses_cents
              OR NEW.total_cents IS DISTINCT FROM OLD.total_cents THEN
              RAISE EXCEPTION 'Alteração financeira de compras já recebidas não é permitida.';
            END IF;
          END IF;
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_purchases ON purchases;
      CREATE TRIGGER trg_protect_purchases
        BEFORE UPDATE OR DELETE ON purchases
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_received_purchases();

      CREATE OR REPLACE FUNCTION pdv_protect_received_purchase_items()
      RETURNS TRIGGER AS $$
      DECLARE
        parent_status TEXT;
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;

        SELECT status INTO parent_status FROM purchases WHERE id = OLD.purchase_id;
        IF parent_status = 'received' THEN
          IF TG_OP = 'DELETE' THEN
            RAISE EXCEPTION 'Exclusão de itens de compra já recebida não é permitida.';
          END IF;
          IF TG_OP = 'UPDATE' THEN
            IF NEW.purchase_id IS DISTINCT FROM OLD.purchase_id
              OR NEW.product_id IS DISTINCT FROM OLD.product_id
              OR NEW.qty IS DISTINCT FROM OLD.qty
              OR NEW.unit_cost_cents IS DISTINCT FROM OLD.unit_cost_cents
              OR NEW.discount_cents IS DISTINCT FROM OLD.discount_cents
              OR NEW.line_total_cents IS DISTINCT FROM OLD.line_total_cents
              OR NEW.returned_qty < OLD.returned_qty THEN
              RAISE EXCEPTION 'Alteração de itens de compra já recebida não é permitida.';
            END IF;
          END IF;
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_purchase_items ON purchase_items;
      CREATE TRIGGER trg_protect_purchase_items
        BEFORE UPDATE OR DELETE ON purchase_items
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_received_purchase_items();

      CREATE OR REPLACE FUNCTION pdv_protect_settled_payables()
      RETURNS TRIGGER AS $$
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          RETURN OLD;
        END IF;

        IF OLD.paid_amount_cents > 0 OR OLD.credited_amount_cents > 0 OR OLD.purchase_id IS NOT NULL THEN
          RAISE EXCEPTION 'Contas vinculadas a compras ou com baixas registradas não podem ser excluídas.';
        END IF;

        RETURN OLD;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_accounts_payable ON accounts_payable;
      CREATE TRIGGER trg_protect_accounts_payable
        BEFORE DELETE ON accounts_payable
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_settled_payables();

      DROP TRIGGER IF EXISTS trg_protect_payable_payments ON payable_payments;
      CREATE TRIGGER trg_protect_payable_payments
        BEFORE UPDATE OR DELETE ON payable_payments
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_purchase_returns ON purchase_returns;
      CREATE TRIGGER trg_protect_purchase_returns
        BEFORE UPDATE OR DELETE ON purchase_returns
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_purchase_return_items ON purchase_return_items;
      CREATE TRIGGER trg_protect_purchase_return_items
        BEFORE UPDATE OR DELETE ON purchase_return_items
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();
    `,
  },
  {
    version: '0005',
    name: 'cash_financial_reports',
    upSql: `
      CREATE TABLE IF NOT EXISTS cash_sessions (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'open',
        opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        closed_at TIMESTAMPTZ,
        opened_by TEXT NOT NULL,
        closed_by TEXT,
        opening_balance_cents INTEGER NOT NULL,
        expected_cash_cents INTEGER,
        counted_cash_cents INTEGER,
        difference_cents INTEGER,
        cash_sales_cents INTEGER,
        pix_sales_cents INTEGER,
        debit_sales_cents INTEGER,
        credit_sales_cents INTEGER,
        supplies_cents INTEGER,
        bleeds_cents INTEGER,
        cash_expenses_cents INTEGER,
        withdrawals_cents INTEGER,
        adjustments_cents INTEGER,
        opening_notes TEXT,
        closing_notes TEXT,
        open_idempotency_key TEXT,
        close_idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_cash_sessions_status CHECK (status IN ('open', 'closed')),
        CONSTRAINT chk_cash_sessions_opening_nonneg CHECK (opening_balance_cents >= 0),
        CONSTRAINT chk_cash_sessions_counted_nonneg CHECK (counted_cash_cents IS NULL OR counted_cash_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_cash_sessions_status ON cash_sessions (status);
      CREATE INDEX IF NOT EXISTS idx_cash_sessions_opened_at ON cash_sessions (opened_at);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_sessions_single_open
        ON cash_sessions ((1))
        WHERE status = 'open';
      CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_sessions_open_idem
        ON cash_sessions (open_idempotency_key)
        WHERE open_idempotency_key IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_sessions_close_idem
        ON cash_sessions (close_idempotency_key)
        WHERE close_idempotency_key IS NOT NULL;

      ALTER TABLE sales
        ADD COLUMN IF NOT EXISTS cash_session_id TEXT REFERENCES cash_sessions(id) ON DELETE RESTRICT ON UPDATE CASCADE;
      CREATE INDEX IF NOT EXISTS idx_sales_cash_session_id ON sales (cash_session_id);

      ALTER TABLE sale_items
        ADD COLUMN IF NOT EXISTS unit_cost_cents INTEGER;
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'chk_sale_items_unit_cost_nonneg'
        ) THEN
          ALTER TABLE sale_items
            ADD CONSTRAINT chk_sale_items_unit_cost_nonneg
            CHECK (unit_cost_cents IS NULL OR unit_cost_cents >= 0);
        END IF;
      END $$;

      CREATE TABLE IF NOT EXISTS cash_movements (
        id TEXT PRIMARY KEY,
        cash_session_id TEXT NOT NULL REFERENCES cash_sessions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        movement_type TEXT NOT NULL,
        direction TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        description TEXT NOT NULL,
        responsible TEXT NOT NULL,
        notes TEXT,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_cash_movements_type CHECK (movement_type IN ('supply', 'bleed', 'expense', 'withdrawal', 'adjustment')),
        CONSTRAINT chk_cash_movements_direction CHECK (direction IN ('in', 'out')),
        CONSTRAINT chk_cash_movements_amount_pos CHECK (amount_cents > 0)
      );
      CREATE INDEX IF NOT EXISTS idx_cash_movements_session_id ON cash_movements (cash_session_id);
      CREATE INDEX IF NOT EXISTS idx_cash_movements_type ON cash_movements (movement_type);
      CREATE INDEX IF NOT EXISTS idx_cash_movements_occurred_at ON cash_movements (occurred_at);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_movements_idem
        ON cash_movements (idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS financial_entries (
        id TEXT PRIMARY KEY,
        entry_type TEXT NOT NULL,
        origin_type TEXT NOT NULL DEFAULT 'manual',
        origin_id TEXT,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        competence_date TEXT NOT NULL,
        settlement_date TEXT,
        payment_method TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        notes TEXT,
        idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_financial_entries_type CHECK (entry_type IN ('revenue', 'expense')),
        CONSTRAINT chk_financial_entries_amount_pos CHECK (amount_cents > 0),
        CONSTRAINT chk_financial_entries_status CHECK (status IN ('pending', 'paid', 'cancelled'))
      );
      CREATE INDEX IF NOT EXISTS idx_financial_entries_type ON financial_entries (entry_type);
      CREATE INDEX IF NOT EXISTS idx_financial_entries_status ON financial_entries (status);
      CREATE INDEX IF NOT EXISTS idx_financial_entries_competence ON financial_entries (competence_date);
      CREATE INDEX IF NOT EXISTS idx_financial_entries_settlement ON financial_entries (settlement_date);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_financial_entries_origin_unique
        ON financial_entries (origin_type, origin_id)
        WHERE origin_id IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_financial_entries_idem
        ON financial_entries (idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      CREATE OR REPLACE FUNCTION pdv_protect_closed_cash_sessions()
      RETURNS TRIGGER AS $$
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;

        IF TG_OP = 'DELETE' THEN
          RAISE EXCEPTION 'Exclusão física de sessões de caixa não é permitida.';
        END IF;

        IF TG_OP = 'UPDATE' AND OLD.status = 'closed' THEN
          RAISE EXCEPTION 'Sessão de caixa fechada não pode ser reaberta ou alterada.';
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_cash_sessions ON cash_sessions;
      CREATE TRIGGER trg_protect_cash_sessions
        BEFORE UPDATE OR DELETE ON cash_sessions
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_closed_cash_sessions();

      CREATE OR REPLACE FUNCTION pdv_validate_cash_movement_open_session()
      RETURNS TRIGGER AS $$
      DECLARE
        sess_status TEXT;
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          RETURN NEW;
        END IF;

        SELECT status INTO sess_status FROM cash_sessions WHERE id = NEW.cash_session_id;
        IF sess_status IS NULL THEN
          RAISE EXCEPTION 'Sessão de caixa não encontrada para a movimentação.';
        END IF;
        IF sess_status <> 'open' THEN
          RAISE EXCEPTION 'Não é permitido registrar movimentações em sessão de caixa fechada.';
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_validate_cash_movement_open ON cash_movements;
      CREATE TRIGGER trg_validate_cash_movement_open
        BEFORE INSERT ON cash_movements
        FOR EACH ROW
        EXECUTE FUNCTION pdv_validate_cash_movement_open_session();

      DROP TRIGGER IF EXISTS trg_protect_cash_movements ON cash_movements;
      CREATE TRIGGER trg_protect_cash_movements
        BEFORE UPDATE OR DELETE ON cash_movements
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      CREATE OR REPLACE FUNCTION pdv_protect_financial_entries()
      RETURNS TRIGGER AS $$
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          RETURN OLD;
        END IF;

        IF OLD.status = 'paid' OR OLD.origin_type = 'cash_movement' THEN
          RAISE EXCEPTION 'Lançamentos financeiros quitados ou vinculados ao caixa não podem ser excluídos fisicamente. Utilize cancelamento ou lançamento compensatório.';
        END IF;

        RETURN OLD;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_financial_entries ON financial_entries;
      CREATE TRIGGER trg_protect_financial_entries
        BEFORE DELETE ON financial_entries
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_financial_entries();
    `,
  },
  {
    version: '0006',
    name: 'advanced_operations_etapa05',
    upSql: `
      -- 1. Operadores e Permissões
      CREATE TABLE IF NOT EXISTS operators (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'cashier',
        pin_code TEXT,
        can_cancel_sale BOOLEAN NOT NULL DEFAULT FALSE,
        can_refund_sale BOOLEAN NOT NULL DEFAULT FALSE,
        can_override_discount BOOLEAN NOT NULL DEFAULT FALSE,
        max_discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
        can_approve_inventory BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_promotions BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_settings BOOLEAN NOT NULL DEFAULT FALSE,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_operators_active ON operators (active);

      INSERT INTO operators (
        id, name, role, can_cancel_sale, can_refund_sale, can_override_discount,
        max_discount_percent, can_approve_inventory, can_manage_promotions, can_manage_settings, active
      ) VALUES
        ('op_admin', 'Administrador', 'admin', TRUE, TRUE, TRUE, 100.00, TRUE, TRUE, TRUE, TRUE),
        ('op_cashier', 'Operador Caixa', 'cashier', FALSE, FALSE, FALSE, 10.00, FALSE, FALSE, FALSE, TRUE)
      ON CONFLICT (id) DO NOTHING;

      -- 2. Clientes, Crédito em Loja e Crediário
      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        document TEXT,
        phone TEXT,
        whatsapp TEXT,
        email TEXT,
        address TEXT,
        notes TEXT,
        credit_limit_cents INTEGER NOT NULL DEFAULT 0,
        store_credit_cents INTEGER NOT NULL DEFAULT 0,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_customers_credit_limit_nonneg CHECK (credit_limit_cents >= 0),
        CONSTRAINT chk_customers_store_credit_nonneg CHECK (store_credit_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_customers_name ON customers (name);
      CREATE INDEX IF NOT EXISTS idx_customers_active ON customers (active);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_document_unique
        ON customers (document)
        WHERE document IS NOT NULL AND document <> '';

      CREATE TABLE IF NOT EXISTS customer_credit_ledger (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        entry_type TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        balance_after_cents INTEGER NOT NULL,
        reference_type TEXT,
        reference_id TEXT,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_customer_credit_amount_pos CHECK (amount_cents > 0),
        CONSTRAINT chk_customer_credit_bal_nonneg CHECK (balance_after_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_customer_credit_ledger_cust ON customer_credit_ledger (customer_id);

      -- 3. Evolução de Produtos (Kits e Lotes) e Vendas (Pós-Venda, Cliente, Operador, Descontos)
      ALTER TABLE products ADD COLUMN IF NOT EXISTS is_kit BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE products ADD COLUMN IF NOT EXISTS track_batches BOOLEAN NOT NULL DEFAULT FALSE;

      ALTER TABLE sales ADD COLUMN IF NOT EXISTS sale_number INTEGER;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL ON UPDATE CASCADE;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_name TEXT;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS operator_id TEXT;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS operator_name TEXT;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS promotion_discount_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS manual_discount_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS applied_promotions_json JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS returned_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancelled_by TEXT;
      CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON sales (customer_id);
      CREATE INDEX IF NOT EXISTS idx_sales_sale_number ON sales (sale_number);

      ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS returned_qty INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS promotion_discount_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS is_kit BOOLEAN NOT NULL DEFAULT FALSE;
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'chk_sale_items_returned_bounds'
        ) THEN
          ALTER TABLE sale_items
            ADD CONSTRAINT chk_sale_items_returned_bounds
            CHECK (returned_qty >= 0 AND returned_qty <= qty);
        END IF;
      END $$;

      -- Permitir 'refund' em cash_movements para estorno em dinheiro no caixa
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'chk_cash_movements_type'
        ) THEN
          ALTER TABLE cash_movements DROP CONSTRAINT chk_cash_movements_type;
        END IF;
        ALTER TABLE cash_movements
          ADD CONSTRAINT chk_cash_movements_type
          CHECK (movement_type IN ('supply', 'bleed', 'expense', 'withdrawal', 'adjustment', 'refund'));
      END $$;

      -- 4. Crediário (Contas a Receber de Clientes)
      CREATE TABLE IF NOT EXISTS customer_receivables (
        id TEXT PRIMARY KEY,
        sale_id TEXT REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        installment_number INTEGER NOT NULL DEFAULT 1,
        total_installments INTEGER NOT NULL DEFAULT 1,
        description TEXT NOT NULL,
        due_date TEXT NOT NULL,
        original_amount_cents INTEGER NOT NULL,
        paid_amount_cents INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        paid_at TIMESTAMPTZ,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_cust_rec_orig_nonneg CHECK (original_amount_cents >= 0),
        CONSTRAINT chk_cust_rec_paid_nonneg CHECK (paid_amount_cents >= 0),
        CONSTRAINT chk_cust_rec_paid_lte_orig CHECK (paid_amount_cents <= original_amount_cents)
      );
      CREATE INDEX IF NOT EXISTS idx_cust_receivables_customer_id ON customer_receivables (customer_id);
      CREATE INDEX IF NOT EXISTS idx_cust_receivables_sale_id ON customer_receivables (sale_id);
      CREATE INDEX IF NOT EXISTS idx_cust_receivables_due_date ON customer_receivables (due_date);
      CREATE INDEX IF NOT EXISTS idx_cust_receivables_status ON customer_receivables (status);

      CREATE TABLE IF NOT EXISTS customer_receivable_payments (
        id TEXT PRIMARY KEY,
        receivable_id TEXT NOT NULL REFERENCES customer_receivables(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        payment_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        method TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        note TEXT,
        idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_cust_rec_payments_amount_pos CHECK (amount_cents > 0)
      );
      CREATE INDEX IF NOT EXISTS idx_cust_rec_payments_rec_id ON customer_receivable_payments (receivable_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_cust_rec_payments_idem
        ON customer_receivable_payments (idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      -- 5. Promoções e Auditoria de Descontos
      CREATE TABLE IF NOT EXISTS promotions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        promo_type TEXT NOT NULL,
        scope TEXT NOT NULL DEFAULT 'product',
        product_id TEXT REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE,
        category_name TEXT,
        discount_percent NUMERIC(5, 2),
        discount_cents INTEGER,
        promotional_price_cents INTEGER,
        buy_qty INTEGER,
        get_qty INTEGER,
        progressive_tiers_json JSONB,
        starts_at TIMESTAMPTZ,
        ends_at TIMESTAMPTZ,
        usage_limit INTEGER,
        usage_count INTEGER NOT NULL DEFAULT 0,
        priority INTEGER NOT NULL DEFAULT 10,
        combinable BOOLEAN NOT NULL DEFAULT FALSE,
        incompatible_group TEXT,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_promotions_active ON promotions (active);
      CREATE INDEX IF NOT EXISTS idx_promotions_product_id ON promotions (product_id);
      CREATE INDEX IF NOT EXISTS idx_promotions_priority ON promotions (priority);

      CREATE TABLE IF NOT EXISTS sale_applied_discounts (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        promotion_id TEXT REFERENCES promotions(id) ON DELETE SET NULL ON UPDATE CASCADE,
        discount_source TEXT NOT NULL,
        description TEXT NOT NULL,
        discount_cents INTEGER NOT NULL,
        operator_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_sale_applied_discounts_nonneg CHECK (discount_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_sale_applied_discounts_sale_id ON sale_applied_discounts (sale_id);

      -- 6. Kits, Combos e Produtos Compostos
      CREATE TABLE IF NOT EXISTS product_kit_items (
        id TEXT PRIMARY KEY,
        kit_product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE,
        component_product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        qty INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_kit_items_qty_pos CHECK (qty > 0),
        CONSTRAINT chk_kit_items_no_self CHECK (kit_product_id <> component_product_id)
      );
      CREATE INDEX IF NOT EXISTS idx_kit_items_kit_id ON product_kit_items (kit_product_id);
      CREATE INDEX IF NOT EXISTS idx_kit_items_component_id ON product_kit_items (component_product_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_kit_items_unique_pair ON product_kit_items (kit_product_id, component_product_id);

      CREATE TABLE IF NOT EXISTS sale_item_kit_components (
        id TEXT PRIMARY KEY,
        sale_item_id TEXT NOT NULL REFERENCES sale_items(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        kit_product_id TEXT,
        component_product_id TEXT REFERENCES products(id) ON DELETE SET NULL ON UPDATE CASCADE,
        component_name TEXT NOT NULL,
        qty_per_kit INTEGER NOT NULL,
        total_qty INTEGER NOT NULL,
        unit_cost_cents INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_sale_kit_comp_sale_item_id ON sale_item_kit_components (sale_item_id);
      CREATE INDEX IF NOT EXISTS idx_sale_kit_comp_component_id ON sale_item_kit_components (component_product_id);

      -- 7. Devoluções, Trocas e Cancelamentos de Vendas
      CREATE TABLE IF NOT EXISTS sale_returns (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL ON UPDATE CASCADE,
        return_type TEXT NOT NULL,
        reason TEXT NOT NULL,
        responsible TEXT NOT NULL,
        operator_id TEXT,
        refund_method TEXT NOT NULL,
        total_returned_cents INTEGER NOT NULL,
        refund_amount_cents INTEGER NOT NULL DEFAULT 0,
        store_credit_cents INTEGER NOT NULL DEFAULT 0,
        exchange_sale_id TEXT REFERENCES sales(id) ON DELETE SET NULL ON UPDATE CASCADE,
        exchange_difference_cents INTEGER NOT NULL DEFAULT 0,
        cash_session_id TEXT REFERENCES cash_sessions(id) ON DELETE SET NULL ON UPDATE CASCADE,
        idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_sale_returns_total_nonneg CHECK (total_returned_cents >= 0),
        CONSTRAINT chk_sale_returns_refund_nonneg CHECK (refund_amount_cents >= 0),
        CONSTRAINT chk_sale_returns_credit_nonneg CHECK (store_credit_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_sale_returns_sale_id ON sale_returns (sale_id);
      CREATE INDEX IF NOT EXISTS idx_sale_returns_created_at ON sale_returns (created_at);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sale_returns_idem
        ON sale_returns (idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS sale_return_items (
        id TEXT PRIMARY KEY,
        return_id TEXT NOT NULL REFERENCES sale_returns(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        sale_item_id TEXT NOT NULL REFERENCES sale_items(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        product_id TEXT REFERENCES products(id) ON DELETE SET NULL ON UPDATE CASCADE,
        product_name TEXT NOT NULL,
        qty INTEGER NOT NULL,
        unit_price_cents INTEGER NOT NULL,
        line_total_cents INTEGER NOT NULL,
        restock BOOLEAN NOT NULL DEFAULT TRUE,
        CONSTRAINT chk_sale_return_items_qty_pos CHECK (qty > 0)
      );
      CREATE INDEX IF NOT EXISTS idx_sale_return_items_return_id ON sale_return_items (return_id);
      CREATE INDEX IF NOT EXISTS idx_sale_return_items_sale_item_id ON sale_return_items (sale_item_id);

      CREATE TABLE IF NOT EXISTS sale_cancellations (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        reason TEXT NOT NULL,
        operator_id TEXT,
        operator_name TEXT NOT NULL,
        refund_method TEXT NOT NULL,
        refund_amount_cents INTEGER NOT NULL DEFAULT 0,
        restocked BOOLEAN NOT NULL DEFAULT TRUE,
        cash_session_id TEXT REFERENCES cash_sessions(id) ON DELETE SET NULL ON UPDATE CASCADE,
        idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_sale_cancellations_refund_nonneg CHECK (refund_amount_cents >= 0)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sale_cancellations_sale_unique ON sale_cancellations (sale_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sale_cancellations_idem
        ON sale_cancellations (idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      -- 8. Inventário Físico e Contagem
      CREATE TABLE IF NOT EXISTS inventory_counts (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        scope TEXT NOT NULL DEFAULT 'all',
        category_filter TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        opened_by TEXT NOT NULL,
        approved_by TEXT,
        opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        approved_at TIMESTAMPTZ,
        notes TEXT,
        approve_idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_inventory_counts_status ON inventory_counts (status);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_counts_approve_idem
        ON inventory_counts (approve_idempotency_key)
        WHERE approve_idempotency_key IS NOT NULL;

      CREATE TABLE IF NOT EXISTS inventory_count_items (
        id TEXT PRIMARY KEY,
        inventory_count_id TEXT NOT NULL REFERENCES inventory_counts(id) ON DELETE CASCADE ON UPDATE CASCADE,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        product_name TEXT NOT NULL,
        product_sku TEXT,
        snapshot_stock INTEGER NOT NULL,
        counted_stock INTEGER,
        concurrent_delta_at_approval INTEGER NOT NULL DEFAULT 0,
        system_stock_at_approval INTEGER,
        difference INTEGER,
        reason TEXT,
        adjusted BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_inv_count_snapshot_nonneg CHECK (snapshot_stock >= 0),
        CONSTRAINT chk_inv_count_counted_nonneg CHECK (counted_stock IS NULL OR counted_stock >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_inv_count_items_count_id ON inventory_count_items (inventory_count_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_inv_count_items_unique ON inventory_count_items (inventory_count_id, product_id);

      -- 9. Controle Opcional de Lotes e Validade
      CREATE TABLE IF NOT EXISTS product_batches (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        batch_number TEXT NOT NULL,
        qty INTEGER NOT NULL DEFAULT 0,
        initial_qty INTEGER NOT NULL,
        manufacture_date TEXT,
        expiry_date TEXT NOT NULL,
        supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL ON UPDATE CASCADE,
        purchase_id TEXT REFERENCES purchases(id) ON DELETE SET NULL ON UPDATE CASCADE,
        notes TEXT,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_product_batches_qty_nonneg CHECK (qty >= 0),
        CONSTRAINT chk_product_batches_init_pos CHECK (initial_qty > 0)
      );
      CREATE INDEX IF NOT EXISTS idx_product_batches_product_id ON product_batches (product_id);
      CREATE INDEX IF NOT EXISTS idx_product_batches_expiry_date ON product_batches (expiry_date);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_product_batches_unique_prod_lot ON product_batches (product_id, batch_number);

      -- 10. Notificações Internas e Auditoria
      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        event_key TEXT NOT NULL,
        category TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'warning',
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        reference_type TEXT,
        reference_id TEXT,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        read_at TIMESTAMPTZ,
        dismissed BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_event_key ON notifications (event_key);
      CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications (is_read);
      CREATE INDEX IF NOT EXISTS idx_notifications_category ON notifications (category);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        operator_id TEXT,
        operator_name TEXT NOT NULL,
        summary TEXT NOT NULL,
        details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at);

      -- 11. Atualização controlada de proteção de vendas (preservando valores históricos e permitindo status pós-venda apenas via flag transacional)
      CREATE OR REPLACE FUNCTION pdv_protect_finalized_sales()
      RETURNS TRIGGER AS $$
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;

        IF TG_OP = 'DELETE' THEN
          RAISE EXCEPTION 'Exclusão física de vendas finalizadas não é permitida.';
        END IF;

        IF TG_OP = 'UPDATE' THEN
          IF TG_TABLE_NAME = 'sales' AND current_setting('pdv.allow_sale_post_update', true) = 'on' THEN
            IF NEW.id IS DISTINCT FROM OLD.id
              OR NEW.sold_at IS DISTINCT FROM OLD.sold_at
              OR NEW.subtotal_cents IS DISTINCT FROM OLD.subtotal_cents
              OR NEW.discount_percent IS DISTINCT FROM OLD.discount_percent
              OR NEW.discount_cents IS DISTINCT FROM OLD.discount_cents
              OR NEW.total_cents IS DISTINCT FROM OLD.total_cents
              OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
              OR NEW.amount_received_cents IS DISTINCT FROM OLD.amount_received_cents
              OR NEW.change_cents IS DISTINCT FROM OLD.change_cents
              OR NEW.cash_session_id IS DISTINCT FROM OLD.cash_session_id
              OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
              RAISE EXCEPTION 'Valores originais de vendas finalizadas não podem ser alterados.';
            END IF;
            RETURN NEW;
          END IF;

          IF TG_TABLE_NAME = 'sale_items' AND current_setting('pdv.allow_sale_post_update', true) = 'on' THEN
            IF NEW.id IS DISTINCT FROM OLD.id
              OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
              OR NEW.product_id IS DISTINCT FROM OLD.product_id
              OR NEW.product_name IS DISTINCT FROM OLD.product_name
              OR NEW.qty IS DISTINCT FROM OLD.qty
              OR NEW.unit_price_cents IS DISTINCT FROM OLD.unit_price_cents
              OR NEW.unit_cost_cents IS DISTINCT FROM OLD.unit_cost_cents
              OR NEW.line_total_cents IS DISTINCT FROM OLD.line_total_cents
              OR NEW.returned_qty < OLD.returned_qty
              OR NEW.returned_qty > OLD.qty THEN
              RAISE EXCEPTION 'Itens originais de vendas finalizadas não podem ser alterados.';
            END IF;
            RETURN NEW;
          END IF;

          RAISE EXCEPTION 'Alteração silenciosa de vendas finalizadas não é permitida.';
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_sale_returns ON sale_returns;
      CREATE TRIGGER trg_protect_sale_returns
        BEFORE UPDATE OR DELETE ON sale_returns
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_sale_return_items ON sale_return_items;
      CREATE TRIGGER trg_protect_sale_return_items
        BEFORE UPDATE OR DELETE ON sale_return_items
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_sale_cancellations ON sale_cancellations;
      CREATE TRIGGER trg_protect_sale_cancellations
        BEFORE UPDATE OR DELETE ON sale_cancellations
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_sale_applied_discounts ON sale_applied_discounts;
      CREATE TRIGGER trg_protect_sale_applied_discounts
        BEFORE UPDATE OR DELETE ON sale_applied_discounts
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_sale_item_kit_components ON sale_item_kit_components;
      CREATE TRIGGER trg_protect_sale_item_kit_components
        BEFORE UPDATE OR DELETE ON sale_item_kit_components
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_customer_credit_ledger ON customer_credit_ledger;
      CREATE TRIGGER trg_protect_customer_credit_ledger
        BEFORE UPDATE OR DELETE ON customer_credit_ledger
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_customer_receivable_payments ON customer_receivable_payments;
      CREATE TRIGGER trg_protect_customer_receivable_payments
        BEFORE UPDATE OR DELETE ON customer_receivable_payments
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_audit_logs ON audit_logs;
      CREATE TRIGGER trg_protect_audit_logs
        BEFORE UPDATE OR DELETE ON audit_logs
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      CREATE OR REPLACE FUNCTION pdv_protect_approved_inventory_counts()
      RETURNS TRIGGER AS $$
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;

        IF TG_OP = 'DELETE' AND OLD.status = 'approved' THEN
          RAISE EXCEPTION 'Inventário já aprovado não pode ser excluído.';
        END IF;

        IF TG_OP = 'UPDATE' AND OLD.status = 'approved' THEN
          RAISE EXCEPTION 'Inventário já aprovado é imutável.';
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_inventory_counts ON inventory_counts;
      CREATE TRIGGER trg_protect_inventory_counts
        BEFORE UPDATE OR DELETE ON inventory_counts
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_approved_inventory_counts();
    `,
  },
  {
    version: '0007',
    name: 'crm_auth_crediario_goals_audit_expansion',
    upSql: `
      -- 1. Clientes PF/PJ, Endereço Estruturado, Interações CRM e Histórico de Limite de Crédito
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS person_type TEXT NOT NULL DEFAULT 'pf';
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS trade_name TEXT;
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS birth_date TEXT;
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS address_zip TEXT;
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS address_street TEXT;
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS address_number TEXT;
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS address_complement TEXT;
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS address_neighborhood TEXT;
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS address_city TEXT;
      ALTER TABLE customers ADD COLUMN IF NOT EXISTS address_state TEXT;
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_customers_person_type') THEN
          ALTER TABLE customers
            ADD CONSTRAINT chk_customers_person_type CHECK (person_type IN ('pf', 'pj'));
        END IF;
      END $$;

      CREATE TABLE IF NOT EXISTS customer_interactions (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        interaction_type TEXT NOT NULL DEFAULT 'note',
        summary TEXT NOT NULL,
        details TEXT,
        operator_id TEXT,
        operator_name TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_customer_interactions_cust ON customer_interactions (customer_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS customer_credit_limit_logs (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        previous_limit_cents INTEGER NOT NULL,
        new_limit_cents INTEGER NOT NULL,
        reason TEXT NOT NULL,
        operator_id TEXT,
        operator_name TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_cust_credit_log_prev CHECK (previous_limit_cents >= 0),
        CONSTRAINT chk_cust_credit_log_new CHECK (new_limit_cents >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_cust_credit_limit_logs_cust ON customer_credit_limit_logs (customer_id, created_at DESC);

      -- 2. Crediário Avançado, Entrada, Misto, Juros/Multa/Desconto, Renegociação e Estorno
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS down_payment_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS down_payment_method TEXT;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS financed_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sales ADD COLUMN IF NOT EXISTS credit_interval_days INTEGER NOT NULL DEFAULT 30;

      ALTER TABLE customer_receivables ADD COLUMN IF NOT EXISTS renegotiated_from_id TEXT;
      ALTER TABLE customer_receivables ADD COLUMN IF NOT EXISTS renegotiated_into_id TEXT;

      ALTER TABLE customer_receivable_payments ADD COLUMN IF NOT EXISTS principal_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE customer_receivable_payments ADD COLUMN IF NOT EXISTS interest_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE customer_receivable_payments ADD COLUMN IF NOT EXISTS fine_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE customer_receivable_payments ADD COLUMN IF NOT EXISTS discount_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE customer_receivable_payments ADD COLUMN IF NOT EXISTS operator_id TEXT;
      ALTER TABLE customer_receivable_payments ADD COLUMN IF NOT EXISTS operator_name TEXT;
      UPDATE customer_receivable_payments SET principal_cents = amount_cents WHERE principal_cents = 0;

      CREATE TABLE IF NOT EXISTS receivable_renegotiations (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        original_receivable_ids_json JSONB NOT NULL,
        original_remaining_cents INTEGER NOT NULL,
        discount_cents INTEGER NOT NULL DEFAULT 0,
        interest_cents INTEGER NOT NULL DEFAULT 0,
        new_total_cents INTEGER NOT NULL,
        installments_count INTEGER NOT NULL,
        first_due_date TEXT NOT NULL,
        interval_days INTEGER NOT NULL DEFAULT 30,
        reason TEXT NOT NULL,
        operator_id TEXT,
        operator_name TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_rec_reneg_orig_pos CHECK (original_remaining_cents > 0),
        CONSTRAINT chk_rec_reneg_new_pos CHECK (new_total_cents > 0),
        CONSTRAINT chk_rec_reneg_inst_pos CHECK (installments_count >= 1)
      );
      CREATE INDEX IF NOT EXISTS idx_rec_renegotiations_cust ON receivable_renegotiations (customer_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS customer_receivable_reversals (
        id TEXT PRIMARY KEY,
        payment_id TEXT NOT NULL REFERENCES customer_receivable_payments(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        receivable_id TEXT NOT NULL REFERENCES customer_receivables(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        reversed_amount_cents INTEGER NOT NULL,
        reversed_principal_cents INTEGER NOT NULL,
        reason TEXT NOT NULL,
        operator_id TEXT,
        operator_name TEXT NOT NULL,
        idempotency_key TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_cust_rec_rev_amt_pos CHECK (reversed_amount_cents > 0),
        CONSTRAINT chk_cust_rec_rev_prin_pos CHECK (reversed_principal_cents > 0)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_cust_rec_reversals_payment_unique ON customer_receivable_reversals (payment_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_cust_rec_reversals_idem
        ON customer_receivable_reversals (idempotency_key)
        WHERE idempotency_key IS NOT NULL;

      -- 3. Autenticação Real, Sessões, Lockout e RBAC Granular
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS login TEXT;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS password_hash TEXT;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS default_commission_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_open_close_cash BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_sell BOOLEAN NOT NULL DEFAULT TRUE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_change_prices BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_view_costs_margins BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_manage_products BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_adjust_stock BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_manage_customers BOOLEAN NOT NULL DEFAULT TRUE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_authorize_credit BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_receive_payments BOOLEAN NOT NULL DEFAULT TRUE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_reverse_payments BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_view_financial_reports BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_manage_users BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_view_audit_logs BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_sell_expired_batch BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_manage_goals BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_approve_commissions BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE operators ADD COLUMN IF NOT EXISTS can_send_announcements BOOLEAN NOT NULL DEFAULT FALSE;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_operators_login_unique
        ON operators (login)
        WHERE login IS NOT NULL AND login <> '';

      -- Backfill de permissões granulares para operadores existentes por role
      UPDATE operators
      SET
        can_open_close_cash = TRUE,
        can_sell = TRUE,
        can_change_prices = TRUE,
        can_view_costs_margins = TRUE,
        can_manage_products = TRUE,
        can_adjust_stock = TRUE,
        can_manage_customers = TRUE,
        can_authorize_credit = TRUE,
        can_receive_payments = TRUE,
        can_reverse_payments = TRUE,
        can_view_financial_reports = TRUE,
        can_manage_users = TRUE,
        can_view_audit_logs = TRUE,
        can_sell_expired_batch = TRUE,
        can_manage_goals = TRUE,
        can_approve_commissions = TRUE,
        can_send_announcements = TRUE
      WHERE role = 'admin';

      UPDATE operators
      SET
        can_open_close_cash = TRUE,
        can_sell = TRUE,
        can_change_prices = TRUE,
        can_view_costs_margins = TRUE,
        can_manage_products = TRUE,
        can_adjust_stock = TRUE,
        can_manage_customers = TRUE,
        can_authorize_credit = TRUE,
        can_receive_payments = TRUE,
        can_view_financial_reports = TRUE,
        can_view_audit_logs = TRUE,
        can_manage_goals = TRUE,
        can_approve_commissions = TRUE,
        can_send_announcements = TRUE
      WHERE role = 'manager';

      UPDATE operators
      SET
        can_open_close_cash = TRUE,
        can_sell = TRUE,
        can_manage_customers = TRUE,
        can_receive_payments = TRUE
      WHERE role = 'cashier';

      CREATE TABLE IF NOT EXISTS auth_sessions (
        id TEXT PRIMARY KEY,
        operator_id TEXT NOT NULL REFERENCES operators(id) ON DELETE CASCADE ON UPDATE CASCADE,
        token_hash TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        revoked_at TIMESTAMPTZ,
        user_agent TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_sessions_token_hash ON auth_sessions (token_hash);
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_operator_id ON auth_sessions (operator_id);

      -- 4. Trilha de Auditoria Expandida
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS module TEXT NOT NULL DEFAULT 'general';
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS previous_values_json JSONB;
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS new_values_json JSONB;
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS reason TEXT;
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS outcome TEXT NOT NULL DEFAULT 'success';
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS technical_context JSONB;
      CREATE INDEX IF NOT EXISTS idx_audit_logs_module_action ON audit_logs (module, action, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_operator ON audit_logs (operator_id, created_at DESC);

      -- 5. Metas e Comissões
      CREATE TABLE IF NOT EXISTS sales_goals (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        goal_type TEXT NOT NULL DEFAULT 'store',
        operator_id TEXT REFERENCES operators(id) ON DELETE CASCADE ON UPDATE CASCADE,
        category_name TEXT,
        period_type TEXT NOT NULL DEFAULT 'monthly',
        starts_at TEXT NOT NULL,
        ends_at TEXT NOT NULL,
        target_cents INTEGER NOT NULL,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_sales_goals_target_pos CHECK (target_cents > 0),
        CONSTRAINT chk_sales_goals_type CHECK (goal_type IN ('store', 'operator', 'category'))
      );
      CREATE INDEX IF NOT EXISTS idx_sales_goals_active_dates ON sales_goals (active, starts_at, ends_at);

      CREATE TABLE IF NOT EXISTS commission_rules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        scope TEXT NOT NULL DEFAULT 'global',
        operator_id TEXT REFERENCES operators(id) ON DELETE CASCADE ON UPDATE CASCADE,
        category_name TEXT,
        product_id TEXT REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE,
        rate_percent NUMERIC(5, 2) NOT NULL,
        priority INTEGER NOT NULL DEFAULT 10,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_commission_rules_scope CHECK (scope IN ('global', 'operator', 'category', 'product')),
        CONSTRAINT chk_commission_rules_rate CHECK (rate_percent >= 0 AND rate_percent <= 100)
      );
      CREATE INDEX IF NOT EXISTS idx_commission_rules_active ON commission_rules (active, priority);

      CREATE TABLE IF NOT EXISTS sales_commissions (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        operator_id TEXT NOT NULL REFERENCES operators(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        operator_name TEXT NOT NULL,
        rule_id TEXT REFERENCES commission_rules(id) ON DELETE SET NULL ON UPDATE CASCADE,
        rate_percent NUMERIC(5, 2) NOT NULL,
        sale_net_cents INTEGER NOT NULL,
        commission_cents INTEGER NOT NULL,
        reversed_cents INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        approved_by TEXT,
        approved_at TIMESTAMPTZ,
        paid_at TIMESTAMPTZ,
        financial_entry_id TEXT,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_sales_commissions_net_nonneg CHECK (sale_net_cents >= 0),
        CONSTRAINT chk_sales_commissions_amt_nonneg CHECK (commission_cents >= 0),
        CONSTRAINT chk_sales_commissions_rev_nonneg CHECK (reversed_cents >= 0),
        CONSTRAINT chk_sales_commissions_status CHECK (status IN ('pending', 'approved', 'paid', 'cancelled'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_commissions_sale_op_unique ON sales_commissions (sale_id, operator_id);
      CREATE INDEX IF NOT EXISTS idx_sales_commissions_operator ON sales_commissions (operator_id, status);

      -- 6. Promoções Avançadas, Combos, Inventário (Recontagens), Lotes e Pós-Venda/Notificações
      ALTER TABLE promotions ADD COLUMN IF NOT EXISTS valid_days_json JSONB;
      ALTER TABLE promotions ADD COLUMN IF NOT EXISTS valid_start_time TEXT;
      ALTER TABLE promotions ADD COLUMN IF NOT EXISTS valid_end_time TEXT;
      ALTER TABLE promotions ADD COLUMN IF NOT EXISTS min_qty INTEGER;
      ALTER TABLE promotions ADD COLUMN IF NOT EXISTS min_order_cents INTEGER;
      ALTER TABLE promotions ADD COLUMN IF NOT EXISTS limit_per_customer INTEGER;
      ALTER TABLE promotions ADD COLUMN IF NOT EXISTS allow_manual_combine BOOLEAN NOT NULL DEFAULT TRUE;
      ALTER TABLE promotions ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';

      ALTER TABLE products ADD COLUMN IF NOT EXISTS image_data_url TEXT;
      ALTER TABLE products ADD COLUMN IF NOT EXISTS combo_valid_from TEXT;
      ALTER TABLE products ADD COLUMN IF NOT EXISTS combo_valid_to TEXT;

      ALTER TABLE inventory_count_items ADD COLUMN IF NOT EXISTS recounts_json JSONB NOT NULL DEFAULT '[]'::jsonb;

      ALTER TABLE product_batches ADD COLUMN IF NOT EXISTS unit_cost_cents INTEGER;

      CREATE TABLE IF NOT EXISTS batch_movements (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL REFERENCES product_batches(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
        movement_type TEXT NOT NULL,
        qty_delta INTEGER NOT NULL,
        previous_qty INTEGER NOT NULL,
        new_qty INTEGER NOT NULL,
        reference_type TEXT,
        reference_id TEXT,
        operator_id TEXT,
        operator_name TEXT,
        reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_batch_movements_prev CHECK (previous_qty >= 0),
        CONSTRAINT chk_batch_movements_new CHECK (new_qty >= 0)
      );
      CREATE INDEX IF NOT EXISTS idx_batch_movements_batch_id ON batch_movements (batch_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_batch_movements_product_id ON batch_movements (product_id, created_at DESC);

      ALTER TABLE sale_return_items ADD COLUMN IF NOT EXISTS destination TEXT NOT NULL DEFAULT 'restock';

      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS target_operator_id TEXT;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS target_role TEXT;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS is_manual BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS created_by TEXT;
      CREATE INDEX IF NOT EXISTS idx_notifications_target_op ON notifications (target_operator_id);
      CREATE INDEX IF NOT EXISTS idx_notifications_target_role ON notifications (target_role);

      -- 7. Atualizar função de proteção de vendas finalizadas e aplicar triggers de imutabilidade aos novos livros-razão
      CREATE OR REPLACE FUNCTION pdv_protect_finalized_sales()
      RETURNS TRIGGER AS $$
      BEGIN
        IF current_setting('pdv.allow_restore', true) = 'on' THEN
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END IF;

        IF TG_OP = 'DELETE' THEN
          RAISE EXCEPTION 'Exclusão física de vendas finalizadas não é permitida.';
        END IF;

        IF TG_OP = 'UPDATE' THEN
          IF TG_TABLE_NAME = 'sales' AND current_setting('pdv.allow_sale_post_update', true) = 'on' THEN
            IF NEW.id IS DISTINCT FROM OLD.id
              OR NEW.sold_at IS DISTINCT FROM OLD.sold_at
              OR NEW.subtotal_cents IS DISTINCT FROM OLD.subtotal_cents
              OR NEW.discount_percent IS DISTINCT FROM OLD.discount_percent
              OR NEW.discount_cents IS DISTINCT FROM OLD.discount_cents
              OR NEW.total_cents IS DISTINCT FROM OLD.total_cents
              OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
              OR NEW.amount_received_cents IS DISTINCT FROM OLD.amount_received_cents
              OR NEW.change_cents IS DISTINCT FROM OLD.change_cents
              OR NEW.down_payment_cents IS DISTINCT FROM OLD.down_payment_cents
              OR NEW.down_payment_method IS DISTINCT FROM OLD.down_payment_method
              OR NEW.financed_cents IS DISTINCT FROM OLD.financed_cents
              OR NEW.credit_interval_days IS DISTINCT FROM OLD.credit_interval_days
              OR NEW.cash_session_id IS DISTINCT FROM OLD.cash_session_id
              OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
              RAISE EXCEPTION 'Valores originais de vendas finalizadas não podem ser alterados.';
            END IF;
            RETURN NEW;
          END IF;

          IF TG_TABLE_NAME = 'sale_items' AND current_setting('pdv.allow_sale_post_update', true) = 'on' THEN
            IF NEW.id IS DISTINCT FROM OLD.id
              OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
              OR NEW.product_id IS DISTINCT FROM OLD.product_id
              OR NEW.product_name IS DISTINCT FROM OLD.product_name
              OR NEW.qty IS DISTINCT FROM OLD.qty
              OR NEW.unit_price_cents IS DISTINCT FROM OLD.unit_price_cents
              OR NEW.unit_cost_cents IS DISTINCT FROM OLD.unit_cost_cents
              OR NEW.line_total_cents IS DISTINCT FROM OLD.line_total_cents
              OR NEW.returned_qty < OLD.returned_qty
              OR NEW.returned_qty > OLD.qty THEN
              RAISE EXCEPTION 'Itens originais de vendas finalizadas não podem ser alterados.';
            END IF;
            RETURN NEW;
          END IF;

          RAISE EXCEPTION 'Alteração silenciosa de vendas finalizadas não é permitida.';
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_protect_customer_credit_limit_logs ON customer_credit_limit_logs;
      CREATE TRIGGER trg_protect_customer_credit_limit_logs
        BEFORE UPDATE OR DELETE ON customer_credit_limit_logs
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_receivable_renegotiations ON receivable_renegotiations;
      CREATE TRIGGER trg_protect_receivable_renegotiations
        BEFORE UPDATE OR DELETE ON receivable_renegotiations
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_customer_receivable_reversals ON customer_receivable_reversals;
      CREATE TRIGGER trg_protect_customer_receivable_reversals
        BEFORE UPDATE OR DELETE ON customer_receivable_reversals
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();

      DROP TRIGGER IF EXISTS trg_protect_batch_movements ON batch_movements;
      CREATE TRIGGER trg_protect_batch_movements
        BEFORE UPDATE OR DELETE ON batch_movements
        FOR EACH ROW
        EXECUTE FUNCTION pdv_protect_immutable_ledger();
    `,
  },
];

export async function runMigrations(client: PGlite): Promise<string[]> {
  await client.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await client.query<{ version: string }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC;'
  );
  const appliedVersions = new Set(appliedRes.rows.map((r) => r.version));
  const newlyApplied: string[] = [];

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    await client.transaction(async (tx) => {
      await tx.exec(migration.upSql);
      await tx.query(
        'INSERT INTO schema_migrations (version, name) VALUES ($1, $2);',
        [migration.version, migration.name]
      );
    });

    newlyApplied.push(`${migration.version}_${migration.name}`);
  }

  return newlyApplied;
}

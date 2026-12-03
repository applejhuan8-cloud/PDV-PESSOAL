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

import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Server } from 'http';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { createDatabase, type DatabaseContext } from '../server/db';
import { restoreDatabaseBackup } from '../server/services/backup.service';
import {
  calculateDiscountCents,
  centsToReais,
  reaisToCents,
} from '../server/utils/money';

async function startTestServer(ctx: DatabaseContext): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = createApp(ctx);
  return new Promise((resolve, reject) => {
    const server: Server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Falha ao obter porta de teste.'));
        return;
      }
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise<void>((res) => {
            server.close(() => res());
          }),
      });
    });
    server.on('error', reject);
  });
}

describe('PDV Pessoal 2.0 — Fundação Técnica (PGLite + Drizzle + Express)', () => {
  const tempDirs: string[] = [];

  function makeTempDbDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdv-pglite-test-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('1. Inicialização do banco PGLite com todas as tabelas e migrações versionadas', async () => {
    const dbDir = makeTempDbDir();
    const ctx = await createDatabase(dbDir);

    try {
      const tablesRes = await ctx.client.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;`
      );
      const tableNames = tablesRes.rows.map((r) => r.tablename);

      expect(tableNames).toEqual(
        expect.arrayContaining([
          'accounts_payable',
          'app_settings',
          'audit_logs',
          'auth_sessions',
          'batch_movements',
          'cash_movements',
          'cash_sessions',
          'categories',
          'commission_rules',
          'customer_credit_ledger',
          'customer_credit_limit_logs',
          'customer_interactions',
          'customer_receivable_payments',
          'customer_receivables',
          'customers',
          'financial_entries',
          'inventory_count_items',
          'inventory_counts',
          'notifications',
          'operators',
          'payable_payments',
          'payments',
          'product_batches',
          'product_kit_items',
          'product_price_history',
          'products',
          'promotions',
          'purchase_items',
          'purchase_return_items',
          'purchase_returns',
          'purchases',
          'customer_receivable_reversals',
          'receivable_renegotiations',
          'sale_applied_discounts',
          'sale_cancellations',
          'sale_item_kit_components',
          'sale_items',
          'sale_return_items',
          'sale_returns',
          'sales',
          'sales_commissions',
          'sales_goals',
          'schema_migrations',
          'stock_movements',
          'suppliers',
        ])
      );

      const migRes = await ctx.client.query<{ version: string; name: string }>(
        `SELECT version, name FROM schema_migrations ORDER BY version ASC;`
      );
      expect(migRes.rows.map((r) => r.version)).toEqual([
        '0001',
        '0002',
        '0003',
        '0004',
        '0005',
        '0006',
        '0007',
      ]);
    } finally {
      await ctx.close();
    }
  });

  it('2. Persistência real após reiniciar o banco e o servidor', async () => {
    const dbDir = makeTempDbDir();

    // Sessão 1: cria produto e finaliza venda
    const ctx1 = await createDatabase(dbDir);
    const srv1 = await startTestServer(ctx1);
    let createdProductId = '';
    let createdSaleId = '';

    try {
      const prodRes = await fetch(`${srv1.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Café Especial 500g',
          barcode: '7899999000011',
          category: 'Mercearia',
          salePriceCents: 2490,
          costPriceCents: 1500,
          stock: 10,
          minStock: 2,
          unit: 'pct',
        }),
      });
      expect(prodRes.status).toBe(201);
      const prodData = (await prodRes.json()) as { product: { id: string } };
      createdProductId = prodData.product.id;

      const saleRes = await fetch(`${srv1.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: createdProductId, qty: 2 }],
          discountPercent: 0,
          paymentMethod: 'Dinheiro',
          amountReceivedCents: 5000,
        }),
      });
      expect(saleRes.status).toBe(201);
      const saleData = (await saleRes.json()) as { sale: { id: string; totalCents: number } };
      createdSaleId = saleData.sale.id;
      expect(saleData.sale.totalCents).toBe(4980);
    } finally {
      await srv1.close();
      await ctx1.close();
    }

    // Sessão 2: reinicia banco no mesmo diretório e verifica persistência
    const ctx2 = await createDatabase(dbDir);
    const srv2 = await startTestServer(ctx2);

    try {
      const prodGet = await fetch(`${srv2.baseUrl}/api/products/${createdProductId}`);
      expect(prodGet.status).toBe(200);
      const prodJson = (await prodGet.json()) as {
        product: { name: string; stock: number; salePriceCents: number };
      };
      expect(prodJson.product.name).toBe('Café Especial 500g');
      expect(prodJson.product.stock).toBe(8);
      expect(prodJson.product.salePriceCents).toBe(2490);

      const saleGet = await fetch(`${srv2.baseUrl}/api/sales/${createdSaleId}`);
      expect(saleGet.status).toBe(200);
      const saleJson = (await saleGet.json()) as {
        sale: { id: string; totalCents: number; changeCents: number };
      };
      expect(saleJson.sale.totalCents).toBe(4980);
      expect(saleJson.sale.changeCents).toBe(20);
    } finally {
      await srv2.close();
      await ctx2.close();
    }
  });

  it('3 e 4. Cadastro e atualização de produto com registro de movimentação de estoque e validações', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      // Validação de entrada inválida
      const invalidRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '',
          salePriceCents: -100,
          stock: -1,
        }),
      });
      expect(invalidRes.status).toBe(400);

      // Cadastro válido
      const createRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Água Mineral 500ml',
          barcode: '7891000200202',
          category: 'Bebidas',
          salePriceCents: 350,
          stock: 20,
          minStock: 5,
          unit: 'un',
        }),
      });
      expect(createRes.status).toBe(201);
      const { product } = (await createRes.json()) as {
        product: { id: string; stock: number; salePriceCents: number; costPriceCents: number | null };
      };
      expect(product.stock).toBe(20);
      expect(product.salePriceCents).toBe(350);
      expect(product.costPriceCents).toBeNull();

      // Atualização de preço e estoque
      const updateRes = await fetch(`${srv.baseUrl}/api/products/${product.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Água Mineral Sem Gás 500ml',
          salePriceCents: 400,
          stock: 25,
        }),
      });
      expect(updateRes.status).toBe(200);
      const updated = (await updateRes.json()) as {
        product: { name: string; salePriceCents: number; stock: number };
      };
      expect(updated.product.name).toBe('Água Mineral Sem Gás 500ml');
      expect(updated.product.salePriceCents).toBe(400);
      expect(updated.product.stock).toBe(25);

      // Verifica movimentações de estoque (initial +20, adjustment_in +5)
      const movRes = await fetch(`${srv.baseUrl}/api/products/${product.id}/movements`);
      expect(movRes.status).toBe(200);
      const { movements } = (await movRes.json()) as {
        movements: { movementType: string; qtyDelta: number }[];
      };
      expect(movements).toHaveLength(2);
      expect(movements.map((m) => m.qtyDelta).sort((a, b) => a - b)).toEqual([5, 20]);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('5 e 6. Importação segura do localStorage e proteção contra importação duplicada', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    const legacyPayload = {
      products: [
        {
          id: 'prod_legacy_1',
          name: 'Café Torrado 500g',
          barcode: '7891000100101',
          price: 18.9,
          category: 'Mercearia',
          stock: 14,
        },
        {
          id: 'prod_legacy_2',
          name: 'Caneta Azul',
          barcode: '',
          price: 2.75,
          category: 'Papelaria',
          stock: 30,
        },
      ],
      sales: [
        {
          id: 'venda_legacy_1',
          timestamp: '2026-11-20T14:32:10.000Z',
          items: [
            {
              productId: 'prod_legacy_1',
              name: 'Café Torrado 500g',
              qty: 2,
              unitPrice: 18.9,
            },
          ],
          paymentMethod: 'Pix',
          subtotal: 37.8,
          discountPercent: 10,
          total: 34.02,
        },
      ],
      theme: 'dark',
    };

    try {
      const statusBefore = await fetch(`${srv.baseUrl}/api/import/localstorage/status`);
      expect(statusBefore.status).toBe(200);
      expect(await statusBefore.json()).toMatchObject({ completed: false });

      const importRes = await fetch(`${srv.baseUrl}/api/import/localstorage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(legacyPayload),
      });
      expect(importRes.status).toBe(201);
      const importJson = (await importRes.json()) as {
        completed: boolean;
        importedProductsCount: number;
        importedSalesCount: number;
      };
      expect(importJson.completed).toBe(true);
      expect(importJson.importedProductsCount).toBe(2);
      expect(importJson.importedSalesCount).toBe(1);

      // Verifica IDs, centavos, ausência de cost_price inventado e ausência de movimentações históricas inventadas
      const prodRes = await fetch(`${srv.baseUrl}/api/products/prod_legacy_1`);
      const { product } = (await prodRes.json()) as {
        product: { id: string; salePriceCents: number; costPriceCents: number | null; stock: number };
      };
      expect(product.id).toBe('prod_legacy_1');
      expect(product.salePriceCents).toBe(1890);
      expect(product.costPriceCents).toBeNull();
      expect(product.stock).toBe(14);

      const saleRes = await fetch(`${srv.baseUrl}/api/sales/venda_legacy_1`);
      const { sale } = (await saleRes.json()) as {
        sale: { id: string; soldAt: string; totalCents: number; subtotalCents: number };
      };
      expect(sale.id).toBe('venda_legacy_1');
      expect(sale.soldAt).toBe('2026-11-20T14:32:10.000Z');
      expect(sale.subtotalCents).toBe(3780);
      expect(sale.totalCents).toBe(3402);

      const movRes = await fetch(`${srv.baseUrl}/api/stock-movements`);
      const { movements } = (await movRes.json()) as { movements: unknown[] };
      expect(movements).toHaveLength(0);

      // Tentativa de importação duplicada deve falhar com 409
      const dupRes = await fetch(`${srv.baseUrl}/api/import/localstorage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(legacyPayload),
      });
      expect(dupRes.status).toBe(409);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('7. Conversão segura de valores monetários para centavos inteiros', () => {
    expect(reaisToCents(18.9)).toBe(1890);
    expect(reaisToCents(19.99)).toBe(1999);
    expect(reaisToCents(0.1 + 0.2)).toBe(30);
    expect(reaisToCents(2.75)).toBe(275);
    expect(centsToReais(1890)).toBe(18.9);
    expect(centsToReais(3402)).toBe(34.02);
    expect(calculateDiscountCents(3780, 10)).toBe(378);
    expect(() => reaisToCents(Number.NaN)).toThrow();
  });

  it('8, 9 e 10. Exportação do backup, validação de restauração e rollback completo em caso de erro', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      // Popula estado inicial válido
      const prodRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_keep',
          name: 'Produto Original',
          barcode: '7890000000001',
          category: 'Geral',
          salePriceCents: 1000,
          stock: 10,
        }),
      });
      expect(prodRes.status).toBe(201);

      // 8. Exportação do backup
      const exportRes = await fetch(`${srv.baseUrl}/api/backup/export`);
      expect(exportRes.status).toBe(200);
      const backup = (await exportRes.json()) as {
        format: string;
        version: number;
        exportedAt: string;
        data: {
          categories: unknown[];
          products: { id: string; name: string }[];
          sales: unknown[];
          saleItems: unknown[];
          payments: unknown[];
          stockMovements: unknown[];
          appSettings: unknown[];
        };
      };
      expect(backup.format).toBe('pdv-pessoal-backup');
      expect(backup.version).toBe(1);
      expect(backup.exportedAt).toBeTruthy();
      expect(backup.data.products).toHaveLength(1);
      expect(backup.data.products[0].id).toBe('prod_keep');

      // 9. Validação de restauração rejeita arquivo inválido e exige confirmação
      const invalidFormatRes = await fetch(`${srv.baseUrl}/api/backup/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'outro', version: 99 }),
      });
      expect(invalidFormatRes.status).toBe(400);

      const noConfirmRes = await fetch(`${srv.baseUrl}/api/backup/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: false, backup }),
      });
      expect(noConfirmRes.status).toBe(400);

      // Quebra integridade referencial no backup e valida rejeição
      const brokenRefBackup = structuredClone(backup);
      brokenRefBackup.data.saleItems.push({
        id: 'broken_item',
        saleId: 'venda_inexistente',
        productId: 'prod_keep',
        productName: 'Teste',
        qty: 1,
        unitPriceCents: 1000,
        lineTotalCents: 1000,
      });
      const brokenValRes = await fetch(`${srv.baseUrl}/api/backup/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(brokenRefBackup),
      });
      expect(brokenValRes.status).toBe(400);

      // 10. Rollback em caso de erro no meio da transação (ex: violação de constraint CHECK/UNIQUE no PostgreSQL após DELETE)
      const failingBackup = structuredClone(backup);
      // Adiciona um segundo produto com o MESMO código de barras para disparar erro 23505 no INSERT após o DELETE
      failingBackup.data.products.push({
        ...(failingBackup.data.products[0] as Record<string, unknown>),
        id: 'prod_duplicate_barcode',
        name: 'Produto Conflito',
      } as unknown as { id: string; name: string });

      await expect(
        restoreDatabaseBackup(ctx, failingBackup as Parameters<typeof restoreDatabaseBackup>[1])
      ).rejects.toThrow();

      // Verifica que o produto original continua intacto (rollback completo!)
      const checkAfterRollback = await fetch(`${srv.baseUrl}/api/products`);
      const listAfter = (await checkAfterRollback.json()) as {
        products: { id: string; name: string }[];
      };
      expect(listAfter.products).toHaveLength(1);
      expect(listAfter.products[0].id).toBe('prod_keep');
      expect(listAfter.products[0].name).toBe('Produto Original');
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('Integridade comercial: bloqueia estoque negativo, duplicidade via idempotencyKey e exclusão/alteração de venda', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const prodRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_int_1',
          name: 'Item Controlado',
          salePriceCents: 500,
          stock: 2,
        }),
      });
      expect(prodRes.status).toBe(201);

      // Tentativa de venda maior que estoque
      const overStockRes = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_int_1', qty: 3 }],
          discountPercent: 0,
          paymentMethod: 'Pix',
        }),
      });
      expect(overStockRes.status).toBe(409);

      // Venda com idempotencyKey não duplica se reenviada
      const key = 'idem_test_123';
      const firstSale = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_int_1', qty: 1 }],
          discountPercent: 0,
          paymentMethod: 'Pix',
          idempotencyKey: key,
        }),
      });
      expect(firstSale.status).toBe(201);
      const firstJson = (await firstSale.json()) as { sale: { id: string }; deduplicated: boolean };
      expect(firstJson.deduplicated).toBe(false);

      const retrySale = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_int_1', qty: 1 }],
          discountPercent: 0,
          paymentMethod: 'Pix',
          idempotencyKey: key,
        }),
      });
      expect(retrySale.status).toBe(200);
      const retryJson = (await retrySale.json()) as { sale: { id: string }; deduplicated: boolean };
      expect(retryJson.deduplicated).toBe(true);
      expect(retryJson.sale.id).toBe(firstJson.sale.id);

      // Estoque deve ter caído apenas 1 unidade (2 -> 1)
      const checkProd = await fetch(`${srv.baseUrl}/api/products/prod_int_1`);
      const checkProdJson = (await checkProd.json()) as { product: { stock: number } };
      expect(checkProdJson.product.stock).toBe(1);

      // Bloqueio de exclusão e alteração de venda finalizada
      const delRes = await fetch(`${srv.baseUrl}/api/sales/${firstJson.sale.id}`, {
        method: 'DELETE',
      });
      expect(delRes.status).toBe(405);

      const putRes = await fetch(`${srv.baseUrl}/api/sales/${firstJson.sale.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totalCents: 0 }),
      });
      expect(putRes.status).toBe(405);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });
});

describe('PDV Pessoal 2.0 — Etapa 02: Gestão Avançada de Produtos e Estoque', () => {
  const tempDirs: string[] = [];

  function makeTempDbDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdv-pglite-stage2-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('11. Cadastro avançado com SKU, descrição, margem em centavos, histórico de preços e proteção de vendas anteriores', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      // Cadastro com custo e preço de venda -> margem = (2000 - 1200)/2000 = 40%
      const createRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_adv_1',
          name: 'Café Gourmet 250g',
          barcode: '7890001112223',
          sku: 'CAF-250-GRM',
          description: 'Torra média especial',
          category: 'Mercearia',
          salePriceCents: 2000,
          costPriceCents: 1200,
          stock: 10,
          minStock: 4,
          unit: 'pct',
        }),
      });
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as {
        product: {
          sku: string;
          description: string;
          profitMarginPercent: number | null;
          grossProfitPerUnitCents: number | null;
          stockStatus: string;
        };
      };
      expect(created.product.sku).toBe('CAF-250-GRM');
      expect(created.product.description).toBe('Torra média especial');
      expect(created.product.grossProfitPerUnitCents).toBe(800);
      expect(created.product.profitMarginPercent).toBe(40);
      expect(created.product.stockStatus).toBe('ok');

      // Produto sem custo não inventa margem
      const noCostRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_no_cost',
          name: 'Água 500ml',
          sku: 'AGU-500',
          category: 'Bebidas',
          salePriceCents: 350,
          stock: 0,
          minStock: 5,
        }),
      });
      expect(noCostRes.status).toBe(201);
      const noCostJson = (await noCostRes.json()) as {
        product: {
          costPriceCents: number | null;
          profitMarginPercent: number | null;
          stockStatus: string;
        };
      };
      expect(noCostJson.product.costPriceCents).toBeNull();
      expect(noCostJson.product.profitMarginPercent).toBeNull();
      expect(noCostJson.product.stockStatus).toBe('out');

      // Realiza uma venda antes de alterar o preço
      const saleBeforeRes = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_adv_1', qty: 2 }],
          discountPercent: 0,
          paymentMethod: 'Pix',
        }),
      });
      expect(saleBeforeRes.status).toBe(201);
      const saleBeforeJson = (await saleBeforeRes.json()) as {
        sale: { id: string; totalCents: number; items: { unitPriceCents: number }[] };
      };
      expect(saleBeforeJson.sale.totalCents).toBe(4000);

      // Altera preço e custo com justificativa
      const updateRes = await fetch(`${srv.baseUrl}/api/products/prod_adv_1`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          salePriceCents: 2500,
          costPriceCents: 1500,
          priceReason: 'Reajuste sazonal de safra',
        }),
      });
      expect(updateRes.status).toBe(200);
      const updatedJson = (await updateRes.json()) as {
        product: { grossProfitPerUnitCents: number; profitMarginPercent: number };
      };
      expect(updatedJson.product.grossProfitPerUnitCents).toBe(1000);
      expect(updatedJson.product.profitMarginPercent).toBe(40);

      // Venda anterior permanece intacta (R$ 20,00 / un., total R$ 40,00)
      const checkOldSale = await fetch(`${srv.baseUrl}/api/sales/${saleBeforeJson.sale.id}`);
      const oldSaleJson = (await checkOldSale.json()) as {
        sale: { totalCents: number; items: { unitPriceCents: number }[] };
      };
      expect(oldSaleJson.sale.totalCents).toBe(4000);
      expect(oldSaleJson.sale.items[0].unitPriceCents).toBe(2000);

      // Histórico de preços registra criação inicial + reajuste
      const priceHistRes = await fetch(`${srv.baseUrl}/api/products/prod_adv_1/price-history`);
      expect(priceHistRes.status).toBe(200);
      const { history } = (await priceHistRes.json()) as {
        history: {
          changeType: string;
          previousSalePriceCents: number | null;
          newSalePriceCents: number;
          reason: string | null;
        }[];
      };
      expect(history).toHaveLength(2);
      expect(history[0].changeType).toBe('price_and_cost');
      expect(history[0].previousSalePriceCents).toBe(2000);
      expect(history[0].newSalePriceCents).toBe(2500);
      expect(history[0].reason).toBe('Reajuste sazonal de safra');

      // Busca por SKU e filtro por situação do estoque
      const searchSku = await fetch(`${srv.baseUrl}/api/products?search=CAF-250`);
      const searchSkuJson = (await searchSku.json()) as { products: { id: string }[] };
      expect(searchSkuJson.products.map((p) => p.id)).toEqual(['prod_adv_1']);

      const filterOut = await fetch(`${srv.baseUrl}/api/products?stockStatus=out`);
      const filterOutJson = (await filterOut.json()) as { products: { id: string }[] };
      expect(filterOutJson.products.map((p) => p.id)).toEqual(['prod_no_cost']);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('12. Movimentações avançadas de estoque, bloqueio de saldo negativo e imutabilidade do histórico', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_stk_1',
          name: 'Biscoito Integral',
          sku: 'BIS-001',
          category: 'Mercearia',
          salePriceCents: 600,
          costPriceCents: 350,
          stock: 10,
          minStock: 5,
          unit: 'pct',
        }),
      });

      // Entrada manual com atualização de custo
      const entryRes = await fetch(`${srv.baseUrl}/api/stock-movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_stk_1',
          movementType: 'entry',
          quantity: 10,
          unitCostCents: 400,
          note: 'Compra lote NF 4012',
        }),
      });
      expect(entryRes.status).toBe(201);
      const entryJson = (await entryRes.json()) as {
        movement: { id: string; previousStock: number; newStock: number; qtyDelta: number };
        product: { stock: number; costPriceCents: number };
      };
      expect(entryJson.movement.previousStock).toBe(10);
      expect(entryJson.movement.newStock).toBe(20);
      expect(entryJson.movement.qtyDelta).toBe(10);
      expect(entryJson.product.stock).toBe(20);
      expect(entryJson.product.costPriceCents).toBe(400);

      // Saída, perda, avaria e ajuste negativo
      const exitRes = await fetch(`${srv.baseUrl}/api/stock-movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_stk_1',
          movementType: 'exit',
          quantity: 4,
          note: 'Consumo interno',
        }),
      });
      expect(exitRes.status).toBe(201);

      const lossRes = await fetch(`${srv.baseUrl}/api/stock-movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_stk_1',
          movementType: 'loss',
          quantity: 2,
          note: 'Validade vencida',
        }),
      });
      expect(lossRes.status).toBe(201);

      const damageRes = await fetch(`${srv.baseUrl}/api/stock-movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_stk_1',
          movementType: 'damage',
          quantity: 1,
          note: 'Embalagem rasgada no transporte',
        }),
      });
      expect(damageRes.status).toBe(201);

      // Inventário físico (saldo atual 13 -> contado 15 => +2)
      const invRes = await fetch(`${srv.baseUrl}/api/stock-movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_stk_1',
          movementType: 'inventory',
          countedStock: 15,
          note: 'Conferência semanal de prateleira',
        }),
      });
      expect(invRes.status).toBe(201);
      const invJson = (await invRes.json()) as {
        movement: { previousStock: number; newStock: number; qtyDelta: number };
      };
      expect(invJson.movement.previousStock).toBe(13);
      expect(invJson.movement.newStock).toBe(15);
      expect(invJson.movement.qtyDelta).toBe(2);

      // Bloqueia estoque negativo em saída/ajuste/perda
      const negativeRes = await fetch(`${srv.baseUrl}/api/stock-movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_stk_1',
          movementType: 'adjustment_out',
          quantity: 99,
          note: 'Tentativa inválida acima do saldo',
        }),
      });
      expect(negativeRes.status).toBe(409);

      // Correção compensatória (reduz 11 unidades -> 15 - 11 = 4, dispara alerta de estoque baixo pois minStock = 5)
      const corrRes = await fetch(`${srv.baseUrl}/api/stock-movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_stk_1',
          movementType: 'correction',
          correctionDirection: 'out',
          quantity: 11,
          referenceId: entryJson.movement.id,
          note: 'Estorno parcial de entrada lançada a maior',
        }),
      });
      expect(corrRes.status).toBe(201);
      const corrJson = (await corrRes.json()) as {
        product: { stock: number; stockStatus: string };
      };
      expect(corrJson.product.stock).toBe(4);
      expect(corrJson.product.stockStatus).toBe('low');

      // Resumo de estoque reflete valor em custo e alerta de estoque baixo
      const sumRes = await fetch(`${srv.baseUrl}/api/products/summary`);
      expect(sumRes.status).toBe(200);
      const { summary } = (await sumRes.json()) as {
        summary: { lowStockCount: number; estimatedInventoryCostCents: number };
      };
      expect(summary.lowStockCount).toBe(1);
      expect(summary.estimatedInventoryCostCents).toBe(1600); // 4 * 400

      // API rejeita edição ou exclusão de movimentação (405)
      const putMovRes = await fetch(
        `${srv.baseUrl}/api/stock-movements/${entryJson.movement.id}`,
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' }
      );
      expect(putMovRes.status).toBe(405);

      const delMovRes = await fetch(
        `${srv.baseUrl}/api/stock-movements/${entryJson.movement.id}`,
        { method: 'DELETE' }
      );
      expect(delMovRes.status).toBe(405);

      // Trigger no PostgreSQL também bloqueia UPDATE/DELETE direto nas tabelas imutáveis
      await expect(
        ctx.client.query(`DELETE FROM stock_movements WHERE id = $1`, [entryJson.movement.id])
      ).rejects.toThrow();

      await expect(
        ctx.client.query(`UPDATE product_price_history SET new_sale_price_cents = 1`)
      ).rejects.toThrow();
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('13. Bloqueio de produto inativo em vendas, proteção contra exclusão física com histórico e persistência após reinício', async () => {
    const dbDir = makeTempDbDir();
    const ctx1 = await createDatabase(dbDir);
    const srv1 = await startTestServer(ctx1);

    try {
      await fetch(`${srv1.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_lock_1',
          name: 'Chá Verde 200ml',
          sku: 'CHA-200',
          category: 'Bebidas',
          salePriceCents: 700,
          costPriceCents: 400,
          stock: 6,
          minStock: 2,
          active: true,
        }),
      });

      // Tentativa de exclusão física com histórico de estoque deve falhar com 409
      const hardDelRes = await fetch(`${srv1.baseUrl}/api/products/prod_lock_1?hard=true`, {
        method: 'DELETE',
      });
      expect(hardDelRes.status).toBe(409);

      // Inativação lógica funciona
      const softArchiveRes = await fetch(`${srv1.baseUrl}/api/products/prod_lock_1`, {
        method: 'DELETE',
      });
      expect(softArchiveRes.status).toBe(200);
      const archiveJson = (await softArchiveRes.json()) as {
        archived: boolean;
        product: { active: boolean };
      };
      expect(archiveJson.archived).toBe(true);
      expect(archiveJson.product.active).toBe(false);

      // Produto inativo não pode ser vendido
      const saleInactiveRes = await fetch(`${srv1.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_lock_1', qty: 1 }],
          discountPercent: 0,
          paymentMethod: 'Dinheiro',
          amountReceivedCents: 1000,
        }),
      });
      expect(saleInactiveRes.status).toBe(400);

      // Registra entrada de estoque para testar persistência + backup com priceHistory
      await fetch(`${srv1.baseUrl}/api/stock-movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_lock_1',
          movementType: 'entry',
          quantity: 4,
          unitCostCents: 450,
          note: 'Reposição antes de reiniciar',
        }),
      });

      // Backup exporta productPriceHistory e campos novos
      const exportRes = await fetch(`${srv1.baseUrl}/api/backup/export`);
      expect(exportRes.status).toBe(200);
      const exported = (await exportRes.json()) as {
        data: { productPriceHistory: unknown[]; products: { sku: string | null }[] };
      };
      expect(exported.data.productPriceHistory.length).toBeGreaterThanOrEqual(2);
      expect(exported.data.products[0].sku).toBe('CHA-200');
    } finally {
      await srv1.close();
      await ctx1.close();
    }

    // Reabre PGLite do mesmo diretório e valida persistência da Etapa 02
    const ctx2 = await createDatabase(dbDir);
    const srv2 = await startTestServer(ctx2);

    try {
      const prodRes = await fetch(`${srv2.baseUrl}/api/products/prod_lock_1`);
      expect(prodRes.status).toBe(200);
      const { product } = (await prodRes.json()) as {
        product: { sku: string; active: boolean; stock: number; costPriceCents: number };
      };
      expect(product.sku).toBe('CHA-200');
      expect(product.active).toBe(false);
      expect(product.stock).toBe(10);
      expect(product.costPriceCents).toBe(450);

      const histRes = await fetch(`${srv2.baseUrl}/api/products/prod_lock_1/price-history`);
      const { history } = (await histRes.json()) as { history: unknown[] };
      expect(history).toHaveLength(2);
    } finally {
      await srv2.close();
      await ctx2.close();
    }
  });
});

describe('PDV Pessoal 2.0 — Etapa 03: Compras, Fornecedores, Contas a Pagar e Devoluções', () => {
  const tempDirs: string[] = [];

  function makeTempDbDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdv-pglite-stage3-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('14. Cadastro, edição, validação de documento único e proteção contra exclusão física de fornecedor com histórico', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      // Cadastro completo
      const supRes = await fetch(`${srv.baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'sup_1',
          name: 'Distribuidora Alimentos Brasil Ltda',
          tradeName: 'Brasil Atacado',
          document: '12.345.678/0001-90',
          phone: '(11) 3000-1000',
          whatsapp: '(11) 99999-1000',
          email: 'vendas@brasilatacado.com.br',
          addressStreet: 'Av. Industrial',
          addressNumber: '500',
          addressCity: 'São Paulo',
          addressState: 'SP',
          addressZip: '01000-000',
          notes: 'Entrega em 48h',
        }),
      });
      expect(supRes.status).toBe(201);
      const { supplier } = (await supRes.json()) as {
        supplier: { id: string; name: string; document: string; active: boolean };
      };
      expect(supplier.id).toBe('sup_1');
      expect(supplier.active).toBe(true);

      // Bloqueia CPF/CNPJ duplicado
      const dupDocRes = await fetch(`${srv.baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Outro Fornecedor',
          document: '12.345.678/0001-90',
        }),
      });
      expect(dupDocRes.status).toBe(409);

      // Edição de fornecedor
      const updRes = await fetch(`${srv.baseUrl}/api/suppliers/sup_1`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tradeName: 'Brasil Atacadista', phone: '(11) 3000-2000' }),
      });
      expect(updRes.status).toBe(200);

      // Cria produto e compra rascunho para vincular histórico
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_sup_1',
          name: 'Arroz Tipo 1 5kg',
          salePriceCents: 2800,
          stock: 5,
        }),
      });

      const purRes = await fetch(`${srv.baseUrl}/api/purchases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierId: 'sup_1',
          documentNumber: 'NF-100',
          paymentMode: 'cash',
          installmentsCount: 1,
          items: [{ productId: 'prod_sup_1', qty: 2, unitCostCents: 1800, discountCents: 0 }],
        }),
      });
      expect(purRes.status).toBe(201);

      // Tentativa de exclusão física com histórico deve falhar com 409
      const hardDelRes = await fetch(`${srv.baseUrl}/api/suppliers/sup_1?hard=true`, {
        method: 'DELETE',
      });
      expect(hardDelRes.status).toBe(409);

      // Consulta detalhe com histórico de compras
      const detailRes = await fetch(`${srv.baseUrl}/api/suppliers/sup_1`);
      expect(detailRes.status).toBe(200);
      const detail = (await detailRes.json()) as {
        supplier: { tradeName: string; purchasesCount: number };
        purchaseHistory: { documentNumber: string; status: string }[];
      };
      expect(detail.supplier.tradeName).toBe('Brasil Atacadista');
      expect(detail.supplier.purchasesCount).toBe(1);
      expect(detail.purchaseHistory[0].documentNumber).toBe('NF-100');
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('15 e 16. Compra em rascunho, recebimento transacional, rollback em falha, prevenção de recebimento duplicado e atualização de estoque/custo', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'sup_rec', name: 'Fornecedor Estoque Ltda' }),
      });

      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_rec_1',
          name: 'Óleo de Soja 900ml',
          salePriceCents: 900,
          costPriceCents: 500,
          stock: 10,
          unit: 'un',
        }),
      });

      // Cria rascunho: 10 un * R$ 6,00 = 6000 - desc item 200 = 5800 subtotal
      // desc geral 300 + frete 500 + outras 100 => total = 6100 cents
      const draftRes = await fetch(`${srv.baseUrl}/api/purchases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'pur_rec_1',
          supplierId: 'sup_rec',
          documentNumber: 'NF-2026-01',
          paymentMode: 'installments',
          installmentsCount: 2,
          firstDueDate: '2026-12-20',
          discountCents: 300,
          freightCents: 500,
          otherExpensesCents: 100,
          items: [
            {
              productId: 'prod_rec_1',
              qty: 10,
              unitCostCents: 600,
              discountCents: 200,
            },
          ],
        }),
      });
      expect(draftRes.status).toBe(201);
      const { purchase: draft } = (await draftRes.json()) as {
        purchase: { status: string; subtotalCents: number; totalCents: number };
      };
      expect(draft.status).toBe('draft');
      expect(draft.subtotalCents).toBe(5800);
      expect(draft.totalCents).toBe(6100);

      // Enquanto rascunho, estoque NÃO deve mudar
      const prodBefore = await fetch(`${srv.baseUrl}/api/products/prod_rec_1`);
      const prodBeforeJson = (await prodBefore.json()) as { product: { stock: number } };
      expect(prodBeforeJson.product.stock).toBe(10);

      // Falha transacional no recebimento (soma das parcelas incorreta) deve fazer rollback total
      const failedReceiveRes = await fetch(`${srv.baseUrl}/api/purchases/pur_rec_1/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          installments: [
            { dueDate: '2026-12-20', amountCents: 3000 },
            { dueDate: '2027-01-20', amountCents: 3000 }, // soma 6000 != 6100
          ],
        }),
      });
      expect(failedReceiveRes.status).toBe(400);

      // Confirma que após o erro a compra continua draft e estoque/movimentações/contas estão intactos
      const afterFailPur = await (await fetch(`${srv.baseUrl}/api/purchases/pur_rec_1`)).json() as {
        purchase: { status: string; payables: unknown[] };
      };
      expect(afterFailPur.purchase.status).toBe('draft');
      expect(afterFailPur.purchase.payables).toHaveLength(0);

      const afterFailProd = await (await fetch(`${srv.baseUrl}/api/products/prod_rec_1`)).json() as {
        product: { stock: number };
      };
      expect(afterFailProd.product.stock).toBe(10);

      // Recebimento válido com idempotencyKey
      const receiveRes = await fetch(`${srv.baseUrl}/api/purchases/pur_rec_1/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'idem_rec_001',
        }),
      });
      expect(receiveRes.status).toBe(200);
      const recJson = (await receiveRes.json()) as {
        deduplicated: boolean;
        purchase: { status: string; payables: { originalAmountCents: number }[] };
      };
      expect(recJson.deduplicated).toBe(false);
      expect(recJson.purchase.status).toBe('received');
      expect(recJson.purchase.payables).toHaveLength(2);
      expect(
        recJson.purchase.payables.reduce((acc, p) => acc + p.originalAmountCents, 0)
      ).toBe(6100);

      // Reenvio com mesma idempotencyKey deduplica sem duplicar estoque ou parcelas
      const dupIdemRes = await fetch(`${srv.baseUrl}/api/purchases/pur_rec_1/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: 'idem_rec_001',
        }),
      });
      expect(dupIdemRes.status).toBe(200);
      const dupIdemJson = (await dupIdemRes.json()) as { deduplicated: boolean };
      expect(dupIdemJson.deduplicated).toBe(true);

      // Novo recebimento sem a mesma idempotencyKey deve ser bloqueado (409)
      const secondReceiveRes = await fetch(`${srv.baseUrl}/api/purchases/pur_rec_1/receive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(secondReceiveRes.status).toBe(409);

      // Estoque subiu 10 -> 20 e custo unitário líquido atualizado para 580 cents (5800 / 10)
      const prodAfter = await (await fetch(`${srv.baseUrl}/api/products/prod_rec_1`)).json() as {
        product: { stock: number; costPriceCents: number };
      };
      expect(prodAfter.product.stock).toBe(20);
      expect(prodAfter.product.costPriceCents).toBe(580);

      // Movimentação de entrada vinculada à compra
      const movRes = await fetch(`${srv.baseUrl}/api/products/prod_rec_1/movements`);
      const { movements } = (await movRes.json()) as {
        movements: { movementType: string; referenceType: string; referenceId: string; qtyDelta: number }[];
      };
      const entryMov = movements.find((m) => m.movementType === 'entry');
      expect(entryMov).toBeTruthy();
      expect(entryMov?.referenceType).toBe('purchase');
      expect(entryMov?.referenceId).toBe('pur_rec_1');
      expect(entryMov?.qtyDelta).toBe(10);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('17. Contas a pagar: parcelamento exato em centavos, baixa parcial/integral, bloqueio de excesso, títulos vencidos e relatório', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'sup_fin', name: 'Fornecedor Financeiro SA' }),
      });

      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_fin_1',
          name: 'Farinha 1kg',
          salePriceCents: 600,
          stock: 0,
        }),
      });

      // Compra de R$ 100,00 (10000 cents) em 3x -> 3334 + 3333 + 3333
      // Primeiro vencimento passado para testar detecção de vencida!
      const purRes = await fetch(`${srv.baseUrl}/api/purchases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'pur_fin_1',
          supplierId: 'sup_fin',
          documentNumber: 'NF-FIN-01',
          paymentMode: 'installments',
          installmentsCount: 3,
          firstDueDate: '2026-01-10',
          receiveNow: true,
          items: [{ productId: 'prod_fin_1', qty: 10, unitCostCents: 1000, discountCents: 0 }],
        }),
      });
      expect(purRes.status).toBe(201);
      const { purchase } = (await purRes.json()) as {
        purchase: {
          payables: {
            id: string;
            originalAmountCents: number;
            effectiveStatus: string;
          }[];
        };
      };
      expect(purchase.payables.map((p) => p.originalAmountCents)).toEqual([3334, 3333, 3333]);
      expect(purchase.payables[0].effectiveStatus).toBe('overdue');

      // Pagamento parcial na 1ª parcela (1000 de 3334)
      const pay1Id = purchase.payables[0].id;
      const partialRes = await fetch(`${srv.baseUrl}/api/payables/${pay1Id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountCents: 1000,
          method: 'Pix',
          note: 'Adiantamento 1a parcela',
        }),
      });
      expect(partialRes.status).toBe(201);
      const partialJson = (await partialRes.json()) as {
        payable: { paidAmountCents: number; remainingAmountCents: number; status: string };
      };
      expect(partialJson.payable.paidAmountCents).toBe(1000);
      expect(partialJson.payable.remainingAmountCents).toBe(2334);
      expect(partialJson.payable.status).toBe('partial');

      // Tentativa de pagamento acima do saldo em aberto deve falhar com 409
      const overPayRes = await fetch(`${srv.baseUrl}/api/payables/${pay1Id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountCents: 2335,
          method: 'Dinheiro',
        }),
      });
      expect(overPayRes.status).toBe(409);

      // Quitação integral do saldo restante (2334)
      const settleRes = await fetch(`${srv.baseUrl}/api/payables/${pay1Id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountCents: 2334,
          method: 'Transferência',
        }),
      });
      expect(settleRes.status).toBe(201);
      const settleJson = (await settleRes.json()) as {
        payable: { status: string; effectiveStatus: string; remainingAmountCents: number; payments: unknown[] };
      };
      expect(settleJson.payable.status).toBe('paid');
      expect(settleJson.payable.effectiveStatus).toBe('paid');
      expect(settleJson.payable.remainingAmountCents).toBe(0);
      expect(settleJson.payable.payments).toHaveLength(2);

      // Pagamento em título já quitado bloqueado com 409
      const alreadyPaidRes = await fetch(`${srv.baseUrl}/api/payables/${pay1Id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountCents: 100, method: 'Pix' }),
      });
      expect(alreadyPaidRes.status).toBe(409);

      // Relatório consolidado de contas a pagar (com referenceDate '2026-02-15': 2ª parcela vencida, 3ª a vencer)
      const sumRes = await fetch(`${srv.baseUrl}/api/payables/summary?referenceDate=2026-02-15`);
      expect(sumRes.status).toBe(200);
      const { summary } = (await sumRes.json()) as {
        summary: {
          totalPaidCents: number;
          totalOpenCents: number;
          totalOverdueCents: number;
          totalPendingNotOverdueCents: number;
          overdueCount: number;
          paidCount: number;
          bySupplier: { supplierId: string; openCents: number }[];
        };
      };
      expect(summary.totalPaidCents).toBe(3334);
      expect(summary.totalOpenCents).toBe(6666);
      expect(summary.totalOverdueCents).toBe(3333);
      expect(summary.totalPendingNotOverdueCents).toBe(3333);
      expect(summary.overdueCount).toBe(1);
      expect(summary.paidCount).toBe(1);
      expect(summary.bySupplier[0].supplierId).toBe('sup_fin');
      expect(summary.bySupplier[0].openCents).toBe(6666);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('18. Devolução parcial e total ao fornecedor, estorno de estoque/contas a pagar e imutabilidade no PostgreSQL', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'sup_ret', name: 'Fornecedor Devolução Ltda' }),
      });

      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_ret_1',
          name: 'Suco Integral 1L',
          salePriceCents: 1400,
          stock: 0,
        }),
      });

      // Compra de 10 un * R$ 8,00 = R$ 80,00 (8000 cents) em 2x de R$ 40,00 (4000 cada)
      const purRes = await fetch(`${srv.baseUrl}/api/purchases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'pur_ret_1',
          supplierId: 'sup_ret',
          documentNumber: 'NF-DEV-01',
          paymentMode: 'installments',
          installmentsCount: 2,
          firstDueDate: '2026-12-30',
          receiveNow: true,
          items: [{ productId: 'prod_ret_1', qty: 10, unitCostCents: 800, discountCents: 0 }],
        }),
      });
      expect(purRes.status).toBe(201);
      const { purchase } = (await purRes.json()) as {
        purchase: { items: { id: string }[] };
      };
      const purchaseItemId = purchase.items[0].id;

      // Devolução parcial de 3 unidades (R$ 24,00 = 2400 cents) -> abate da parcela 2 (4000 -> 1600)
      const ret1Res = await fetch(`${srv.baseUrl}/api/purchases/pur_ret_1/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: 'Garrafas com lacre violado no recebimento',
          items: [{ purchaseItemId, qty: 3 }],
          financialSettlement: 'payable_deduction',
        }),
      });
      expect(ret1Res.status).toBe(201);
      const ret1Json = (await ret1Res.json()) as {
        purchaseReturn: {
          id: string;
          returnType: string;
          totalCents: number;
          financialAppliedCents: number;
          supplierCreditCents: number;
        };
      };
      expect(ret1Json.purchaseReturn.returnType).toBe('partial');
      expect(ret1Json.purchaseReturn.totalCents).toBe(2400);
      expect(ret1Json.purchaseReturn.financialAppliedCents).toBe(2400);
      expect(ret1Json.purchaseReturn.supplierCreditCents).toBe(0);

      // Bloqueia devolução acima do disponível (disponível = 7, tenta devolver 8)
      const overRetRes = await fetch(`${srv.baseUrl}/api/purchases/pur_ret_1/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: 'Tentativa acima do disponível',
          items: [{ purchaseItemId, qty: 8 }],
        }),
      });
      expect(overRetRes.status).toBe(409);

      // Paga integralmente a 1ª parcela (4000 cents) antes de devolver o restante
      const payablesBefore2 = await (
        await fetch(`${srv.baseUrl}/api/payables?purchaseId=pur_ret_1`)
      ).json() as { payables: { id: string; installmentNumber: number }[] };
      const p1 = payablesBefore2.payables.find((p) => p.installmentNumber === 1)!;
      await fetch(`${srv.baseUrl}/api/payables/${p1.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountCents: 4000, method: 'Pix' }),
      });

      // Devolve o restante (7 unidades = R$ 56,00 = 5600 cents) -> abate R$ 16,00 da parcela 2 e gera R$ 40,00 de crédito com fornecedor
      const ret2Res = await fetch(`${srv.baseUrl}/api/purchases/pur_ret_1/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: 'Devolução do saldo restante por lote defeituoso',
          items: [{ purchaseItemId, qty: 7 }],
          financialSettlement: 'payable_deduction',
        }),
      });
      expect(ret2Res.status).toBe(201);
      const ret2Json = (await ret2Res.json()) as {
        purchaseReturn: {
          returnType: string;
          totalCents: number;
          financialAppliedCents: number;
          supplierCreditCents: number;
        };
      };
      expect(ret2Json.purchaseReturn.returnType).toBe('total');
      expect(ret2Json.purchaseReturn.totalCents).toBe(5600);
      expect(ret2Json.purchaseReturn.financialAppliedCents).toBe(1600);
      expect(ret2Json.purchaseReturn.supplierCreditCents).toBe(4000);

      // Estoque deve voltar para 0 (10 - 3 - 7 = 0) com 2 movimentações supplier_return
      const prodAfter = await (await fetch(`${srv.baseUrl}/api/products/prod_ret_1`)).json() as {
        product: { stock: number };
      };
      expect(prodAfter.product.stock).toBe(0);

      const movs = await (await fetch(`${srv.baseUrl}/api/products/prod_ret_1/movements`)).json() as {
        movements: { movementType: string; qtyDelta: number }[];
      };
      expect(movs.movements.filter((m) => m.movementType === 'supplier_return')).toHaveLength(2);

      // Parcelas da compra devem estar ambas quitadas
      const payablesAfter = await (
        await fetch(`${srv.baseUrl}/api/payables?purchaseId=pur_ret_1`)
      ).json() as { payables: { remainingAmountCents: number; effectiveStatus: string }[] };
      expect(payablesAfter.payables.every((p) => p.remainingAmountCents === 0 && p.effectiveStatus === 'paid')).toBe(
        true
      );

      // Triggers no PostgreSQL bloqueiam exclusão/mutação de compras recebidas, devoluções e pagamentos
      await expect(
        ctx.client.query(`DELETE FROM purchases WHERE id = 'pur_ret_1'`)
      ).rejects.toThrow();
      await expect(
        ctx.client.query(`DELETE FROM purchase_returns WHERE id = $1`, [ret1Json.purchaseReturn.id])
      ).rejects.toThrow();
      await expect(
        ctx.client.query(`DELETE FROM payable_payments`)
      ).rejects.toThrow();
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('19. Persistência real após reinício do PGLite e backup/restauração completos da Etapa 03', async () => {
    const dbDir = makeTempDbDir();
    const ctx1 = await createDatabase(dbDir);
    const srv1 = await startTestServer(ctx1);
    let exportedBackup: unknown = null;

    try {
      await fetch(`${srv1.baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'sup_pers', name: 'Fornecedor Persistente' }),
      });

      await fetch(`${srv1.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_pers',
          name: 'Item Persistente',
          salePriceCents: 1500,
          stock: 2,
        }),
      });

      const purRes = await fetch(`${srv1.baseUrl}/api/purchases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'pur_pers',
          supplierId: 'sup_pers',
          documentNumber: 'NF-PERS-01',
          paymentMode: 'cash',
          installmentsCount: 1,
          receiveNow: true,
          items: [{ productId: 'prod_pers', qty: 5, unitCostCents: 900, discountCents: 0 }],
        }),
      });
      expect(purRes.status).toBe(201);

      const exportRes = await fetch(`${srv1.baseUrl}/api/backup/export`);
      expect(exportRes.status).toBe(200);
      exportedBackup = await exportRes.json();

      const valRes = await fetch(`${srv1.baseUrl}/api/backup/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(exportedBackup),
      });
      expect(valRes.status).toBe(200);
      const valJson = (await valRes.json()) as {
        counts: { suppliers: number; purchases: number; purchaseItems: number; accountsPayable: number };
      };
      expect(valJson.counts.suppliers).toBe(1);
      expect(valJson.counts.purchases).toBe(1);
      expect(valJson.counts.purchaseItems).toBe(1);
      expect(valJson.counts.accountsPayable).toBe(1);
    } finally {
      await srv1.close();
      await ctx1.close();
    }

    // Reabre mesmo diretório e confirma persistência real
    const ctx2 = await createDatabase(dbDir);
    const srv2 = await startTestServer(ctx2);
    try {
      const purGet = await fetch(`${srv2.baseUrl}/api/purchases/pur_pers`);
      expect(purGet.status).toBe(200);
      const { purchase } = (await purGet.json()) as {
        purchase: { status: string; totalCents: number; payables: { originalAmountCents: number }[] };
      };
      expect(purchase.status).toBe('received');
      expect(purchase.totalCents).toBe(4500);
      expect(purchase.payables[0].originalAmountCents).toBe(4500);
    } finally {
      await srv2.close();
      await ctx2.close();
    }

    // Restaura backup em um banco limpo para garantir restauração com triggers protegidos
    const ctx3 = await createDatabase(':memory:');
    const srv3 = await startTestServer(ctx3);
    try {
      const restoreRes = await fetch(`${srv3.baseUrl}/api/backup/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, backup: exportedBackup }),
      });
      expect(restoreRes.status).toBe(200);

      const purRestored = await fetch(`${srv3.baseUrl}/api/purchases/pur_pers`);
      expect(purRestored.status).toBe(200);
    } finally {
      await srv3.close();
      await ctx3.close();
    }
  });
});

describe('PDV Pessoal 2.0 — Etapa 04: Caixa, Financeiro e Relatórios Gerenciais', () => {
  const tempDirs: string[] = [];

  function makeTempDbDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdv-etapa04-test-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('20. Abertura de caixa, bloqueio simultâneo (inclusive concorrente) e idempotência', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      // Nenhum caixa aberto inicialmente
      const activeBefore = await fetch(`${srv.baseUrl}/api/cash-sessions/active`);
      expect(activeBefore.status).toBe(200);
      expect(await activeBefore.json()).toEqual({ session: null });

      // Abre caixa 1 com idempotencyKey
      const open1 = await fetch(`${srv.baseUrl}/api/cash-sessions/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openedBy: 'Maria Operadora',
          openingBalanceCents: 15000,
          openingNotes: 'Troco inicial manhã',
          idempotencyKey: 'open_key_1',
        }),
      });
      expect(open1.status).toBe(201);
      const open1Json = (await open1.json()) as {
        deduplicated: boolean;
        session: {
          id: string;
          status: string;
          openingBalanceCents: number;
          expectedCashCents: number;
          openedBy: string;
        };
      };
      expect(open1Json.deduplicated).toBe(false);
      expect(open1Json.session.status).toBe('open');
      expect(open1Json.session.openingBalanceCents).toBe(15000);
      expect(open1Json.session.expectedCashCents).toBe(15000);

      // Reenvio com mesma chave idempotente retorna 200 sem duplicar
      const open1Dup = await fetch(`${srv.baseUrl}/api/cash-sessions/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openedBy: 'Maria Operadora',
          openingBalanceCents: 15000,
          idempotencyKey: 'open_key_1',
        }),
      });
      expect(open1Dup.status).toBe(200);
      const open1DupJson = (await open1Dup.json()) as {
        deduplicated: boolean;
        session: { id: string };
      };
      expect(open1DupJson.deduplicated).toBe(true);
      expect(open1DupJson.session.id).toBe(open1Json.session.id);

      // Tentativa de abrir segunda sessão simultânea retorna 409
      const open2 = await fetch(`${srv.baseUrl}/api/cash-sessions/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openedBy: 'Outro Operador',
          openingBalanceCents: 5000,
        }),
      });
      expect(open2.status).toBe(409);

      // Fecha a primeira sessão e valida abertura concorrente (apenas 1 deve vencer)
      const closeRes = await fetch(
        `${srv.baseUrl}/api/cash-sessions/${open1Json.session.id}/close`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            closedBy: 'Maria Operadora',
            countedCashCents: 15000,
          }),
        }
      );
      expect(closeRes.status).toBe(200);

      const [concA, concB] = await Promise.all([
        fetch(`${srv.baseUrl}/api/cash-sessions/open`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ openedBy: 'Op A', openingBalanceCents: 10000 }),
        }),
        fetch(`${srv.baseUrl}/api/cash-sessions/open`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ openedBy: 'Op B', openingBalanceCents: 10000 }),
        }),
      ]);
      const statuses = [concA.status, concB.status].sort();
      expect(statuses).toEqual([201, 409]);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('21. Movimentações de caixa (suprimento, sangria, despesa vinculada, retirada e ajuste), justificativa e bloqueio de saldo negativo', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const openRes = await fetch(`${srv.baseUrl}/api/cash-sessions/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openedBy: 'João Caixa', openingBalanceCents: 10000 }),
      });
      const { session } = (await openRes.json()) as { session: { id: string } };

      // Sangria sem justificativa/motivo deve falhar (400)
      const badBleed = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'bleed',
          amountCents: 2000,
          description: 'Sangria',
          responsible: 'João Caixa',
        }),
      });
      expect(badBleed.status).toBe(400);

      // Tentativa de sangria maior que o saldo em caixa (10000) deve ser bloqueada (409)
      const overBleed = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'bleed',
          amountCents: 20000,
          description: 'Sangria excessiva',
          responsible: 'João Caixa',
          notes: 'Retirada para cofre',
        }),
      });
      expect(overBleed.status).toBe(409);

      // Suprimento +5000 -> saldo 15000
      const supplyRes = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'supply',
          amountCents: 5000,
          description: 'Reforço de moedas',
          responsible: 'João Caixa',
        }),
      });
      expect(supplyRes.status).toBe(201);

      // Sangria -3000 -> saldo 12000
      const bleedRes = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'bleed',
          amountCents: 3000,
          description: 'Depósito em cofre',
          responsible: 'João Caixa',
          notes: 'Excesso de cédulas no caixa',
        }),
      });
      expect(bleedRes.status).toBe(201);

      // Despesa paga direto no caixa -2500 -> saldo 9500 e cria financial_entry originType='cash_movement'
      const expenseRes = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'expense',
          amountCents: 2500,
          description: 'Compra de material de limpeza',
          responsible: 'João Caixa',
          expenseCategory: 'Limpeza e higiene',
        }),
      });
      expect(expenseRes.status).toBe(201);
      const expenseJson = (await expenseRes.json()) as { movement: { id: string } };

      // Verifica que financial_entries foi criada automaticamente sem duplicidade
      const entriesRes = await fetch(`${srv.baseUrl}/api/financial/entries?entryType=expense`);
      const entriesJson = (await entriesRes.json()) as {
        entries: { originType: string; originId: string; amountCents: number; status: string }[];
      };
      const linkedEntry = entriesJson.entries.find(
        (e) => e.originType === 'cash_movement' && e.originId === expenseJson.movement.id
      );
      expect(linkedEntry).toBeTruthy();
      expect(linkedEntry?.amountCents).toBe(2500);
      expect(linkedEntry?.status).toBe('paid');

      // Retirada -1000 -> saldo 8500
      const withdrawRes = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'withdrawal',
          amountCents: 1000,
          description: 'Retirada do proprietário',
          responsible: 'João Caixa',
          notes: 'Adiantamento semanal',
        }),
      });
      expect(withdrawRes.status).toBe(201);

      // Ajuste positivo +500 -> saldo 9000
      const adjRes = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'adjustment',
          direction: 'in',
          amountCents: 500,
          description: 'Ajuste de conferência de moedas',
          responsible: 'João Caixa',
          notes: 'Diferença apurada na gaveta',
        }),
      });
      expect(adjRes.status).toBe(201);

      // Conferência do saldo esperado atualizado
      const activeJson = (await (await fetch(`${srv.baseUrl}/api/cash-sessions/active`)).json()) as {
        session: {
          expectedCashCents: number;
          suppliesCents: number;
          bleedsCents: number;
          cashExpensesCents: number;
          withdrawalsCents: number;
          adjustmentsCents: number;
        };
      };
      expect(activeJson.session.expectedCashCents).toBe(9000);
      expect(activeJson.session.suppliesCents).toBe(5000);
      expect(activeJson.session.bleedsCents).toBe(3000);
      expect(activeJson.session.cashExpensesCents).toBe(2500);
      expect(activeJson.session.withdrawalsCents).toBe(1000);
      expect(activeJson.session.adjustmentsCents).toBe(500);

      // Movimentação de caixa não pode ser editada ou excluída via API nem SQL
      const putMov = await fetch(
        `${srv.baseUrl}/api/cash-sessions/movements/${expenseJson.movement.id}`,
        { method: 'PUT' }
      );
      expect(putMov.status).toBe(405);
      const delMov = await fetch(
        `${srv.baseUrl}/api/cash-sessions/movements/${expenseJson.movement.id}`,
        { method: 'DELETE' }
      );
      expect(delMov.status).toBe(405);
      await expect(
        ctx.client.query(`DELETE FROM cash_movements WHERE id = $1`, [expenseJson.movement.id])
      ).rejects.toThrow();
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('22. Fechamento de caixa, conferência de pagamentos sem duplicidade, sobra/falta e imutabilidade pós-fechamento', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_cx_1',
          name: 'Café Torrado',
          salePriceCents: 2000,
          costPriceCents: 1100,
          stock: 20,
        }),
      });

      const openRes = await fetch(`${srv.baseUrl}/api/cash-sessions/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openedBy: 'Ana', openingBalanceCents: 10000 }),
      });
      const { session } = (await openRes.json()) as { session: { id: string } };

      // Venda 1: Dinheiro 2 x 2000 = 4000 (com 10% desc => 3600; recebido 5000, troco 1400)
      await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_cx_1', qty: 2 }],
          discountPercent: 10,
          paymentMethod: 'Dinheiro',
          amountReceivedCents: 5000,
        }),
      });

      // Venda 2: Pix 1 x 2000 = 2000
      await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_cx_1', qty: 1 }],
          discountPercent: 0,
          paymentMethod: 'Pix',
        }),
      });

      // Venda 3: Cartão Crédito 2 x 2000 = 4000 (não entra como dinheiro imediato)
      await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_cx_1', qty: 2 }],
          discountPercent: 0,
          paymentMethod: 'Cartão Crédito',
        }),
      });

      // Conferência de pagamentos da sessão: vendido 9600, recebido imediato 5600, pendente crédito 4000
      const recRes = await fetch(
        `${srv.baseUrl}/api/cash-sessions/reconciliation?cashSessionId=${session.id}`
      );
      expect(recRes.status).toBe(200);
      const { reconciliation } = (await recRes.json()) as {
        reconciliation: {
          salesCount: number;
          totalSoldCents: number;
          totalReceivedImmediatelyCents: number;
          totalPendingSettlementCents: number;
        };
      };
      expect(reconciliation.salesCount).toBe(3);
      expect(reconciliation.totalSoldCents).toBe(9600);
      expect(reconciliation.totalReceivedImmediatelyCents).toBe(5600);
      expect(reconciliation.totalPendingSettlementCents).toBe(4000);

      // Fecha caixa com falta de R$ 1,00 (esperado = 10000 + 3600 = 13600, contado = 13500)
      const closeRes = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          closedBy: 'Ana',
          countedCashCents: 13500,
          closingNotes: 'Falta de R$ 1,00 em moedas',
        }),
      });
      expect(closeRes.status).toBe(200);
      const closeJson = (await closeRes.json()) as {
        session: {
          status: string;
          expectedCashCents: number;
          countedCashCents: number;
          differenceCents: number;
          cashSalesCents: number;
          pixSalesCents: number;
          creditSalesCents: number;
        };
      };
      expect(closeJson.session.status).toBe('closed');
      expect(closeJson.session.expectedCashCents).toBe(13600);
      expect(closeJson.session.countedCashCents).toBe(13500);
      expect(closeJson.session.differenceCents).toBe(-100);
      expect(closeJson.session.cashSalesCents).toBe(3600);
      expect(closeJson.session.pixSalesCents).toBe(2000);
      expect(closeJson.session.creditSalesCents).toBe(4000);

      // Imutabilidade: não permite fechar novamente, nem registrar movimentação, nem reabrir/deletar via SQL
      const closeAgain = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ closedBy: 'Ana', countedCashCents: 13600 }),
      });
      expect(closeAgain.status).toBe(409);

      const movClosed = await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'supply',
          amountCents: 1000,
          description: 'Tentativa pós-fechamento',
          responsible: 'Ana',
        }),
      });
      expect(movClosed.status).toBe(409);

      await expect(
        ctx.client.query(`UPDATE cash_sessions SET status = 'open' WHERE id = $1`, [session.id])
      ).rejects.toThrow();
      await expect(
        ctx.client.query(`DELETE FROM cash_sessions WHERE id = $1`, [session.id])
      ).rejects.toThrow();
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('23. Financeiro integrado, Fluxo de Caixa (Regime de Caixa vs Competência) sem duplicidades e filtro por período', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    try {
      // Fornecedor + Produto + Compra paga parcialmente + Crédito de devolução (que não pode contar como saída de caixa)
      await fetch(`${srv.baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'sup_fin_1', name: 'Distribuidora Beta' }),
      });

      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_fin_1',
          name: 'Refrigerante 2L',
          salePriceCents: 1000,
          costPriceCents: 500,
          stock: 5,
        }),
      });

      // Compra recebida de 10 un x 500 = 5000 (parcela 1 a prazo)
      const purRes = await fetch(`${srv.baseUrl}/api/purchases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'pur_fin_1',
          supplierId: 'sup_fin_1',
          documentNumber: 'NF-FIN-01',
          paymentMode: 'installments',
          installmentsCount: 1,
          firstDueDate: todayIso,
          receiveNow: true,
          items: [{ productId: 'prod_fin_1', qty: 10, unitCostCents: 500, discountCents: 0 }],
        }),
      });
      expect(purRes.status).toBe(201);

      const payablesJson = (await (
        await fetch(`${srv.baseUrl}/api/payables?purchaseId=pur_fin_1`)
      ).json()) as { payables: { id: string }[] };
      expect(payablesJson.payables).toHaveLength(1);

      // Paga R$ 30,00 (3000 cents) da conta a pagar
      const payApRes = await fetch(`${srv.baseUrl}/api/payables/${payablesJson.payables[0].id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountCents: 3000, method: 'Pix', paymentDate: todayIso }),
      });
      expect(payApRes.status).toBe(201);

      // Abre caixa com R$ 100,00 (10000 cents) — observação: openingBalance NÃO entra em cash_movements,
      // fazemos uma despesa no caixa de R$ 15,00 (1500 cents) e uma venda no Cartão Crédito de R$ 20,00 e uma no Pix de R$ 40,00
      const openRes = await fetch(`${srv.baseUrl}/api/cash-sessions/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openedBy: 'Operador', openingBalanceCents: 10000 }),
      });
      const { session } = (await openRes.json()) as { session: { id: string } };

      await fetch(`${srv.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'expense',
          amountCents: 1500,
          description: 'Gelo e embalagens',
          responsible: 'Operador',
          expenseCategory: 'Embalagens e insumos',
        }),
      });

      // Venda Pix: 4000 cents (entra imediatamente no caixa)
      await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_fin_1', qty: 4 }],
          discountPercent: 0,
          paymentMethod: 'Pix',
        }),
      });

      // Venda Crédito: 2000 cents (NÃO entra em recebido imediato, mas entra na competência e fica pendente de liquidação)
      await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_fin_1', qty: 2 }],
          discountPercent: 0,
          paymentMethod: 'Cartão Crédito',
        }),
      });

      // Receita avulsa pendente (1200 cents) e Despesa operacional paga (8000 cents) + pendente (2000 cents)
      await fetch(`${srv.baseUrl}/api/financial/entries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryType: 'revenue',
          category: 'Outras receitas',
          description: 'Serviço de entrega a receber',
          amountCents: 1200,
          competenceDate: todayIso,
          status: 'pending',
        }),
      });
      await fetch(`${srv.baseUrl}/api/financial/entries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryType: 'expense',
          category: 'Energia elétrica',
          description: 'Conta de luz',
          amountCents: 8000,
          competenceDate: todayIso,
          settlementDate: todayIso,
          paymentMethod: 'Pix',
          status: 'paid',
        }),
      });
      await fetch(`${srv.baseUrl}/api/financial/entries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryType: 'expense',
          category: 'Internet e telefone',
          description: 'Fatura internet a vencer',
          amountCents: 2000,
          competenceDate: todayIso,
          status: 'pending',
        }),
      });

      // Fluxo de caixa para "today"
      const cfRes = await fetch(
        `${srv.baseUrl}/api/financial/cash-flow?preset=today&referenceDate=${todayIso}`
      );
      expect(cfRes.status).toBe(200);
      const { cashFlow } = (await cfRes.json()) as {
        cashFlow: {
          cashBasis: {
            receivedSalesImmediateCents: number;
            receivedOtherRevenuesCents: number;
            paidOperationalExpensesCents: number;
            paidSuppliersCents: number;
            creditSalesPendingCents: number;
            totalInflowsCents: number;
            totalOutflowsCents: number;
            finalBalanceCents: number;
          };
          accrualBasis: {
            salesRevenuesCents: number;
            otherRevenuesCents: number;
            revenuesCents: number;
            operationalExpensesCents: number;
            pendingOperationalExpensesCents: number;
            openPayablesDueInPeriodCents: number;
          };
        };
      };

      // Regime de Caixa:
      // Entradas imediatas = venda Pix (4000). Crédito (2000) e receita pendente (1200) NÃO entram no caixa!
      expect(cashFlow.cashBasis.receivedSalesImmediateCents).toBe(4000);
      expect(cashFlow.cashBasis.receivedOtherRevenuesCents).toBe(0);
      expect(cashFlow.cashBasis.creditSalesPendingCents).toBe(2000);
      // Despesas pagas = despesa caixa (1500) + conta de luz paga (8000) = 9500 (sem duplicidade!)
      expect(cashFlow.cashBasis.paidOperationalExpensesCents).toBe(9500);
      // Pagamento a fornecedor = 3000
      expect(cashFlow.cashBasis.paidSuppliersCents).toBe(3000);
      expect(cashFlow.cashBasis.totalOutflowsCents).toBe(12500);

      // Regime de Competência:
      // Vendas = 4000 + 2000 = 6000; Outras receitas = 1200; Despesas operacionais = 1500 + 8000 + 2000 = 11500
      expect(cashFlow.accrualBasis.salesRevenuesCents).toBe(6000);
      expect(cashFlow.accrualBasis.otherRevenuesCents).toBe(1200);
      expect(cashFlow.accrualBasis.revenuesCents).toBe(7200);
      expect(cashFlow.accrualBasis.operationalExpensesCents).toBe(11500);
      expect(cashFlow.accrualBasis.pendingOperationalExpensesCents).toBe(2000);
      expect(cashFlow.accrualBasis.openPayablesDueInPeriodCents).toBe(2000);

      // Filtro "yesterday" não deve incluir lançamentos de hoje
      const yesterdayRes = await fetch(
        `${srv.baseUrl}/api/financial/cash-flow?preset=yesterday&referenceDate=${todayIso}`
      );
      const yesterdayJson = (await yesterdayRes.json()) as {
        cashFlow: {
          cashBasis: { totalInflowsCents: number; totalOutflowsCents: number };
          accrualBasis: { revenuesCents: number };
        };
      };
      expect(yesterdayJson.cashFlow.cashBasis.totalInflowsCents).toBe(0);
      expect(yesterdayJson.cashFlow.cashBasis.totalOutflowsCents).toBe(0);
      expect(yesterdayJson.cashFlow.accrualBasis.revenuesCents).toBe(0);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('24. Relatórios gerenciais e DRE Gerencial (CMV real, despesas sem compras automáticas e flag de custo não cadastrado)', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    try {
      // Produto A com custo cadastrado (custo 600, venda 1500)
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_dre_a',
          name: 'Produto Com Custo',
          salePriceCents: 1500,
          costPriceCents: 600,
          stock: 10,
          minStock: 3,
        }),
      });

      // Produto B SEM custo cadastrado (venda 1000, custo null -> não deve inventar custo!)
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_dre_b',
          name: 'Produto Sem Custo',
          salePriceCents: 1000,
          costPriceCents: null,
          stock: 2,
          minStock: 5,
        }),
      });

      // Produto C apenas para compra de estoque recebida de R$ 500,00 — NÃO deve entrar como despesa operacional na DRE!
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_dre_stock',
          name: 'Produto Reposição Estoque',
          salePriceCents: 8000,
          costPriceCents: 5000,
          stock: 0,
          minStock: 0,
        }),
      });

      await fetch(`${srv.baseUrl}/api/suppliers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'sup_dre', name: 'Fornecedor DRE' }),
      });
      await fetch(`${srv.baseUrl}/api/purchases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'pur_dre',
          supplierId: 'sup_dre',
          documentNumber: 'NF-DRE',
          paymentMode: 'cash',
          installmentsCount: 1,
          receiveNow: true,
          items: [{ productId: 'prod_dre_stock', qty: 10, unitCostCents: 5000, discountCents: 0 }],
        }),
      });

      // Venda: 2x Produto A (3000) + 1x Produto B (1000) = 4000 bruto, desconto 10% (400) => líquido 3600
      await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            { productId: 'prod_dre_a', qty: 2 },
            { productId: 'prod_dre_b', qty: 1 },
          ],
          discountPercent: 10,
          paymentMethod: 'Pix',
        }),
      });

      // Despesa operacional de aluguel: R$ 10,00 (1000 cents)
      await fetch(`${srv.baseUrl}/api/financial/entries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryType: 'expense',
          category: 'Aluguel',
          description: 'Aluguel proporcional',
          amountCents: 1000,
          competenceDate: todayIso,
          settlementDate: todayIso,
          status: 'paid',
        }),
      });

      const dreRes = await fetch(
        `${srv.baseUrl}/api/reports/dre?preset=today&referenceDate=${todayIso}`
      );
      expect(dreRes.status).toBe(200);
      const { dre } = (await dreRes.json()) as {
        dre: {
          grossRevenueCents: number;
          discountsCents: number;
          netRevenueCents: number;
          cogsCents: number;
          grossProfitCents: number;
          operatingExpensesCents: number;
          operatingResultCents: number;
          isCogsComplete: boolean;
          uncostedItemsCount: number;
          uncostedUnits: number;
          uncostedProducts: { productName: string }[];
        };
      };

      expect(dre.grossRevenueCents).toBe(4000);
      expect(dre.discountsCents).toBe(400);
      expect(dre.netRevenueCents).toBe(3600);
      // CMV = 2 * 600 = 1200 (Produto B sem custo fica sinalizado como incompleto, sem inventar valor)
      expect(dre.cogsCents).toBe(1200);
      expect(dre.grossProfitCents).toBe(2400);
      // Despesas operacionais = APENAS aluguel (1000); compra de estoque de 50000 NÃO entra!
      expect(dre.operatingExpensesCents).toBe(1000);
      expect(dre.operatingResultCents).toBe(1400);
      expect(dre.isCogsComplete).toBe(false);
      expect(dre.uncostedItemsCount).toBe(1);
      expect(dre.uncostedUnits).toBe(1);
      expect(dre.uncostedProducts[0].productName).toBe('Produto Sem Custo');

      // Relatórios gerenciais consolidados
      const mgmtRes = await fetch(
        `${srv.baseUrl}/api/reports/management?preset=today&referenceDate=${todayIso}`
      );
      expect(mgmtRes.status).toBe(200);
      const { reports } = (await mgmtRes.json()) as {
        reports: {
          salesReport: { salesCount: number; netRevenueCents: number };
          productsReport: {
            totalUnitsSold: number;
            incompleteCostProductsCount: number;
            topSelling: { productId: string; qtySold: number }[];
          };
          stockReport: { lowStockCount: number; unknownCostProductsCount: number };
        };
      };
      expect(reports.salesReport.salesCount).toBe(1);
      expect(reports.salesReport.netRevenueCents).toBe(3600);
      expect(reports.productsReport.totalUnitsSold).toBe(3);
      expect(reports.productsReport.incompleteCostProductsCount).toBe(1);
      expect(reports.productsReport.topSelling[0].productId).toBe('prod_dre_a');
      expect(reports.stockReport.lowStockCount).toBe(1);
      expect(reports.stockReport.unknownCostProductsCount).toBe(1);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('25. Persistência em disco e backup/validação/restauração completos da Etapa 04', async () => {
    const dbDir = makeTempDbDir();
    const ctx1 = await createDatabase(dbDir);
    const srv1 = await startTestServer(ctx1);
    const todayIso = new Date().toISOString().slice(0, 10);
    let exportedBackup: unknown = null;
    let closedSessionId = '';

    try {
      const openRes = await fetch(`${srv1.baseUrl}/api/cash-sessions/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openedBy: 'Lucas', openingBalanceCents: 20000 }),
      });
      const { session } = (await openRes.json()) as { session: { id: string } };
      closedSessionId = session.id;

      await fetch(`${srv1.baseUrl}/api/cash-sessions/${session.id}/movements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType: 'supply',
          amountCents: 5000,
          description: 'Reforço troco',
          responsible: 'Lucas',
        }),
      });

      await fetch(`${srv1.baseUrl}/api/cash-sessions/${session.id}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ closedBy: 'Lucas', countedCashCents: 25000 }),
      });

      await fetch(`${srv1.baseUrl}/api/financial/entries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'fin_bkp_1',
          entryType: 'expense',
          category: 'Aluguel',
          description: 'Aluguel mensal',
          amountCents: 150000,
          competenceDate: todayIso,
          settlementDate: todayIso,
          status: 'paid',
        }),
      });

      const exportRes = await fetch(`${srv1.baseUrl}/api/backup/export`);
      expect(exportRes.status).toBe(200);
      exportedBackup = await exportRes.json();

      const valRes = await fetch(`${srv1.baseUrl}/api/backup/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(exportedBackup),
      });
      expect(valRes.status).toBe(200);
      const valJson = (await valRes.json()) as {
        counts: { cashSessions: number; cashMovements: number; financialEntries: number };
      };
      expect(valJson.counts.cashSessions).toBe(1);
      expect(valJson.counts.cashMovements).toBe(1);
      expect(valJson.counts.financialEntries).toBe(1);
    } finally {
      await srv1.close();
      await ctx1.close();
    }

    // Reabre mesmo diretório em disco
    const ctx2 = await createDatabase(dbDir);
    const srv2 = await startTestServer(ctx2);
    try {
      const sessGet = await fetch(`${srv2.baseUrl}/api/cash-sessions/${closedSessionId}`);
      expect(sessGet.status).toBe(200);
      const { session } = (await sessGet.json()) as {
        session: { status: string; countedCashCents: number; differenceCents: number };
      };
      expect(session.status).toBe('closed');
      expect(session.countedCashCents).toBe(25000);
      expect(session.differenceCents).toBe(0);
    } finally {
      await srv2.close();
      await ctx2.close();
    }

    // Restaura backup em banco limpo com triggers ativos
    const ctx3 = await createDatabase(':memory:');
    const srv3 = await startTestServer(ctx3);
    try {
      const restoreRes = await fetch(`${srv3.baseUrl}/api/backup/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, backup: exportedBackup }),
      });
      expect(restoreRes.status).toBe(200);

      const sessRestored = await fetch(`${srv3.baseUrl}/api/cash-sessions/${closedSessionId}`);
      expect(sessRestored.status).toBe(200);

      const entriesRestored = await fetch(`${srv3.baseUrl}/api/financial/entries`);
      const entriesJson = (await entriesRestored.json()) as { entries: { id: string }[] };
      expect(entriesJson.entries.some((e) => e.id === 'fin_bkp_1')).toBe(true);
    } finally {
      await srv3.close();
      await ctx3.close();
    }
  });
});

describe('PDV Pessoal 2.0 — Etapa 05 Ampliada: Operação Avançada, Automação e Inteligência Comercial', () => {
  const tempDirs: string[] = [];

  function makeTempDbDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdv-etapa05-test-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('26. Operadores, RBAC no backend e logs de auditoria', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const listRes = await fetch(`${srv.baseUrl}/api/operators`);
      expect(listRes.status).toBe(200);
      const { operators } = (await listRes.json()) as {
        operators: { id: string; role: string; maxDiscountPercent: number }[];
      };
      expect(operators.some((o) => o.id === 'op_admin')).toBe(true);
      expect(operators.some((o) => o.id === 'op_cashier')).toBe(true);

      const prodRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_rbac_1',
          name: 'Produto RBAC',
          salePriceCents: 10000,
          costPriceCents: 5000,
          stock: 10,
          category: 'Geral',
        }),
      });
      expect(prodRes.status).toBe(201);

      // Operador caixa (maxDiscountPercent = 10) não pode conceder 25% de desconto
      const blockedSaleRes = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-operator-id': 'op_cashier',
        },
        body: JSON.stringify({
          items: [{ productId: 'prod_rbac_1', qty: 1 }],
          discountPercent: 25,
          paymentMethod: 'Pix',
        }),
      });
      expect(blockedSaleRes.status).toBe(403);

      // Operador caixa não pode alterar configurações comerciais nem criar promoções
      const blockedSettings = await fetch(`${srv.baseUrl}/api/settings/commercial`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-operator-id': 'op_cashier',
        },
        body: JSON.stringify({ storeName: 'Loja Inválida' }),
      });
      expect(blockedSettings.status).toBe(403);

      const blockedPromo = await fetch(`${srv.baseUrl}/api/promotions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-operator-id': 'op_cashier',
        },
        body: JSON.stringify({
          name: 'Promo Sem Permissão',
          promoType: 'percent',
          scope: 'all',
          discountPercent: 5,
        }),
      });
      expect(blockedPromo.status).toBe(403);

      // Criar novo operador customizado e realizar venda dentro do limite permitido
      const createOp = await fetch(`${srv.baseUrl}/api/operators`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'op_sup_test',
          name: 'Supervisor Turno',
          role: 'manager',
          canCancelSale: true,
          canRefundSale: true,
          canOverrideDiscount: true,
          maxDiscountPercent: 30,
          canApproveInventory: true,
          canManagePromotions: true,
          canManageSettings: false,
        }),
      });
      expect(createOp.status).toBe(201);

      const okSale = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-operator-id': 'op_sup_test',
        },
        body: JSON.stringify({
          items: [{ productId: 'prod_rbac_1', qty: 1 }],
          discountPercent: 20,
          paymentMethod: 'Pix',
        }),
      });
      expect(okSale.status).toBe(201);

      // Operador caixa tentando cancelar venda -> 403
      const { sale } = (await okSale.json()) as { sale: { id: string } };
      const blockedCancel = await fetch(`${srv.baseUrl}/api/sales/${sale.id}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-operator-id': 'op_cashier',
        },
        body: JSON.stringify({ reason: 'Tentativa sem permissão' }),
      });
      expect(blockedCancel.status).toBe(403);

      // Operador supervisor cancela a venda e gera registro de auditoria
      const okCancel = await fetch(`${srv.baseUrl}/api/sales/${sale.id}/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-operator-id': 'op_sup_test',
        },
        body: JSON.stringify({ reason: 'Cancelamento autorizado pelo supervisor' }),
      });
      expect(okCancel.status).toBe(200);

      const auditRes = await fetch(`${srv.baseUrl}/api/operators/audit-logs`);
      expect(auditRes.status).toBe(200);
      const { logs } = (await auditRes.json()) as { logs: { action: string }[] };
      expect(logs.some((l) => l.action === 'sale_cancelled')).toBe(true);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('27. Pós-venda: devolução parcial, crédito em loja, troca com diferença e cancelamento protegido', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      // Abrir caixa para validar estornos em dinheiro
      const cashOpen = await fetch(`${srv.baseUrl}/api/cash-sessions/open`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openedBy: 'Admin', openingBalanceCents: 10000 }),
      });
      expect(cashOpen.status).toBe(201);

      await fetch(`${srv.baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'cust_pos_1', name: 'Mariana Souza', creditLimitCents: 50000 }),
      });

      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_pos_a',
          name: 'Camisa Polo',
          salePriceCents: 5000,
          costPriceCents: 2500,
          stock: 10,
        }),
      });
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_pos_b',
          name: 'Jaqueta Jeans',
          salePriceCents: 8000,
          costPriceCents: 4000,
          stock: 5,
        }),
      });

      // Venda 1: 2x Camisa Polo = 10000 cents em Dinheiro
      const sale1Res = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          customerId: 'cust_pos_1',
          items: [{ productId: 'prod_pos_a', qty: 2 }],
          paymentMethod: 'Dinheiro',
          amountReceivedCents: 10000,
        }),
      });
      expect(sale1Res.status).toBe(201);
      const sale1 = ((await sale1Res.json()) as {
        sale: { id: string; items: { id: string }[] };
      }).sale;

      // Devolução parcial (1 unidade = 5000 cents) em dinheiro com reentrada no estoque
      const ret1Res = await fetch(`${srv.baseUrl}/api/sales/${sale1.id}/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          returnType: 'partial',
          reason: 'Tamanho não serviu',
          responsible: 'Admin',
          refundMethod: 'cash',
          restock: true,
          items: [{ saleItemId: sale1.items[0].id, qty: 1, restock: true }],
        }),
      });
      expect(ret1Res.status).toBe(201);
      const ret1Json = (await ret1Res.json()) as {
        saleReturn: { refundAmountCents: number; totalReturnedCents: number };
        sale: { status: string; returnedCents: number };
      };
      expect(ret1Json.saleReturn.refundAmountCents).toBe(5000);
      expect(ret1Json.sale.status).toBe('partially_returned');
      expect(ret1Json.sale.returnedCents).toBe(5000);

      // Tentar devolver mais 2 unidades (restou apenas 1) -> 409
      const overReturn = await fetch(`${srv.baseUrl}/api/sales/${sale1.id}/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          returnType: 'partial',
          reason: 'Excesso',
          responsible: 'Admin',
          refundMethod: 'cash',
          items: [{ saleItemId: sale1.items[0].id, qty: 2 }],
        }),
      });
      expect(overReturn.status).toBe(409);

      // Troca da unidade restante (5000) por Jaqueta Jeans (8000) -> diferença de 3000 em Pix
      const exchRes = await fetch(`${srv.baseUrl}/api/sales/${sale1.id}/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          returnType: 'exchange',
          reason: 'Troca por outro modelo',
          responsible: 'Admin',
          refundMethod: 'none',
          restock: true,
          items: [{ saleItemId: sale1.items[0].id, qty: 1 }],
          exchangeItems: [{ productId: 'prod_pos_b', qty: 1 }],
          exchangePaymentMethod: 'Pix',
        }),
      });
      expect(exchRes.status).toBe(201);
      const exchJson = (await exchRes.json()) as {
        saleReturn: { exchangeSaleId: string | null; exchangeDifferenceCents: number };
        exchangeSale: { totalCents: number } | null;
      };
      expect(exchJson.saleReturn.exchangeSaleId).toBeTruthy();
      expect(exchJson.saleReturn.exchangeDifferenceCents).toBe(3000);
      expect(exchJson.exchangeSale?.totalCents).toBe(8000);

      // Verificar estoque: Camisa Polo voltou para 10 (10 - 2 + 1 + 1); Jaqueta caiu para 4
      const prodARes = await fetch(`${srv.baseUrl}/api/products/prod_pos_a`);
      expect(((await prodARes.json()) as { product: { stock: number } }).product.stock).toBe(10);
      const prodBRes = await fetch(`${srv.baseUrl}/api/products/prod_pos_b`);
      expect(((await prodBRes.json()) as { product: { stock: number } }).product.stock).toBe(4);

      // Conferir caixa aberto: 10000 inicial + 10000 venda - 5000 estorno = 15000 esperado em dinheiro
      const cashCurRes = await fetch(`${srv.baseUrl}/api/cash-sessions/active`);
      expect(cashCurRes.status).toBe(200);
      const cashCur = ((await cashCurRes.json()) as {
        session: { expectedCashCents: number; refundsCents: number };
      }).session;
      expect(cashCur.refundsCents).toBe(5000);
      expect(cashCur.expectedCashCents).toBe(15000);

      // Venda 2 para testar cancelamento e devolução em crédito do cliente
      const sale2Res = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          customerId: 'cust_pos_1',
          items: [{ productId: 'prod_pos_a', qty: 1 }],
          paymentMethod: 'Pix',
        }),
      });
      const sale2Id = ((await sale2Res.json()) as { sale: { id: string } }).sale.id;

      const cancelRes = await fetch(`${srv.baseUrl}/api/sales/${sale2Id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          reason: 'Desistência imediata do cliente',
          refundMethod: 'store_credit',
          restock: true,
        }),
      });
      expect(cancelRes.status).toBe(200);
      const cancelJson = (await cancelRes.json()) as { sale: { status: string } };
      expect(cancelJson.sale.status).toBe('cancelled');

      // Cancelamento duplicado -> 409
      const dupCancel = await fetch(`${srv.baseUrl}/api/sales/${sale2Id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({ reason: 'Duplicado' }),
      });
      expect(dupCancel.status).toBe(409);

      // Crédito do cliente deve ter subido para 5000 cents
      const custGet = await fetch(`${srv.baseUrl}/api/customers/cust_pos_1`);
      const custJson = (await custGet.json()) as { customer: { storeCreditCents: number } };
      expect(custJson.customer.storeCreditCents).toBe(5000);

      // DELETE físico em /api/sales/:id continua bloqueado (405)
      const delSale = await fetch(`${srv.baseUrl}/api/sales/${sale2Id}`, { method: 'DELETE' });
      expect(delSale.status).toBe(405);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('28. Motor de promoções: tipos, vigência, conflitos, limite de uso e registro na venda', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_promo_1',
          name: 'Refrigerante Lata',
          category: 'Bebidas',
          salePriceCents: 600,
          stock: 50,
        }),
      });
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_promo_2',
          name: 'Salgado Assado',
          category: 'Lanches',
          salePriceCents: 1000,
          stock: 50,
        }),
      });

      // Promoção 1: Leve 3 Pague 2 no Refrigerante (combinable=false, prioridade 10, limite de 1 uso)
      const p1 = await fetch(`${srv.baseUrl}/api/promotions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          id: 'promo_bxgy',
          name: 'Leve 3 Pague 2 Refri',
          promoType: 'buy_x_get_y',
          scope: 'product',
          productId: 'prod_promo_1',
          buyQty: 2,
          getQty: 1,
          priority: 10,
          combinable: false,
          usageLimit: 1,
        }),
      });
      expect(p1.status).toBe(201);

      // Promoção 2: Desconto progressivo em Lanches (3+ un = 20%)
      const p2 = await fetch(`${srv.baseUrl}/api/promotions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          id: 'promo_prog',
          name: 'Combo Lanches Progressivo',
          promoType: 'progressive_qty',
          scope: 'category',
          categoryName: 'Lanches',
          progressiveTiers: [
            { minQty: 2, discountPercent: 10 },
            { minQty: 3, discountPercent: 20 },
          ],
          priority: 20,
          combinable: true,
        }),
      });
      expect(p2.status).toBe(201);

      // Avaliação prévia com 3 Refris (1800 -> 1 grátis = 600 desc) + 3 Salgados (3000 -> 20% = 600 desc)
      const evalRes = await fetch(`${srv.baseUrl}/api/promotions/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            { productId: 'prod_promo_1', qty: 3 },
            { productId: 'prod_promo_2', qty: 3 },
          ],
          manualDiscountPercent: 0,
        }),
      });
      expect(evalRes.status).toBe(200);
      const { evaluation } = (await evalRes.json()) as {
        evaluation: {
          subtotalCents: number;
          promotionDiscountCents: number;
          totalCents: number;
        };
      };
      expect(evaluation.subtotalCents).toBe(4800);
      expect(evaluation.promotionDiscountCents).toBe(1200);
      expect(evaluation.totalCents).toBe(3600);

      // Finalizar venda consumindo o usageLimit=1 da promo_bxgy
      const saleRes = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [
            { productId: 'prod_promo_1', qty: 3 },
            { productId: 'prod_promo_2', qty: 3 },
          ],
          paymentMethod: 'Pix',
          applyPromotions: true,
        }),
      });
      expect(saleRes.status).toBe(201);
      const saleJson = (await saleRes.json()) as {
        sale: { totalCents: number; discountCents: number };
      };
      expect(saleJson.sale.discountCents).toBe(1200);
      expect(saleJson.sale.totalCents).toBe(3600);

      // Segunda avaliação: promo_bxgy atingiu usageLimit=1, portanto não aplica mais!
      const eval2Res = await fetch(`${srv.baseUrl}/api/promotions/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_promo_1', qty: 3 }],
          manualDiscountPercent: 0,
        }),
      });
      const eval2 = ((await eval2Res.json()) as {
        evaluation: { promotionDiscountCents: number };
      }).evaluation;
      expect(eval2.promotionDiscountCents).toBe(0);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('29. Kits e combos: estoque virtual, baixa atômica de componentes e devolução restaurando componentes', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'comp_caf_1',
          name: 'Café 250g',
          salePriceCents: 1500,
          costPriceCents: 800,
          stock: 6,
        }),
      });
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'comp_xic_1',
          name: 'Xícara Porcelana',
          salePriceCents: 2000,
          costPriceCents: 1000,
          stock: 4,
        }),
      });

      // Kit usa 2 Cafés + 1 Xícara => estoque virtual = min(floor(6/2), floor(4/1)) = 3
      const kitRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'kit_manha_1',
          name: 'Kit Café da Manhã',
          salePriceCents: 4500,
          isKit: true,
          kitComponents: [
            { componentProductId: 'comp_caf_1', qty: 2 },
            { componentProductId: 'comp_xic_1', qty: 1 },
          ],
        }),
      });
      expect(kitRes.status).toBe(201);
      const { product: kit } = (await kitRes.json()) as {
        product: { stock: number; costPriceCents: number; isKit: boolean };
      };
      expect(kit.isKit).toBe(true);
      expect(kit.stock).toBe(3);
      expect(kit.costPriceCents).toBe(2600); // 2*800 + 1*1000

      // Tentar vender 4 kits (exige 8 cafés, só há 6) -> 409 sem alterar nada
      const overKitSale = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [{ productId: 'kit_manha_1', qty: 4 }],
          paymentMethod: 'Pix',
        }),
      });
      expect(overKitSale.status).toBe(409);

      // Vender 2 kits -> baixa 4 cafés (fica 2) e 2 xícaras (fica 2) -> kit fica com estoque virtual 1
      const okKitSale = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [{ productId: 'kit_manha_1', qty: 2 }],
          paymentMethod: 'Pix',
        }),
      });
      expect(okKitSale.status).toBe(201);
      const { sale } = (await okKitSale.json()) as {
        sale: { id: string; items: { id: string }[] };
      };

      const cafAfter = await fetch(`${srv.baseUrl}/api/products/comp_caf_1`);
      expect(((await cafAfter.json()) as { product: { stock: number } }).product.stock).toBe(2);
      const xicAfter = await fetch(`${srv.baseUrl}/api/products/comp_xic_1`);
      expect(((await xicAfter.json()) as { product: { stock: number } }).product.stock).toBe(2);
      const kitAfter = await fetch(`${srv.baseUrl}/api/products/kit_manha_1`);
      expect(((await kitAfter.json()) as { product: { stock: number } }).product.stock).toBe(1);

      // Devolver 1 kit -> devolve 2 cafés e 1 xícara ao estoque
      const retKit = await fetch(`${srv.baseUrl}/api/sales/${sale.id}/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          returnType: 'partial',
          reason: 'Devolução parcial kit',
          responsible: 'Admin',
          refundMethod: 'pix',
          restock: true,
          items: [{ saleItemId: sale.items[0].id, qty: 1 }],
        }),
      });
      expect(retKit.status).toBe(201);

      const cafRestocked = await fetch(`${srv.baseUrl}/api/products/comp_caf_1`);
      expect(((await cafRestocked.json()) as { product: { stock: number } }).product.stock).toBe(4);
      const xicRestocked = await fetch(`${srv.baseUrl}/api/products/comp_xic_1`);
      expect(((await xicRestocked.json()) as { product: { stock: number } }).product.stock).toBe(3);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('30. Gerador automático de código EAN-13 válido e SKU único sem colisão', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const gen1 = await fetch(`${srv.baseUrl}/api/products/generate-barcode`, { method: 'POST' });
      expect(gen1.status).toBe(200);
      const g1 = (await gen1.json()) as { barcode: string; suggestedSku: string };
      expect(g1.barcode).toMatch(/^\d{13}$/);
      expect(g1.suggestedSku.length).toBeGreaterThan(2);

      // Validar dígito verificador EAN-13
      const digits = g1.barcode.split('').map(Number);
      let sum = 0;
      for (let i = 0; i < 12; i++) {
        sum += digits[i] * (i % 2 === 0 ? 1 : 3);
      }
      const checkDigit = (10 - (sum % 10)) % 10;
      expect(digits[12]).toBe(checkDigit);

      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Produto EAN',
          barcode: g1.barcode,
          sku: g1.suggestedSku,
          salePriceCents: 1000,
          stock: 1,
        }),
      });

      const gen2 = await fetch(`${srv.baseUrl}/api/products/generate-barcode`, { method: 'POST' });
      const g2 = (await gen2.json()) as { barcode: string; suggestedSku: string };
      expect(g2.barcode).not.toBe(g1.barcode);
      expect(g2.suggestedSku).not.toBe(g1.suggestedSku);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('31. Inventário físico e contagem com delta concorrente, justificativa obrigatória e imutabilidade', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_inv_1',
          name: 'Arroz 5kg',
          category: 'Mercearia',
          salePriceCents: 2800,
          stock: 20,
        }),
      });

      // Abre inventário por categoria Mercearia (snapshot = 20)
      const createInv = await fetch(`${srv.baseUrl}/api/inventories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Contagem Mercearia',
          scope: 'category',
          categoryFilter: 'Mercearia',
          openedBy: 'Supervisor',
        }),
      });
      expect(createInv.status).toBe(201);
      const { inventoryCount } = (await createInv.json()) as {
        inventoryCount: { id: string; items: { productId: string; snapshotStock: number }[] };
      };
      expect(inventoryCount.items[0].snapshotStock).toBe(20);

      // Enquanto contagem está aberta, vende 2 unidades (estoque vai a 18 => concurrentDelta = -2)
      const saleDuringInv = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [{ productId: 'prod_inv_1', qty: 2 }],
          paymentMethod: 'Pix',
        }),
      });
      expect(saleDuringInv.status).toBe(201);

      // Registra contagem física = 16 SEM justificativa (referência atual é 18 => divergência -2)
      await fetch(`${srv.baseUrl}/api/inventories/${inventoryCount.id}/items`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_inv_1', countedStock: 16 }],
        }),
      });

      // Tentar aprovar sem justificativa -> 400
      const noReasonApprove = await fetch(
        `${srv.baseUrl}/api/inventories/${inventoryCount.id}/approve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
          body: JSON.stringify({ approvedBy: 'Admin' }),
        }
      );
      expect(noReasonApprove.status).toBe(400);

      // Adiciona justificativa
      await fetch(`${srv.baseUrl}/api/inventories/${inventoryCount.id}/items`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_inv_1', countedStock: 16, reason: 'Pacotes avariados' }],
        }),
      });

      // Operador caixa tentando aprovar -> 403
      const cashierApprove = await fetch(
        `${srv.baseUrl}/api/inventories/${inventoryCount.id}/approve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_cashier' },
          body: JSON.stringify({ approvedBy: 'Caixa' }),
        }
      );
      expect(cashierApprove.status).toBe(403);

      // Admin aprova -> 200 e ajusta estoque para 16
      const okApprove = await fetch(
        `${srv.baseUrl}/api/inventories/${inventoryCount.id}/approve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
          body: JSON.stringify({ approvedBy: 'Admin' }),
        }
      );
      expect(okApprove.status).toBe(200);

      const prodAfter = await fetch(`${srv.baseUrl}/api/products/prod_inv_1`);
      expect(((await prodAfter.json()) as { product: { stock: number } }).product.stock).toBe(16);

      // Trigger de imutabilidade no banco impede alteração posterior do inventário aprovado
      await expect(
        ctx.client.query(
          `UPDATE inventory_counts SET title = 'Adulterado' WHERE id = $1`,
          [inventoryCount.id]
        )
      ).rejects.toThrow(/imut[aá]vel/i);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('32. Controle de lotes e validade opcional com alertas e baixa FIFO na venda', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const today = new Date();
      const yesterdayIso = new Date(today.getTime() - 86400000).toISOString().slice(0, 10);
      const plus5Iso = new Date(today.getTime() + 5 * 86400000).toISOString().slice(0, 10);
      const plus60Iso = new Date(today.getTime() + 60 * 86400000).toISOString().slice(0, 10);

      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_lote_1',
          name: 'Iogurte Natural',
          salePriceCents: 650,
          stock: 15,
          trackBatches: true,
        }),
      });

      // Lote vencido (qty 2)
      await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_lote_1',
          batchNumber: 'LOT-VENC',
          qty: 2,
          expiryDate: yesterdayIso,
        }),
      });

      // Lote vencendo em breve (qty 4) — deve ser consumido primeiro no FIFO
      const bSoonRes = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_lote_1',
          batchNumber: 'LOT-FIFO-1',
          qty: 4,
          expiryDate: plus5Iso,
        }),
      });
      const bSoonId = ((await bSoonRes.json()) as { batch: { id: string } }).batch.id;

      // Lote distante (qty 6)
      const bFarRes = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_lote_1',
          batchNumber: 'LOT-FIFO-2',
          qty: 6,
          expiryDate: plus60Iso,
        }),
      });
      const bFarId = ((await bFarRes.json()) as { batch: { id: string } }).batch.id;

      const sumRes = await fetch(`${srv.baseUrl}/api/batches/summary`);
      const { summary } = (await sumRes.json()) as {
        summary: { expiredCount: number; expiringSoonCount: number };
      };
      expect(summary.expiredCount).toBe(1);
      expect(summary.expiringSoonCount).toBe(1);

      // Venda de 5 unidades deve zerar LOT-VENC? Não, FIFO consome lotes em ordem de validade:
      // 2 de LOT-VENC + 3 de LOT-FIFO-1 = 5 (ou lotes ativos não vencidos conforme ordem)
      // Vamos conferir que as 5 unidades foram abatidas dos lotes pela menor data de validade
      const saleRes = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [{ productId: 'prod_lote_1', qty: 7 }],
          paymentMethod: 'Pix',
        }),
      });
      expect(saleRes.status).toBe(201);

      const batchesRes = await fetch(`${srv.baseUrl}/api/batches?productId=prod_lote_1`);
      const { batches } = (await batchesRes.json()) as {
        batches: { id: string; batchNumber: string; qty: number }[];
      };
      const remainingTotal = batches.reduce((acc, b) => acc + b.qty, 0);
      expect(remainingTotal).toBe(5); // 2 (vencido protegido) + 4 + 6 - 7 = 5
      expect(batches.find((b) => b.batchNumber === 'LOT-VENC')?.qty).toBe(2);
      expect(batches.find((b) => b.id === bSoonId)?.qty).toBe(0);
      expect(batches.find((b) => b.id === bFarId)?.qty).toBe(3);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('33. Clientes, limite de crédito, crediário parcelado, quitação e crédito em loja', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_cli_1',
          name: 'Liquidificador',
          salePriceCents: 15000,
          stock: 10,
        }),
      });

      const custRes = await fetch(`${srv.baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'cust_cred_1',
          name: 'Carlos Pereira',
          document: '52998224725',
          creditLimitCents: 20000,
        }),
      });
      expect(custRes.status).toBe(201);

      // Tentar comprar 2x (30000 > limite 20000) no Crediário -> 409
      const overLimit = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          customerId: 'cust_cred_1',
          items: [{ productId: 'prod_cli_1', qty: 2 }],
          paymentMethod: 'Crediário',
          creditInstallmentsCount: 2,
        }),
      });
      expect(overLimit.status).toBe(409);

      // Comprar 1x (15000 <= 20000) em 3x no Crediário -> cria 3 parcelas de 5000
      const okCredSale = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          customerId: 'cust_cred_1',
          items: [{ productId: 'prod_cli_1', qty: 1 }],
          paymentMethod: 'Crediário',
          creditInstallmentsCount: 3,
          creditFirstDueDate: '2026-12-30',
        }),
      });
      expect(okCredSale.status).toBe(201);

      const recRes = await fetch(`${srv.baseUrl}/api/customers/receivables/list?customerId=cust_cred_1`);
      const { receivables } = (await recRes.json()) as {
        receivables: { id: string; originalAmountCents: number; status: string }[];
      };
      expect(receivables.length).toBe(3);
      expect(receivables.every((r) => r.originalAmountCents === 5000)).toBe(true);

      // Quitar 1ª parcela
      const payRec = await fetch(
        `${srv.baseUrl}/api/customers/receivables/${receivables[0].id}/payments`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amountCents: 5000, method: 'Pix', note: 'Parcela 1' }),
        }
      );
      expect(payRec.status).toBe(201);
      const payJson = (await payRec.json()) as { receivable: { status: string } };
      expect(payJson.receivable.status).toBe('paid');

      // Adicionar crédito manual em loja (20000) e pagar uma venda com Crédito Cliente
      await fetch(`${srv.baseUrl}/api/customers/cust_cred_1/credit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          entryType: 'credit',
          amountCents: 20000,
          note: 'Adiantamento cliente',
        }),
      });

      const storeCreditSale = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          customerId: 'cust_cred_1',
          items: [{ productId: 'prod_cli_1', qty: 1 }],
          paymentMethod: 'Crédito Cliente',
        }),
      });
      expect(storeCreditSale.status).toBe(201);

      const custDetailRes = await fetch(`${srv.baseUrl}/api/customers/cust_cred_1`);
      const custDetail = (await custDetailRes.json()) as {
        customer: { storeCreditCents: number; openReceivablesCents: number };
      };
      expect(custDetail.customer.storeCreditCents).toBe(5000);
      expect(custDetail.customer.openReceivablesCents).toBe(10000);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('34. CSV: exportação sanitizada anti-fórmula, preview linha a linha e confirmação explícita de sobrescrita', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '=CMD("calc")',
          sku: 'SKU-CSV-1',
          salePriceCents: 1990,
          costPriceCents: 1000,
          stock: 5,
        }),
      });

      const expRes = await fetch(`${srv.baseUrl}/api/csv/export/products`);
      expect(expRes.status).toBe(200);
      const { csv } = (await expRes.json()) as { csv: string };
      // Proteção contra formula injection: inicia com aspa simples
      expect(csv).toContain("'=CMD");

      const importCsvText = [
        'nome;sku;codigo_barras;categoria;unidade;preco_custo;preco_venda;estoque;estoque_minimo;ativo;descricao',
        'Produto Atualizado CSV;SKU-CSV-1;;Geral;un;12.00;25.00;8;2;sim;Atualizado',
        'Produto Novo CSV;SKU-CSV-2;;Geral;un;5.00;12.50;15;3;sim;Novo',
        ';SKU-INV;;Geral;un;5.00;0;5;0;sim;Linha invalida',
      ].join('\n');

      const prevRes = await fetch(`${srv.baseUrl}/api/csv/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity: 'products', csvText: importCsvText }),
      });
      expect(prevRes.status).toBe(200);
      const { preview } = (await prevRes.json()) as {
        preview: {
          validRows: number;
          errors: unknown[];
          updateCount: number;
          createCount: number;
          overwriteRequired: boolean;
        };
      };
      expect(preview.validRows).toBe(2);
      expect(preview.errors.length).toBe(1);
      expect(preview.updateCount).toBe(1);
      expect(preview.createCount).toBe(1);
      expect(preview.overwriteRequired).toBe(true);

      // Importação sem confirmOverwrite quando há atualização -> 409
      const validCsvOnly = [
        'nome;sku;codigo_barras;categoria;unidade;preco_custo;preco_venda;estoque;estoque_minimo;ativo;descricao',
        'Produto Atualizado CSV;SKU-CSV-1;;Geral;un;12.00;25.00;8;2;sim;Atualizado',
        'Produto Novo CSV;SKU-CSV-2;;Geral;un;5.00;12.50;15;3;sim;Novo',
      ].join('\n');

      const blockedImp = await fetch(`${srv.baseUrl}/api/csv/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: 'products',
          csvText: validCsvOnly,
          confirmOverwrite: false,
        }),
      });
      expect(blockedImp.status).toBe(409);

      // Com confirmOverwrite: true -> sucesso sem duplicar SKU-CSV-1
      const okImp = await fetch(`${srv.baseUrl}/api/csv/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: 'products',
          csvText: validCsvOnly,
          confirmOverwrite: true,
        }),
      });
      expect(okImp.status).toBe(200);

      const listProds = await fetch(`${srv.baseUrl}/api/products?status=all`);
      const { products: allProds } = (await listProds.json()) as {
        products: { sku: string; salePriceCents: number }[];
      };
      expect(allProds.filter((p) => p.sku === 'SKU-CSV-1').length).toBe(1);
      expect(allProds.find((p) => p.sku === 'SKU-CSV-1')?.salePriceCents).toBe(2500);
      expect(allProds.some((p) => p.sku === 'SKU-CSV-2')).toBe(true);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('35. Configurações comerciais e central de notificações internas deduplicadas', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const saveSettings = await fetch(`${srv.baseUrl}/api/settings/commercial`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          storeName: 'Mercado Central Silva',
          document: '12.345.678/0001-99',
          defaultPrintFormat: 'a4',
          expiryAlertDays: 45,
          dailySalesGoalCents: 250000,
          monthlySalesGoalCents: 5000000,
        }),
      });
      expect(saveSettings.status).toBe(200);

      const getSettings = await fetch(`${srv.baseUrl}/api/settings/commercial`);
      const { settings } = (await getSettings.json()) as {
        settings: { storeName: string; expiryAlertDays: number; dailySalesGoalCents: number };
      };
      expect(settings.storeName).toBe('Mercado Central Silva');
      expect(settings.expiryAlertDays).toBe(45);
      expect(settings.dailySalesGoalCents).toBe(250000);

      // Criar produto com estoque baixo para disparar notificação
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_notif_1',
          name: 'Açúcar 1kg',
          salePriceCents: 500,
          stock: 1,
          minStock: 5,
        }),
      });

      const sync1 = await fetch(`${srv.baseUrl}/api/notifications/sync`, { method: 'POST' });
      expect(sync1.status).toBe(200);
      const s1 = (await sync1.json()) as {
        notifications: { id: string; eventKey: string; category: string; isRead: boolean }[];
        unreadCount: number;
      };
      const lowNotifs = s1.notifications.filter((n) => n.category === 'low_stock');
      expect(lowNotifs.length).toBeGreaterThanOrEqual(1);

      // Segundo sync não deve duplicar o mesmo eventKey
      const sync2 = await fetch(`${srv.baseUrl}/api/notifications/sync`, { method: 'POST' });
      const s2 = (await sync2.json()) as {
        notifications: { id: string; eventKey: string }[];
      };
      const matchingKey = s2.notifications.filter(
        (n) => n.eventKey === lowNotifs[0].eventKey
      );
      expect(matchingKey.length).toBe(1);

      // Marcar como lida e dispensar
      const readRes = await fetch(`${srv.baseUrl}/api/notifications/${lowNotifs[0].id}/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead: true }),
      });
      expect(readRes.status).toBe(200);

      const dismissRes = await fetch(
        `${srv.baseUrl}/api/notifications/${lowNotifs[0].id}/dismiss`,
        { method: 'POST' }
      );
      expect(dismissRes.status).toBe(200);

      const listAfter = await fetch(`${srv.baseUrl}/api/notifications`);
      const afterJson = (await listAfter.json()) as {
        notifications: { id: string }[];
      };
      expect(afterJson.notifications.some((n) => n.id === lowNotifs[0].id)).toBe(false);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('36. Persistência em disco e backup/restauração completos da Etapa 05', async () => {
    const dbDir = makeTempDbDir();
    const ctx1 = await createDatabase(dbDir);
    const srv1 = await startTestServer(ctx1);
    let exportedBackup: unknown = null;

    try {
      await fetch(`${srv1.baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'cust_bkp_5',
          name: 'Cliente Backup 5',
          creditLimitCents: 10000,
        }),
      });
      await fetch(`${srv1.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_bkp_5',
          name: 'Produto Backup 5',
          salePriceCents: 3000,
          stock: 10,
          trackBatches: true,
        }),
      });
      await fetch(`${srv1.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: 'prod_bkp_5',
          batchNumber: 'BKP-L1',
          qty: 5,
          expiryDate: '2027-06-30',
        }),
      });
      await fetch(`${srv1.baseUrl}/api/promotions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          id: 'promo_bkp_5',
          name: 'Promo Backup 5',
          promoType: 'percent',
          scope: 'all',
          discountPercent: 10,
        }),
      });

      const expRes = await fetch(`${srv1.baseUrl}/api/backup/export`);
      expect(expRes.status).toBe(200);
      exportedBackup = await expRes.json();

      const valRes = await fetch(`${srv1.baseUrl}/api/backup/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(exportedBackup),
      });
      expect(valRes.status).toBe(200);
      const valJson = (await valRes.json()) as {
        counts: {
          operators: number;
          customers: number;
          promotions: number;
          productBatches: number;
        };
      };
      expect(valJson.counts.operators).toBeGreaterThanOrEqual(2);
      expect(valJson.counts.customers).toBe(1);
      expect(valJson.counts.promotions).toBe(1);
      expect(valJson.counts.productBatches).toBe(1);
    } finally {
      await srv1.close();
      await ctx1.close();
    }

    // Reabre mesmo diretório em disco
    const ctx2 = await createDatabase(dbDir);
    const srv2 = await startTestServer(ctx2);
    try {
      const custRes = await fetch(`${srv2.baseUrl}/api/customers/cust_bkp_5`);
      expect(custRes.status).toBe(200);
      const promoRes = await fetch(`${srv2.baseUrl}/api/promotions/promo_bkp_5`);
      expect(promoRes.status).toBe(200);
    } finally {
      await srv2.close();
      await ctx2.close();
    }

    // Restaura em banco novo com triggers ativos
    const ctx3 = await createDatabase(':memory:');
    const srv3 = await startTestServer(ctx3);
    try {
      const resRestore = await fetch(`${srv3.baseUrl}/api/backup/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, backup: exportedBackup }),
      });
      expect(resRestore.status).toBe(200);

      const custRestored = await fetch(`${srv3.baseUrl}/api/customers/cust_bkp_5`);
      expect(custRestored.status).toBe(200);
      const batchesRestored = await fetch(`${srv3.baseUrl}/api/batches?productId=prod_bkp_5`);
      const bJson = (await batchesRestored.json()) as { batches: { batchNumber: string }[] };
      expect(bJson.batches.some((b) => b.batchNumber === 'BKP-L1')).toBe(true);
    } finally {
      await srv3.close();
      await ctx3.close();
    }
  });
});

describe('PDV Pessoal 2.0 — Evolução Completa (Migration 0007)', () => {
  const tempDirs: string[] = [];

  function makeTempDbDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdv-0007-test-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('37. Autenticação real, bootstrap único, bloqueio após 5 falhas, troca/reset de senha, RBAC e auditoria expandida', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const statusRes = await fetch(`${srv.baseUrl}/api/auth/status`);
      expect(statusRes.status).toBe(200);
      const statusJson = (await statusRes.json()) as {
        needsBootstrap: boolean;
        hasPasswordUsers: boolean;
      };
      expect(statusJson.needsBootstrap).toBe(true);
      expect(statusJson.hasPasswordUsers).toBe(false);

      // Bootstrap admin (sem senha padrão pré-existente)
      const bootRes = await fetch(`${srv.baseUrl}/api/auth/bootstrap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Administrador Geral',
          login: 'admin.loja',
          password: 'AdminPassword!1',
        }),
      });
      expect(bootRes.status).toBe(201);
      const bootJson = (await bootRes.json()) as {
        token: string;
        operator: { id: string; login: string; role: string };
      };
      expect(bootJson.token).toBeTruthy();
      expect(bootJson.operator.login).toBe('admin.loja');
      expect(bootJson.operator.role).toBe('admin');

      // Bootstrap duplicado -> 409
      const dupBoot = await fetch(`${srv.baseUrl}/api/auth/bootstrap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Outro',
          login: 'outro',
          password: 'Password123',
        }),
      });
      expect(dupBoot.status).toBe(409);

      // Sem autenticação após existir usuário com senha -> /api/products bloqueado com 401
      const unauthProd = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Teste', salePriceCents: 1000, stock: 1 }),
      });
      expect(unauthProd.status).toBe(401);

      // Admin cria operadora caixa restrita com senha
      const createCashier = await fetch(`${srv.baseUrl}/api/operators`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bootJson.token}`,
        },
        body: JSON.stringify({
          id: 'op_caixa_sec',
          name: 'Juliana Caixa',
          login: 'juliana.caixa',
          password: 'CaixaPassword!1',
          role: 'cashier',
          canManageProducts: false,
          canAuthorizeCredit: false,
          canSell: true,
        }),
      });
      expect(createCashier.status).toBe(201);

      // 5 tentativas erradas bloqueiam usuário na 5ª e retornam 429 na 5ª e 6ª
      for (let i = 0; i < 4; i++) {
        const bad = await fetch(`${srv.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ login: 'juliana.caixa', password: 'WrongPassword' }),
        });
        expect(bad.status).toBe(401);
      }
      const fifth = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: 'juliana.caixa', password: 'WrongPassword' }),
      });
      expect(fifth.status).toBe(429);

      const locked = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: 'juliana.caixa', password: 'CaixaPassword!1' }),
      });
      expect(locked.status).toBe(429);

      // Admin redefine senha e desbloqueia
      const resetRes = await fetch(`${srv.baseUrl}/api/operators/op_caixa_sec/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bootJson.token}`,
        },
        body: JSON.stringify({
          newPassword: 'NewCaixaPassword!2',
          reason: 'Desbloqueio de caixa',
        }),
      });
      expect(resetRes.status).toBe(200);

      // Login da operadora funciona
      const cashierLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: 'juliana.caixa', password: 'NewCaixaPassword!2' }),
      });
      expect(cashierLogin.status).toBe(200);
      const { token: cashierToken } = (await cashierLogin.json()) as { token: string };

      // Operadora tenta criar produto sem permissão -> 403 e grava auditoria com outcome='denied'
      const forbiddenRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cashierToken}`,
        },
        body: JSON.stringify({ name: 'Produto Proibido', salePriceCents: 1500, stock: 5 }),
      });
      expect(forbiddenRes.status).toBe(403);

      // Troca própria senha + logout invalida token
      const chgPwd = await fetch(`${srv.baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cashierToken}`,
        },
        body: JSON.stringify({
          currentPassword: 'NewCaixaPassword!2',
          newPassword: 'UpdatedPassword!3',
        }),
      });
      expect(chgPwd.status).toBe(200);

      await fetch(`${srv.baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cashierToken}` },
      });
      const meAfterLogout = await fetch(`${srv.baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${cashierToken}` },
      });
      expect(meAfterLogout.status).toBe(401);

      const meAnon = await fetch(`${srv.baseUrl}/api/auth/me`);
      expect(meAnon.status).toBe(401);

      // Verifica trilha de auditoria com outcome='denied'
      const auditRes = await fetch(
        `${srv.baseUrl}/api/operators/audit-logs?outcome=denied`,
        { headers: { Authorization: `Bearer ${bootJson.token}` } }
      );
      expect(auditRes.status).toBe(200);
      const auditJson = (await auditRes.json()) as {
        logs: { action: string; outcome: string; module: string }[];
      };
      expect(auditJson.logs.some((l) => l.outcome === 'denied')).toBe(true);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('38. Clientes PF/PJ, validação CPF/CNPJ, paginação/ordenação, CRM completo e logs de limite', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      // CPF inválido rejeitado com 400
      const badCpf = await fetch(`${srv.baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personType: 'pf',
          name: 'CPF Inválido',
          document: '111.111.111-11',
          creditLimitCents: 10000,
        }),
      });
      expect(badCpf.status).toBe(400);

      // PF válido com endereço estruturado
      const pfRes = await fetch(`${srv.baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'cust_pf_1',
          personType: 'pf',
          name: 'Ana Paula Costa',
          document: '52998224725',
          phone: '11999998888',
          addressZip: '01310-100',
          addressStreet: 'Av. Paulista',
          addressNumber: '1000',
          addressNeighborhood: 'Bela Vista',
          addressCity: 'São Paulo',
          addressState: 'SP',
          creditLimitCents: 30000,
        }),
      });
      expect(pfRes.status).toBe(201);

      // PJ válido
      const pjRes = await fetch(`${srv.baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'cust_pj_1',
          personType: 'pj',
          name: 'Mercado Alfa Ltda',
          tradeName: 'Mercado Alfa',
          document: '11222333000181',
          creditLimitCents: 100000,
        }),
      });
      expect(pjRes.status).toBe(201);

      // Paginação + filtro personType=pj
      const pageRes = await fetch(
        `${srv.baseUrl}/api/customers?personType=pj&page=1&pageSize=10&sortBy=name&sortDir=asc`
      );
      expect(pageRes.status).toBe(200);
      const pageJson = (await pageRes.json()) as {
        customers: { id: string; personType: string }[];
        pagination: { total: number; page: number };
      };
      expect(pageJson.pagination.total).toBe(1);
      expect(pageJson.customers[0].id).toBe('cust_pj_1');

      // Alteração de limite com motivo registra log
      const limRes = await fetch(`${srv.baseUrl}/api/customers/cust_pf_1/credit-limit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          creditLimitCents: 60000,
          reason: 'Aumento aprovado após análise cadastral',
        }),
      });
      expect(limRes.status).toBe(200);

      // Interação CRM
      const interRes = await fetch(`${srv.baseUrl}/api/customers/cust_pf_1/interactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          interactionType: 'whatsapp',
          summary: 'Enviado catálogo promocional de verão',
          details: 'Cliente demonstrou interesse em bebidas',
        }),
      });
      expect(interRes.status).toBe(201);

      // Produto + Venda vinculada
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_crm_1',
          name: 'Kit Chá Verde',
          salePriceCents: 4500,
          stock: 10,
        }),
      });
      await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          customerId: 'cust_pf_1',
          items: [{ productId: 'prod_crm_1', qty: 2 }],
          paymentMethod: 'Pix',
        }),
      });

      const crmRes = await fetch(`${srv.baseUrl}/api/customers/cust_pf_1/crm`);
      expect(crmRes.status).toBe(200);
      const crm = (await crmRes.json()) as {
        classification: string;
        kpis: { totalSpentCents: number; nonCancelledSalesCount: number };
        interactions: { summary: string }[];
        creditLimitLogs: { previousLimitCents: number; newLimitCents: number }[];
      };
      expect(crm.kpis.totalSpentCents).toBe(9000);
      expect(crm.kpis.nonCancelledSalesCount).toBe(1);
      expect(crm.interactions.length).toBe(1);
      expect(crm.creditLimitLogs[0].previousLimitCents).toBe(30000);
      expect(crm.creditLimitLogs[0].newLimitCents).toBe(60000);

      // Excluir cliente com histórico -> arquiva em vez de apagar
      const delRes = await fetch(`${srv.baseUrl}/api/customers/cust_pf_1`, {
        method: 'DELETE',
        headers: { 'x-operator-id': 'op_admin' },
      });
      expect(delRes.status).toBe(200);
      const delJson = (await delRes.json()) as { archived: boolean; physicallyDeleted: boolean };
      expect(delJson.archived).toBe(true);
      expect(delJson.physicallyDeleted).toBe(false);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('39. Crediário avançado: pagamento dividido, entrada + parcelas customizadas, override de limite, juros/multa/desconto, estorno, renegociação e relatório', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_fin_adv',
          name: 'Cafeteira Express',
          salePriceCents: 10000,
          stock: 20,
        }),
      });
      await fetch(`${srv.baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'cust_adv_1',
          name: 'Roberto Lima',
          document: '52998224725',
          creditLimitCents: 15000,
        }),
      });

      // Venda com pagamento dividido (split) sem crediário: 6000 Dinheiro + 4000 Pix = 10000
      const splitSaleRes = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          customerId: 'cust_adv_1',
          items: [{ productId: 'prod_fin_adv', qty: 1 }],
          paymentMethod: 'Dinheiro',
          payments: [
            { method: 'Dinheiro', amountCents: 6000 },
            { method: 'Pix', amountCents: 4000 },
          ],
        }),
      });
      expect(splitSaleRes.status).toBe(201);
      const splitSale = (await splitSaleRes.json()) as {
        sale: { payments: { method: string; amountCents: number }[] };
      };
      expect(splitSale.sale.payments.length).toBe(2);

      // Crediário acima do limite (20000 total - 5000 entrada = 15000 financiado + 0 aberto... vamos comprar 2x=20000 sem entrada -> excede 15000)
      // Operador caixa sem permissão de override -> 403/409
      const unauthOverride = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_cashier' },
        body: JSON.stringify({
          customerId: 'cust_adv_1',
          items: [{ productId: 'prod_fin_adv', qty: 2 }],
          paymentMethod: 'Crediário',
          allowCreditLimitOverride: true,
          creditOverrideReason: 'Tentativa sem autorização',
        }),
      });
      expect([403, 409]).toContain(unauthOverride.status);

      // Admin autoriza override com entrada de 5000 + parcelas customizadas (9000 e 6000 = 15000? Espera: 25000 - 5000 = 20000 > 15000)
      // Vamos usar qty: 3 -> 30000 total, 5000 entrada Pix, 25000 financiado em [15000, 10000]
      const credSaleRes = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          customerId: 'cust_adv_1',
          items: [{ productId: 'prod_fin_adv', qty: 3 }],
          paymentMethod: 'Crediário',
          downPaymentCents: 5000,
          downPaymentMethod: 'Pix',
          creditInstallments: [
            { dueDate: '2026-11-10', amountCents: 15000 },
            { dueDate: '2026-12-10', amountCents: 10000 },
          ],
          allowCreditLimitOverride: true,
          creditOverrideReason: 'Cliente antigo aprovado pelo gerente',
        }),
      });
      expect(credSaleRes.status).toBe(201);

      const recsRes = await fetch(
        `${srv.baseUrl}/api/customers/receivables/list?customerId=cust_adv_1`
      );
      const { receivables } = (await recsRes.json()) as {
        receivables: { id: string; originalAmountCents: number; status: string }[];
      };
      expect(receivables.length).toBe(2);
      expect(receivables[0].originalAmountCents).toBe(15000);
      expect(receivables[1].originalAmountCents).toBe(10000);

      // Pagamento com principal 15000 + juros 300 + multa 200 - desconto 100 = 15400
      const payRes = await fetch(
        `${srv.baseUrl}/api/customers/receivables/${receivables[0].id}/payments`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
          body: JSON.stringify({
            amountCents: 15400,
            principalCents: 15000,
            interestCents: 300,
            fineCents: 200,
            discountCents: 100,
            method: 'Pix',
          }),
        }
      );
      expect(payRes.status).toBe(201);
      const payJson = (await payRes.json()) as {
        paymentId: string;
        receivable: { status: string; remainingCents: number };
      };
      expect(payJson.receivable.status).toBe('paid');
      expect(payJson.receivable.remainingCents).toBe(0);

      // Estorno do pagamento restaura saldo devedor para 15000
      const revRes = await fetch(
        `${srv.baseUrl}/api/customers/receivables/payments/${payJson.paymentId}/reverse`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
          body: JSON.stringify({ reason: 'Pix devolvido pelo banco' }),
        }
      );
      expect(revRes.status).toBe(201);
      const revJson = (await revRes.json()) as {
        receivable: { remainingCents: number; status: string };
      };
      expect(revJson.receivable.remainingCents).toBe(15000);

      // Renegociação das 2 parcelas (25000 - 1000 desconto + 2000 juros = 26000) em 2x
      const renegRes = await fetch(
        `${srv.baseUrl}/api/customers/cust_adv_1/receivables/renegotiate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
          body: JSON.stringify({
            receivableIds: [receivables[0].id, receivables[1].id],
            discountCents: 1000,
            interestCents: 2000,
            installmentsCount: 2,
            firstDueDate: '2027-01-15',
            intervalDays: 30,
            reason: 'Acordo de parcelamento',
          }),
        }
      );
      expect(renegRes.status).toBe(201);
      const renegJson = (await renegRes.json()) as {
        newReceivables: { originalAmountCents: number }[];
      };
      expect(renegJson.newReceivables.length).toBe(2);
      expect(
        renegJson.newReceivables.reduce((s, r) => s + r.originalAmountCents, 0)
      ).toBe(26000);

      const repRes = await fetch(
        `${srv.baseUrl}/api/customers/receivables/report?customerId=cust_adv_1`
      );
      expect(repRes.status).toBe(200);
      const repJson = (await repRes.json()) as {
        summary: { openCount: number; openCents: number; reversedInPeriodCents: number };
      };
      expect(repJson.summary.openCount).toBe(2);
      expect(repJson.summary.openCents).toBe(26000);
      expect(repJson.summary.reversedInPeriodCents).toBe(15400);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('40. Metas comerciais, comissões, estorno em devolução/cancelamento e aprovação/pagamento no financeiro', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const monthEndIso = `${todayIso.slice(0, 7)}-28`;

      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_meta_1',
          name: 'Teclado Mecânico',
          category: 'Eletrônicos',
          salePriceCents: 20000,
          stock: 10,
        }),
      });

      // Criar meta da loja e meta individual
      const goalRes = await fetch(`${srv.baseUrl}/api/goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          title: 'Meta Diária Vendas',
          goalType: 'operator',
          operatorId: 'op_admin',
          periodType: 'custom',
          startsAt: todayIso,
          endsAt: monthEndIso >= todayIso ? monthEndIso : todayIso,
          targetCents: 30000,
        }),
      });
      expect(goalRes.status).toBe(201);

      // Regra de comissão 10% para op_admin
      const ruleRes = await fetch(`${srv.baseUrl}/api/commissions/rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          name: 'Comissão Vendedor 10%',
          scope: 'operator',
          operatorId: 'op_admin',
          ratePercent: 10,
          priority: 100,
        }),
      });
      expect(ruleRes.status).toBe(201);

      // Venda 1: 2x 20000 = 40000 -> comissão 4000
      const sale1Res = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [{ productId: 'prod_meta_1', qty: 2 }],
          paymentMethod: 'Pix',
        }),
      });
      expect(sale1Res.status).toBe(201);
      const { sale: sale1 } = (await sale1Res.json()) as {
        sale: { id: string; items: { id: string }[] };
      };

      // Devolução parcial de 1 unidade (50%) -> estorna metade da comissão (2000)
      const retRes = await fetch(`${srv.baseUrl}/api/sales/${sale1.id}/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          returnType: 'partial',
          reason: 'Cliente devolveu 1 unidade',
          responsible: 'Admin',
          refundMethod: 'pix',
          items: [{ saleItemId: sale1.items[0].id, qty: 1, destination: 'restock' }],
        }),
      });
      expect(retRes.status).toBe(201);

      // Venda 2: 1x 20000 = 20000 -> comissão 2000 -> aprovar e pagar -> gera lançamento financeiro
      const sale2Res = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [{ productId: 'prod_meta_1', qty: 1 }],
          paymentMethod: 'Dinheiro',
        }),
      });
      expect(sale2Res.status).toBe(201);
      const { sale: sale2 } = (await sale2Res.json()) as { sale: { id: string } };

      const commRes = await fetch(`${srv.baseUrl}/api/commissions`);
      const { commissions } = (await commRes.json()) as {
        commissions: {
          id: string;
          saleId: string;
          commissionCents: number;
          reversedCents: number;
          netCommissionCents: number;
          status: string;
        }[];
      };
      const c1 = commissions.find((c) => c.saleId === sale1.id)!;
      const c2 = commissions.find((c) => c.saleId === sale2.id)!;
      expect(c1.commissionCents).toBe(4000);
      expect(c1.reversedCents).toBe(2000);
      expect(c1.netCommissionCents).toBe(2000);

      // Aprova e paga c2
      const appRes = await fetch(`${srv.baseUrl}/api/commissions/${c2.id}/approve`, {
        method: 'POST',
        headers: { 'x-operator-id': 'op_admin' },
      });
      expect(appRes.status).toBe(200);
      const payRes = await fetch(`${srv.baseUrl}/api/commissions/${c2.id}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({ paymentMethod: 'Pix', note: 'Pagamento semanal' }),
      });
      expect(payRes.status).toBe(200);
      const paidComm = (await payRes.json()) as {
        commission: { status: string; financialEntryId: string | null };
      };
      expect(paidComm.commission.status).toBe('paid');
      expect(paidComm.commission.financialEntryId).toBeTruthy();

      // Ranking e progresso da meta
      const rankRes = await fetch(`${srv.baseUrl}/api/goals/ranking`);
      const { ranking } = (await rankRes.json()) as {
        ranking: { operatorId: string; netTotalCents: number }[];
      };
      expect(ranking.find((r) => r.operatorId === 'op_admin')?.netTotalCents).toBe(40000);

      const goalsGet = await fetch(`${srv.baseUrl}/api/goals`);
      const { goals } = (await goalsGet.json()) as {
        goals: { achievedCents: number; status: string }[];
      };
      expect(goals[0].achievedCents).toBe(40000);
      expect(goals[0].status).toBe('achieved');
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('41. Promoções com limite por cliente e bloqueio de combinação manual, combos com validade expirada e imagem em produto', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const sampleImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

      // Produto normal com imagem
      const pRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_img_1',
          name: 'Suco Natural',
          salePriceCents: 1000,
          stock: 20,
          imageDataUrl: sampleImg,
        }),
      });
      expect(pRes.status).toBe(201);
      const pJson = (await pRes.json()) as { product: { imageDataUrl: string } };
      expect(pJson.product.imageDataUrl).toBe(sampleImg);

      // Combo com validade expirada
      const comboRes = await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'combo_exp_1',
          name: 'Combo Vencido',
          salePriceCents: 1800,
          isKit: true,
          stock: 0,
          comboValidFrom: '2024-01-01',
          comboValidTo: '2024-12-31',
          kitComponents: [{ componentProductId: 'prod_img_1', qty: 2 }],
        }),
      });
      expect(comboRes.status).toBe(201);

      const buyExpCombo = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'combo_exp_1', qty: 1 }],
          paymentMethod: 'Pix',
        }),
      });
      expect(buyExpCombo.status).toBe(409);

      // Cliente + promoção com limitPerCustomer = 1 e allowManualCombine = false
      await fetch(`${srv.baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'cust_promo_lim', name: 'Cliente Promo', creditLimitCents: 0 }),
      });

      const promoRes = await fetch(`${srv.baseUrl}/api/promotions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          name: '10% 1ª Compra',
          promoType: 'percent',
          scope: 'all',
          discountPercent: 10,
          limitPerCustomer: 1,
          allowManualCombine: false,
        }),
      });
      expect(promoRes.status).toBe(201);

      // Avaliação para cliente com desconto manual -> bloqueia desconto manual
      const evalRes = await fetch(`${srv.baseUrl}/api/promotions/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ productId: 'prod_img_1', qty: 2 }],
          manualDiscountPercent: 5,
          customerId: 'cust_promo_lim',
        }),
      });
      const { evaluation } = (await evalRes.json()) as {
        evaluation: {
          promotionDiscountCents: number;
          manualDiscountCents: number;
          manualDiscountBlocked: boolean;
        };
      };
      expect(evaluation.promotionDiscountCents).toBe(200);
      expect(evaluation.manualDiscountCents).toBe(0);
      expect(evaluation.manualDiscountBlocked).toBe(true);

      // 1ª compra aplica promoção; 2ª compra para mesmo cliente pula por atingir limitPerCustomer
      const s1 = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: 'cust_promo_lim',
          items: [{ productId: 'prod_img_1', qty: 1 }],
          paymentMethod: 'Pix',
        }),
      });
      const s1Json = (await s1.json()) as { sale: { totalCents: number } };
      expect(s1Json.sale.totalCents).toBe(900);

      const s2 = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: 'cust_promo_lim',
          items: [{ productId: 'prod_img_1', qty: 1 }],
          paymentMethod: 'Pix',
        }),
      });
      const s2Json = (await s2.json()) as { sale: { totalCents: number } };
      expect(s2Json.sale.totalCents).toBe(1000);
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('42. Lotes (bloqueio vencido + override, ajuste/perda, compra criando lote) e Inventário (recontagens + relatório de divergências)', async () => {
    const ctx = await createDatabase(':memory:');
    const srv = await startTestServer(ctx);

    try {
      const yesterdayIso = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

      await fetch(`${srv.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_batch_sec',
          name: 'Queijo Minas',
          costPriceCents: 1500,
          salePriceCents: 2500,
          stock: 10,
          trackBatches: true,
        }),
      });

      const bRes = await fetch(`${srv.baseUrl}/api/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          productId: 'prod_batch_sec',
          batchNumber: 'Q-VENC-01',
          qty: 10,
          unitCostCents: 1500,
          expiryDate: yesterdayIso,
        }),
      });
      const { batch } = (await bRes.json()) as { batch: { id: string } };

      // Venda sem override -> 409 EXPIRED_BATCH_SALE
      const blockedSale = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [{ productId: 'prod_batch_sec', qty: 2 }],
          paymentMethod: 'Pix',
        }),
      });
      expect(blockedSale.status).toBe(409);

      // Operador caixa sem permissão canSellExpiredBatch -> 403
      const caixaOverride = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_cashier' },
        body: JSON.stringify({
          items: [{ productId: 'prod_batch_sec', qty: 2 }],
          paymentMethod: 'Pix',
          allowExpiredBatchOverride: true,
          expiredBatchReason: 'Promoção de última hora',
        }),
      });
      expect(caixaOverride.status).toBe(403);

      // Admin autoriza venda de lote vencido com motivo
      const allowedSale = await fetch(`${srv.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [{ productId: 'prod_batch_sec', qty: 2 }],
          paymentMethod: 'Pix',
          allowExpiredBatchOverride: true,
          expiredBatchReason: 'Liberação gerente validade próxima',
        }),
      });
      expect(allowedSale.status).toBe(201);

      // Ajuste de perda no lote (-3 unidades) e histórico de batch_movements
      const adjRes = await fetch(`${srv.baseUrl}/api/batches/${batch.id}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          movementType: 'loss',
          qty: 3,
          direction: 'out',
          reason: 'Descarte por vencimento',
        }),
      });
      expect(adjRes.status).toBe(200);

      const movsRes = await fetch(`${srv.baseUrl}/api/batches/${batch.id}/movements`);
      const { movements } = (await movsRes.json()) as {
        movements: { movementType: string; qtyDelta: number }[];
      };
      expect(movements.some((m) => m.movementType === 'loss' && m.qtyDelta === -3)).toBe(true);

      // Inventário: múltiplas recontagens e relatório de divergências
      const invRes = await fetch(`${srv.baseUrl}/api/inventories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          title: 'Inventário Laticínios',
          scope: 'selected',
          productIds: ['prod_batch_sec'],
          openedBy: 'Admin',
        }),
      });
      const { inventoryCount } = (await invRes.json()) as { inventoryCount: { id: string } };

      await fetch(`${srv.baseUrl}/api/inventories/${inventoryCount.id}/items`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responsible: 'Conferente 1',
          items: [{ productId: 'prod_batch_sec', countedStock: 4, reason: '1ª contagem' }],
        }),
      });
      const recountRes = await fetch(
        `${srv.baseUrl}/api/inventories/${inventoryCount.id}/items`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            responsible: 'Conferente 2',
            items: [{ productId: 'prod_batch_sec', countedStock: 3, reason: 'Recontagem final' }],
          }),
        }
      );
      const { inventoryCount: updatedInv } = (await recountRes.json()) as {
        inventoryCount: { items: { recounts: unknown[] }[] };
      };
      expect(updatedInv.items[0].recounts.length).toBe(2);

      const divRepRes = await fetch(
        `${srv.baseUrl}/api/inventories/${inventoryCount.id}/divergence-report`
      );
      expect(divRepRes.status).toBe(200);
      const divRep = (await divRepRes.json()) as {
        summary: { divergentItemsCount: number; shortageUnits: number; netCostImpactCents: number };
      };
      expect(divRep.summary.divergentItemsCount).toBe(1);
      expect(divRep.summary.shortageUnits).toBe(2); // sistema tinha 5 (10 - 2 - 3), contado 3
      expect(divRep.summary.netCostImpactCents).toBe(-3000); // -2 * 1500
    } finally {
      await srv.close();
      await ctx.close();
    }
  });

  it('43. Pós-venda (avaria sem repor), cancelamento Crediário limitado ao valor pago, comunicado escopado e backup/restauração 0007', async () => {
    const ctx1 = await createDatabase(':memory:');
    const srv1 = await startTestServer(ctx1);
    let backupPayload: unknown = null;

    try {
      await fetch(`${srv1.baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prod_post_0007',
          name: 'Garrafa Térmica',
          salePriceCents: 10000,
          stock: 10,
        }),
      });
      await fetch(`${srv1.baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'cust_post_0007',
          name: 'Marcos Silva',
          creditLimitCents: 50000,
        }),
      });

      // Venda Pix de 2 unidades (estoque vai de 10 para 8), devolução de 1 com destination='damage' -> estoque segue 8
      const sPix = await fetch(`${srv1.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          items: [{ productId: 'prod_post_0007', qty: 2 }],
          paymentMethod: 'Pix',
        }),
      });
      const { sale: pixSale } = (await sPix.json()) as {
        sale: { id: string; items: { id: string }[] };
      };

      const dmgReturn = await fetch(`${srv1.baseUrl}/api/sales/${pixSale.id}/returns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          returnType: 'partial',
          reason: 'Produto chegou quebrado',
          responsible: 'Admin',
          refundMethod: 'pix',
          items: [{ saleItemId: pixSale.items[0].id, qty: 1, destination: 'damage' }],
        }),
      });
      expect(dmgReturn.status).toBe(201);

      const prodAfterDmg = (await (
        await fetch(`${srv1.baseUrl}/api/products/prod_post_0007`)
      ).json()) as { product: { stock: number } };
      expect(prodAfterDmg.product.stock).toBe(8);

      // Venda Crediário de 1 unidade (10000) com entrada 3000 -> cancelamento só permite estorno até 3000 e cancela parcela restante
      const sCred = await fetch(`${srv1.baseUrl}/api/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          customerId: 'cust_post_0007',
          items: [{ productId: 'prod_post_0007', qty: 1 }],
          paymentMethod: 'Crediário',
          downPaymentCents: 3000,
          downPaymentMethod: 'Dinheiro',
        }),
      });
      const { sale: credSale } = (await sCred.json()) as { sale: { id: string } };

      const cancelCred = await fetch(`${srv1.baseUrl}/api/sales/${credSale.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          reason: 'Desistência no ato',
          refundMethod: 'cash',
          restock: true,
        }),
      });
      expect(cancelCred.status).toBe(200);
      const cancelJson = (await cancelCred.json()) as {
        cancellation: { refundAmountCents: number };
      };
      expect(cancelJson.cancellation.refundAmountCents).toBe(3000);

      // Comunicado manual direcionado a op_cashier
      const annRes = await fetch(`${srv1.baseUrl}/api/notifications/announcements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          title: 'Troca de Turno',
          message: 'Conferir troco antes de encerrar caixa.',
          severity: 'warning',
          targetOperatorId: 'op_cashier',
        }),
      });
      expect(annRes.status).toBe(201);

      // Meta para testar exportação/restauração 0007
      await fetch(`${srv1.baseUrl}/api/goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-operator-id': 'op_admin' },
        body: JSON.stringify({
          title: 'Meta Backup 0007',
          goalType: 'store',
          periodType: 'monthly',
          startsAt: '2026-12-01',
          endsAt: '2026-12-31',
          targetCents: 100000,
        }),
      });

      const expRes = await fetch(`${srv1.baseUrl}/api/backup/export`);
      expect(expRes.status).toBe(200);
      backupPayload = await expRes.json();
    } finally {
      await srv1.close();
      await ctx1.close();
    }

    // Restaura em novo banco e confere tabelas 0007 preservadas
    const dbDir = makeTempDbDir();
    const ctx2 = await createDatabase(dbDir);
    const srv2 = await startTestServer(ctx2);
    try {
      const resRestore = await fetch(`${srv2.baseUrl}/api/backup/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, backup: backupPayload }),
      });
      expect(resRestore.status).toBe(200);

      const goalsRes = await fetch(`${srv2.baseUrl}/api/goals`);
      const { goals } = (await goalsRes.json()) as { goals: { title: string }[] };
      expect(goals.some((g) => g.title === 'Meta Backup 0007')).toBe(true);
    } finally {
      await srv2.close();
      await ctx2.close();
    }
  });
});






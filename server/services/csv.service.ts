import { and, eq } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  customers,
  inventoryCountItems,
  inventoryCounts,
  products,
  suppliers,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais, reaisToCents } from '../utils/money';
import { createCustomer, listCustomers, updateCustomer } from './customers.service';
import { createProduct, listProducts, updateProduct } from './products.service';
import { createSupplier, listSuppliers, updateSupplier } from './suppliers.service';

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

export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaPrefixRegex = /^[=+\-@\t\r]/;
  const safe = formulaPrefixRegex.test(raw) ? `'${raw}` : raw;
  if (safe.includes(';') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function parseCsvText(csvText: string): { headers: string[]; rows: string[][] } {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { headers: [], rows: [] };
  }

  // Detect delimiter from first line
  const firstLineEnd = cleaned.search(/\r?\n/);
  const firstLine = firstLineEnd === -1 ? cleaned : cleaned.slice(0, firstLineEnd);
  const semicolonCount = (firstLine.match(/;/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const delimiter = semicolonCount >= commaCount ? ';' : ',';

  const matrix: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(current.trim());
        current = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(current.trim());
        if (row.some((cell) => cell.length > 0)) matrix.push(row);
        row = [];
        current = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(current.trim());
        if (row.some((cell) => cell.length > 0)) matrix.push(row);
        row = [];
        current = '';
      } else {
        current += ch;
      }
    }
  }

  row.push(current.trim());
  if (row.some((cell) => cell.length > 0)) {
    matrix.push(row);
  }

  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = matrix[0].map((h) => h.toLowerCase().trim());
  return { headers, rows: matrix.slice(1) };
}

function parseDecimalPtBr(raw: string): number {
  const normalized = raw.trim().replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    const direct = raw.trim().replace(',', '.');
    return Number(direct);
  }
  return Number(normalized);
}

function parseMoneyCell(raw: string): number {
  const cleaned = raw.trim().replace(/[R$\s]/g, '');
  if (!cleaned) return NaN;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return parseDecimalPtBr(cleaned);
  }
  return Number(cleaned.replace(',', '.'));
}

function rowToRecord(headers: string[], values: string[]): Record<string, string> {
  const rec: Record<string, string> = {};
  for (let i = 0; i < headers.length; i++) {
    rec[headers[i]] = values[i] ?? '';
  }
  return rec;
}

function pickField(rec: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    if (rec[k] !== undefined && rec[k] !== '') return rec[k];
  }
  return '';
}

export async function exportCsv(
  ctx: DatabaseContext,
  entity: CsvEntity,
  options: { inventoryCountId?: string } = {}
): Promise<{ filename: string; csv: string }> {
  if (entity === 'products') {
    const prods = await listProducts(ctx, { status: 'all' });
    const header = [
      'nome',
      'sku',
      'codigo_barras',
      'categoria',
      'unidade',
      'preco_custo',
      'preco_venda',
      'estoque',
      'estoque_minimo',
      'ativo',
      'descricao',
    ].join(';');
    const lines = prods.map((p) =>
      [
        sanitizeCsvCell(p.name),
        sanitizeCsvCell(p.sku),
        sanitizeCsvCell(p.barcode),
        sanitizeCsvCell(p.category),
        sanitizeCsvCell(p.unit),
        sanitizeCsvCell(p.costPrice !== null ? p.costPrice.toFixed(2).replace('.', ',') : ''),
        sanitizeCsvCell(p.price.toFixed(2).replace('.', ',')),
        sanitizeCsvCell(p.stock),
        sanitizeCsvCell(p.minStock),
        sanitizeCsvCell(p.active ? 'sim' : 'nao'),
        sanitizeCsvCell(p.description),
      ].join(';')
    );
    return {
      filename: 'pdv-produtos.csv',
      csv: `\uFEFF${[header, ...lines].join('\n')}`,
    };
  }

  if (entity === 'customers') {
    const list = await listCustomers(ctx, { includeInactive: true });
    const header = [
      'nome',
      'documento',
      'telefone',
      'whatsapp',
      'email',
      'endereco',
      'limite_credito',
      'credito_loja',
      'ativo',
      'observacoes',
    ].join(';');
    const lines = list.map((c) =>
      [
        sanitizeCsvCell(c.name),
        sanitizeCsvCell(c.document),
        sanitizeCsvCell(c.phone),
        sanitizeCsvCell(c.whatsapp),
        sanitizeCsvCell(c.email),
        sanitizeCsvCell(c.address),
        sanitizeCsvCell(c.creditLimit.toFixed(2).replace('.', ',')),
        sanitizeCsvCell(c.storeCredit.toFixed(2).replace('.', ',')),
        sanitizeCsvCell(c.active ? 'sim' : 'nao'),
        sanitizeCsvCell(c.notes),
      ].join(';')
    );
    return {
      filename: 'pdv-clientes.csv',
      csv: `\uFEFF${[header, ...lines].join('\n')}`,
    };
  }

  if (entity === 'suppliers') {
    const list = await listSuppliers(ctx, { status: 'all' });
    const header = [
      'nome',
      'nome_fantasia',
      'documento',
      'telefone',
      'whatsapp',
      'email',
      'cidade',
      'estado',
      'ativo',
      'observacoes',
    ].join(';');
    const lines = list.map((s) =>
      [
        sanitizeCsvCell(s.name),
        sanitizeCsvCell(s.tradeName),
        sanitizeCsvCell(s.document),
        sanitizeCsvCell(s.phone),
        sanitizeCsvCell(s.whatsapp),
        sanitizeCsvCell(s.email),
        sanitizeCsvCell(s.addressCity),
        sanitizeCsvCell(s.addressState),
        sanitizeCsvCell(s.active ? 'sim' : 'nao'),
        sanitizeCsvCell(s.notes),
      ].join(';')
    );
    return {
      filename: 'pdv-fornecedores.csv',
      csv: `\uFEFF${[header, ...lines].join('\n')}`,
    };
  }

  // inventory export (template for counting)
  if (options.inventoryCountId) {
    const items = await ctx.db
      .select()
      .from(inventoryCountItems)
      .where(eq(inventoryCountItems.inventoryCountId, options.inventoryCountId));
    const header = ['sku', 'nome', 'estoque_sistema', 'estoque_contado', 'justificativa'].join(
      ';'
    );
    const lines = items.map((it) =>
      [
        sanitizeCsvCell(it.productSku),
        sanitizeCsvCell(it.productName),
        sanitizeCsvCell(it.snapshotStock),
        sanitizeCsvCell(it.countedStock ?? ''),
        sanitizeCsvCell(it.reason ?? ''),
      ].join(';')
    );
    return {
      filename: `pdv-inventario-${options.inventoryCountId}.csv`,
      csv: `\uFEFF${[header, ...lines].join('\n')}`,
    };
  }

  const prods = await listProducts(ctx, { status: 'active' });
  const header = ['sku', 'codigo_barras', 'nome', 'estoque_sistema', 'estoque_contado', 'justificativa'].join(';');
  const lines = prods
    .filter((p) => !p.isKit)
    .map((p) =>
      [
        sanitizeCsvCell(p.sku),
        sanitizeCsvCell(p.barcode),
        sanitizeCsvCell(p.name),
        sanitizeCsvCell(p.stock),
        '',
        '',
      ].join(';')
    );
  return {
    filename: 'pdv-modelo-inventario.csv',
    csv: `\uFEFF${[header, ...lines].join('\n')}`,
  };
}

export async function previewCsvImport(
  ctx: DatabaseContext,
  input: { entity: CsvEntity; csvText: string; inventoryCountId?: string }
): Promise<CsvPreviewResult> {
  const { headers, rows } = parseCsvText(input.csvText);
  if (headers.length === 0 || rows.length === 0) {
    throw new AppError(400, 'EMPTY_CSV', 'O arquivo CSV não contém linhas de dados válidas.');
  }

  const errors: CsvRowError[] = [];
  const previewRows: CsvPreviewResult['previewRows'] = [];
  let createCount = 0;
  let updateCount = 0;

  if (input.entity === 'products') {
    const existingProds = await ctx.db.select().from(products);
    const byBarcode = new Map<string, typeof products.$inferSelect>();
    const bySku = new Map<string, typeof products.$inferSelect>();
    for (const p of existingProds) {
      if (p.barcode) byBarcode.set(p.barcode.toLowerCase(), p);
      if (p.sku) bySku.set(p.sku.toLowerCase(), p);
    }

    for (let i = 0; i < rows.length; i++) {
      const lineNum = i + 2;
      const rec = rowToRecord(headers, rows[i]);
      const name = pickField(rec, ['nome', 'name', 'produto']);
      const sku = pickField(rec, ['sku', 'codigo_interno']);
      const barcode = pickField(rec, ['codigo_barras', 'barcode', 'ean']);
      const rawPrice = pickField(rec, ['preco_venda', 'preco', 'sale_price', 'price']);
      const rawCost = pickField(rec, ['preco_custo', 'custo', 'cost_price']);
      const rawStock = pickField(rec, ['estoque', 'stock']);

      if (!name) {
        errors.push({ line: lineNum, field: 'nome', message: 'Nome do produto é obrigatório.' });
        previewRows.push({
          line: lineNum,
          action: 'error',
          identifier: sku || barcode || `Linha ${lineNum}`,
          label: '(Sem nome)',
          detail: 'Nome obrigatório ausente',
        });
        continue;
      }

      const salePrice = parseMoneyCell(rawPrice);
      if (!Number.isFinite(salePrice) || salePrice <= 0) {
        errors.push({
          line: lineNum,
          field: 'preco_venda',
          message: `Preço de venda inválido ("${rawPrice}").`,
        });
        previewRows.push({
          line: lineNum,
          action: 'error',
          identifier: sku || barcode || name,
          label: name,
          detail: `Preço inválido: ${rawPrice}`,
        });
        continue;
      }

      if (rawCost) {
        const costPrice = parseMoneyCell(rawCost);
        if (!Number.isFinite(costPrice) || costPrice < 0) {
          errors.push({
            line: lineNum,
            field: 'preco_custo',
            message: `Preço de custo inválido ("${rawCost}").`,
          });
          previewRows.push({
            line: lineNum,
            action: 'error',
            identifier: sku || barcode || name,
            label: name,
            detail: `Custo inválido: ${rawCost}`,
          });
          continue;
        }
      }

      if (rawStock !== '' && (!Number.isInteger(Number(rawStock)) || Number(rawStock) < 0)) {
        errors.push({
          line: lineNum,
          field: 'estoque',
          message: `Estoque inválido ("${rawStock}").`,
        });
        previewRows.push({
          line: lineNum,
          action: 'error',
          identifier: sku || barcode || name,
          label: name,
          detail: `Estoque inválido: ${rawStock}`,
        });
        continue;
      }

      const existing =
        (sku && bySku.get(sku.toLowerCase())) ||
        (barcode && byBarcode.get(barcode.toLowerCase())) ||
        null;

      if (existing) {
        updateCount += 1;
        previewRows.push({
          line: lineNum,
          action: 'update',
          identifier: sku || barcode || existing.id,
          label: name,
          detail: `Atualizar produto existente (${existing.name})`,
        });
      } else {
        createCount += 1;
        previewRows.push({
          line: lineNum,
          action: 'create',
          identifier: sku || barcode || 'Novo',
          label: name,
          detail: `Novo produto — R$ ${salePrice.toFixed(2)}`,
        });
      }
    }
  } else if (input.entity === 'customers') {
    const existingCusts = await ctx.db.select().from(customers);
    const byDoc = new Map<string, typeof customers.$inferSelect>();
    for (const c of existingCusts) {
      if (c.document) byDoc.set(c.document.toLowerCase(), c);
    }

    for (let i = 0; i < rows.length; i++) {
      const lineNum = i + 2;
      const rec = rowToRecord(headers, rows[i]);
      const name = pickField(rec, ['nome', 'name', 'cliente']);
      const doc = pickField(rec, ['documento', 'cpf', 'cnpj', 'document']);

      if (!name || name.length < 2) {
        errors.push({ line: lineNum, field: 'nome', message: 'Nome do cliente é obrigatório.' });
        previewRows.push({
          line: lineNum,
          action: 'error',
          identifier: doc || `Linha ${lineNum}`,
          label: '(Sem nome)',
          detail: 'Nome obrigatório',
        });
        continue;
      }

      const existing = doc ? byDoc.get(doc.toLowerCase()) : null;
      if (existing) {
        updateCount += 1;
        previewRows.push({
          line: lineNum,
          action: 'update',
          identifier: doc,
          label: name,
          detail: `Atualizar cliente existente (${existing.name})`,
        });
      } else {
        createCount += 1;
        previewRows.push({
          line: lineNum,
          action: 'create',
          identifier: doc || 'Sem CPF/CNPJ',
          label: name,
          detail: 'Novo cliente',
        });
      }
    }
  } else if (input.entity === 'suppliers') {
    const existingSups = await ctx.db.select().from(suppliers);
    const byDoc = new Map<string, typeof suppliers.$inferSelect>();
    for (const s of existingSups) {
      if (s.document) byDoc.set(s.document.toLowerCase(), s);
    }

    for (let i = 0; i < rows.length; i++) {
      const lineNum = i + 2;
      const rec = rowToRecord(headers, rows[i]);
      const name = pickField(rec, ['nome', 'name', 'razao_social', 'fornecedor']);
      const doc = pickField(rec, ['documento', 'cpf', 'cnpj', 'document']);

      if (!name) {
        errors.push({ line: lineNum, field: 'nome', message: 'Nome do fornecedor é obrigatório.' });
        previewRows.push({
          line: lineNum,
          action: 'error',
          identifier: doc || `Linha ${lineNum}`,
          label: '(Sem nome)',
          detail: 'Nome obrigatório',
        });
        continue;
      }

      const existing = doc ? byDoc.get(doc.toLowerCase()) : null;
      if (existing) {
        updateCount += 1;
        previewRows.push({
          line: lineNum,
          action: 'update',
          identifier: doc,
          label: name,
          detail: `Atualizar fornecedor existente (${existing.name})`,
        });
      } else {
        createCount += 1;
        previewRows.push({
          line: lineNum,
          action: 'create',
          identifier: doc || 'Sem CNPJ/CPF',
          label: name,
          detail: 'Novo fornecedor',
        });
      }
    }
  } else if (input.entity === 'inventory') {
    if (!input.inventoryCountId) {
      throw new AppError(
        400,
        'INVENTORY_COUNT_ID_REQUIRED',
        'Selecione um inventário aberto para importar a contagem CSV.'
      );
    }
    const [countRow] = await ctx.db
      .select()
      .from(inventoryCounts)
      .where(eq(inventoryCounts.id, input.inventoryCountId))
      .limit(1);
    if (!countRow) {
      throw new AppError(404, 'INVENTORY_COUNT_NOT_FOUND', 'Inventário físico não encontrado.');
    }
    if (countRow.status !== 'open') {
      throw new AppError(409, 'INVENTORY_ALREADY_FINALIZED', 'Inventário já foi finalizado.');
    }

    const [invItems, allProds] = await Promise.all([
      ctx.db
        .select()
        .from(inventoryCountItems)
        .where(eq(inventoryCountItems.inventoryCountId, input.inventoryCountId)),
      ctx.db.select().from(products),
    ]);
    const invProdSet = new Set(invItems.map((it) => it.productId));
    const prodByKey = new Map<string, typeof products.$inferSelect>();
    for (const p of allProds) {
      if (p.sku) prodByKey.set(p.sku.toLowerCase(), p);
      if (p.barcode) prodByKey.set(p.barcode.toLowerCase(), p);
    }

    for (let i = 0; i < rows.length; i++) {
      const lineNum = i + 2;
      const rec = rowToRecord(headers, rows[i]);
      const sku = pickField(rec, ['sku', 'codigo_barras', 'barcode']);
      const rawCounted = pickField(rec, ['estoque_contado', 'contado', 'counted_stock']);
      const prod = sku ? prodByKey.get(sku.toLowerCase()) : undefined;

      if (!prod || !invProdSet.has(prod.id)) {
        errors.push({
          line: lineNum,
          field: 'sku',
          message: `Produto "${sku || '(vazio)'}" não encontrado neste inventário.`,
        });
        previewRows.push({
          line: lineNum,
          action: 'error',
          identifier: sku || `Linha ${lineNum}`,
          label: 'Não encontrado',
          detail: 'SKU/Código de barras ausente no inventário',
        });
        continue;
      }

      const counted = Number(rawCounted);
      if (rawCounted === '' || !Number.isInteger(counted) || counted < 0) {
        errors.push({
          line: lineNum,
          field: 'estoque_contado',
          message: `Quantidade contada inválida ("${rawCounted}").`,
        });
        previewRows.push({
          line: lineNum,
          action: 'error',
          identifier: sku,
          label: prod.name,
          detail: `Quantidade inválida: ${rawCounted}`,
        });
        continue;
      }

      updateCount += 1;
      previewRows.push({
        line: lineNum,
        action: 'update',
        identifier: sku,
        label: prod.name,
        detail: `Contagem: ${counted} un`,
      });
    }
  }

  return {
    entity: input.entity,
    totalRows: rows.length,
    validRows: rows.length - errors.length,
    createCount,
    updateCount,
    overwriteRequired: updateCount > 0,
    errors,
    previewRows,
  };
}

export async function commitCsvImport(
  ctx: DatabaseContext,
  input: {
    entity: CsvEntity;
    csvText: string;
    inventoryCountId?: string;
    confirmOverwrite?: boolean;
  }
): Promise<{
  entity: CsvEntity;
  created: number;
  updated: number;
  errorsCount: number;
  errors: CsvRowError[];
}> {
  const preview = await previewCsvImport(ctx, input);
  if (preview.errors.length > 0 && preview.validRows === 0) {
    throw new AppError(
      400,
      'CSV_VALIDATION_FAILED',
      `Nenhuma linha válida encontrada (${preview.errors[0].message}).`
    );
  }

  if (preview.overwriteRequired && !input.confirmOverwrite) {
    throw new AppError(
      409,
      'OVERWRITE_CONFIRMATION_REQUIRED',
      `A importação atualizará ${preview.updateCount} registro(s) existente(s). Confirme explicitamente a sobrescrita.`
    );
  }

  const { headers, rows } = parseCsvText(input.csvText);
  const errorLines = new Set(preview.errors.map((e) => e.line));
  let created = 0;
  let updated = 0;

  if (input.entity === 'products') {
    const existingProds = await ctx.db
      .select({ id: products.id, name: products.name, barcode: products.barcode, sku: products.sku })
      .from(products);
    const byBarcode = new Map(
      existingProds.filter((p) => p.barcode).map((p) => [p.barcode!.toLowerCase(), p])
    );
    const bySku = new Map(
      existingProds.filter((p) => p.sku).map((p) => [p.sku!.toLowerCase(), p])
    );

    for (let i = 0; i < rows.length; i++) {
      const lineNum = i + 2;
      if (errorLines.has(lineNum)) continue;
      const rec = rowToRecord(headers, rows[i]);
      const name = pickField(rec, ['nome', 'name', 'produto']);
      const sku = pickField(rec, ['sku', 'codigo_interno']) || null;
      const barcode = pickField(rec, ['codigo_barras', 'barcode', 'ean']) || null;
      const category = pickField(rec, ['categoria', 'category']) || 'Geral';
      const unit = pickField(rec, ['unidade', 'unit']) || 'un';
      const salePrice = parseMoneyCell(pickField(rec, ['preco_venda', 'preco', 'sale_price', 'price']));
      const rawCost = pickField(rec, ['preco_custo', 'custo', 'cost_price']);
      const costPriceCents = rawCost ? reaisToCents(parseMoneyCell(rawCost)) : null;
      const rawStock = pickField(rec, ['estoque', 'stock']);
      const stock = rawStock !== '' ? Number(rawStock) : undefined;
      const rawMin = pickField(rec, ['estoque_minimo', 'min_stock']);
      const minStock = rawMin !== '' ? Math.max(0, Math.round(Number(rawMin))) : 0;
      const rawActive = pickField(rec, ['ativo', 'active']).toLowerCase();
      const active =
        rawActive === 'nao' || rawActive === 'não' || rawActive === 'false' || rawActive === '0'
          ? false
          : true;
      const description = pickField(rec, ['descricao', 'description']) || null;

      const existing =
        (sku && bySku.get(sku.toLowerCase())) ||
        (barcode && byBarcode.get(barcode.toLowerCase())) ||
        null;

      if (existing) {
        await updateProduct(ctx, existing.id, {
          name,
          sku,
          barcode,
          category,
          unit,
          salePriceCents: reaisToCents(salePrice),
          costPriceCents,
          stock,
          minStock,
          active,
          description,
          stockNote: 'Atualização via importação CSV',
          priceReason: 'Atualização via importação CSV',
        });
        updated += 1;
      } else {
        const createdProd = await createProduct(ctx, {
          name,
          sku,
          barcode,
          category,
          unit,
          salePriceCents: reaisToCents(salePrice),
          costPriceCents,
          stock: stock ?? 0,
          minStock,
          active,
          description,
          priceReason: 'Cadastro via importação CSV',
        });
        const entry = {
          id: createdProd.id,
          name: createdProd.name,
          barcode: createdProd.barcode || null,
          sku: createdProd.sku || null,
        };
        if (entry.sku) bySku.set(entry.sku.toLowerCase(), entry);
        if (entry.barcode) byBarcode.set(entry.barcode.toLowerCase(), entry);
        created += 1;
      }
    }
  } else if (input.entity === 'customers') {
    const existingCusts = await ctx.db.select().from(customers);
    const byDoc = new Map(
      existingCusts.filter((c) => c.document).map((c) => [c.document!.toLowerCase(), c])
    );

    for (let i = 0; i < rows.length; i++) {
      const lineNum = i + 2;
      if (errorLines.has(lineNum)) continue;
      const rec = rowToRecord(headers, rows[i]);
      const name = pickField(rec, ['nome', 'name', 'cliente']);
      const document = pickField(rec, ['documento', 'cpf', 'cnpj', 'document']) || null;
      const phone = pickField(rec, ['telefone', 'phone']) || null;
      const whatsapp = pickField(rec, ['whatsapp']) || null;
      const email = pickField(rec, ['email']) || null;
      const address = pickField(rec, ['endereco', 'address']) || null;
      const notes = pickField(rec, ['observacoes', 'notes']) || null;
      const rawLimit = pickField(rec, ['limite_credito', 'credit_limit']);
      const creditLimitCents = rawLimit ? Math.max(0, reaisToCents(parseMoneyCell(rawLimit))) : 0;

      const existing = document ? byDoc.get(document.toLowerCase()) : null;
      if (existing) {
        await updateCustomer(ctx, existing.id, {
          name,
          document,
          phone,
          whatsapp,
          email,
          address,
          notes,
          creditLimitCents,
        });
        updated += 1;
      } else {
        await createCustomer(ctx, {
          name,
          document,
          phone,
          whatsapp,
          email,
          address,
          notes,
          creditLimitCents,
          active: true,
        });
        created += 1;
      }
    }
  } else if (input.entity === 'suppliers') {
    const existingSups = await ctx.db.select().from(suppliers);
    const byDoc = new Map(
      existingSups.filter((s) => s.document).map((s) => [s.document!.toLowerCase(), s])
    );

    for (let i = 0; i < rows.length; i++) {
      const lineNum = i + 2;
      if (errorLines.has(lineNum)) continue;
      const rec = rowToRecord(headers, rows[i]);
      const name = pickField(rec, ['nome', 'name', 'razao_social', 'fornecedor']);
      const tradeName = pickField(rec, ['nome_fantasia', 'trade_name']) || null;
      const document = pickField(rec, ['documento', 'cpf', 'cnpj', 'document']) || null;
      const phone = pickField(rec, ['telefone', 'phone']) || null;
      const whatsapp = pickField(rec, ['whatsapp']) || null;
      const email = pickField(rec, ['email']) || null;
      const addressCity = pickField(rec, ['cidade', 'city']) || null;
      const addressState = pickField(rec, ['estado', 'uf', 'state']) || null;
      const notes = pickField(rec, ['observacoes', 'notes']) || null;

      const existing = document ? byDoc.get(document.toLowerCase()) : null;
      if (existing) {
        await updateSupplier(ctx, existing.id, {
          name,
          tradeName,
          document,
          phone,
          whatsapp,
          email,
          addressCity,
          addressState,
          notes,
        });
        updated += 1;
      } else {
        await createSupplier(ctx, {
          name,
          tradeName,
          document,
          phone,
          whatsapp,
          email,
          addressCity,
          addressState,
          notes,
          active: true,
        });
        created += 1;
      }
    }
  } else if (input.entity === 'inventory' && input.inventoryCountId) {
    const allProds = await ctx.db.select().from(products);
    const prodByKey = new Map<string, typeof products.$inferSelect>();
    for (const p of allProds) {
      if (p.sku) prodByKey.set(p.sku.toLowerCase(), p);
      if (p.barcode) prodByKey.set(p.barcode.toLowerCase(), p);
    }

    const now = new Date();
    for (let i = 0; i < rows.length; i++) {
      const lineNum = i + 2;
      if (errorLines.has(lineNum)) continue;
      const rec = rowToRecord(headers, rows[i]);
      const sku = pickField(rec, ['sku', 'codigo_barras', 'barcode']);
      const counted = Number(pickField(rec, ['estoque_contado', 'contado', 'counted_stock']));
      const reason = pickField(rec, ['justificativa', 'reason', 'observacao']) || null;
      const prod = prodByKey.get(sku.toLowerCase());
      if (!prod) continue;

      await ctx.db
        .update(inventoryCountItems)
        .set({
          countedStock: counted,
          reason,
          updatedAt: now,
        })
        .where(
          and(
            eq(inventoryCountItems.inventoryCountId, input.inventoryCountId),
            eq(inventoryCountItems.productId, prod.id)
          )
        );
      updated += 1;
    }
  }

  return {
    entity: input.entity,
    created,
    updated,
    errorsCount: preview.errors.length,
    errors: preview.errors,
  };
}

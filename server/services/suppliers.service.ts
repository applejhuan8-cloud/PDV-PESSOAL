import { and, desc, eq, ilike, ne, or } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  accountsPayable,
  purchaseReturns,
  purchases,
  suppliers,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import { makeId } from './categories.service';

export interface SupplierDTO {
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

function mapSupplierRow(
  row: typeof suppliers.$inferSelect,
  stats?: {
    purchasesCount: number;
    receivedPurchasesCount: number;
    totalPurchasedCents: number;
    openPayableCents: number;
  }
): SupplierDTO {
  const totalPurchasedCents = stats?.totalPurchasedCents ?? 0;
  const openPayableCents = stats?.openPayableCents ?? 0;

  return {
    id: row.id,
    name: row.name,
    tradeName: row.tradeName ?? '',
    document: row.document ?? '',
    phone: row.phone ?? '',
    whatsapp: row.whatsapp ?? '',
    email: row.email ?? '',
    addressStreet: row.addressStreet ?? '',
    addressNumber: row.addressNumber ?? '',
    addressComplement: row.addressComplement ?? '',
    addressNeighborhood: row.addressNeighborhood ?? '',
    addressCity: row.addressCity ?? '',
    addressState: row.addressState ?? '',
    addressZip: row.addressZip ?? '',
    notes: row.notes ?? '',
    active: row.active,
    purchasesCount: stats?.purchasesCount ?? 0,
    receivedPurchasesCount: stats?.receivedPurchasesCount ?? 0,
    totalPurchasedCents,
    totalPurchased: centsToReais(totalPurchasedCents),
    openPayableCents,
    openPayable: centsToReais(openPayableCents),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listSuppliers(
  ctx: DatabaseContext,
  options: {
    status?: 'active' | 'inactive' | 'all';
    search?: string;
  } = {}
): Promise<SupplierDTO[]> {
  const conditions = [];
  const statusMode = options.status ?? 'all';

  if (statusMode === 'active') {
    conditions.push(eq(suppliers.active, true));
  } else if (statusMode === 'inactive') {
    conditions.push(eq(suppliers.active, false));
  }

  if (options.search && options.search.trim().length > 0) {
    const q = `%${options.search.trim()}%`;
    conditions.push(
      or(
        ilike(suppliers.name, q),
        ilike(suppliers.tradeName, q),
        ilike(suppliers.document, q),
        ilike(suppliers.email, q),
        ilike(suppliers.phone, q)
      )
    );
  }

  const [supplierRows, purchaseRows, payableRows] = await Promise.all([
    ctx.db
      .select()
      .from(suppliers)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(suppliers.createdAt), suppliers.name),
    ctx.db
      .select({
        supplierId: purchases.supplierId,
        status: purchases.status,
        totalCents: purchases.totalCents,
      })
      .from(purchases),
    ctx.db
      .select({
        supplierId: accountsPayable.supplierId,
        originalAmountCents: accountsPayable.originalAmountCents,
        paidAmountCents: accountsPayable.paidAmountCents,
        creditedAmountCents: accountsPayable.creditedAmountCents,
        status: accountsPayable.status,
      })
      .from(accountsPayable),
  ]);

  const statsMap = new Map<
    string,
    {
      purchasesCount: number;
      receivedPurchasesCount: number;
      totalPurchasedCents: number;
      openPayableCents: number;
    }
  >();

  for (const p of purchaseRows) {
    const cur = statsMap.get(p.supplierId) ?? {
      purchasesCount: 0,
      receivedPurchasesCount: 0,
      totalPurchasedCents: 0,
      openPayableCents: 0,
    };
    cur.purchasesCount += 1;
    if (p.status === 'received') {
      cur.receivedPurchasesCount += 1;
      cur.totalPurchasedCents += p.totalCents;
    }
    statsMap.set(p.supplierId, cur);
  }

  for (const ap of payableRows) {
    if (ap.status === 'cancelled' || ap.status === 'paid') continue;
    const remaining = Math.max(
      0,
      ap.originalAmountCents - ap.paidAmountCents - ap.creditedAmountCents
    );
    if (remaining <= 0) continue;
    const cur = statsMap.get(ap.supplierId) ?? {
      purchasesCount: 0,
      receivedPurchasesCount: 0,
      totalPurchasedCents: 0,
      openPayableCents: 0,
    };
    cur.openPayableCents += remaining;
    statsMap.set(ap.supplierId, cur);
  }

  return supplierRows.map((row) => mapSupplierRow(row, statsMap.get(row.id)));
}

export async function getSupplierById(
  ctx: DatabaseContext,
  id: string
): Promise<{ supplier: SupplierDTO; purchaseHistory: SupplierPurchaseHistoryItem[] }> {
  const rows = await ctx.db
    .select()
    .from(suppliers)
    .where(eq(suppliers.id, id))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Fornecedor não encontrado.');
  }

  const [purchaseRows, payableRows] = await Promise.all([
    ctx.db
      .select()
      .from(purchases)
      .where(eq(purchases.supplierId, id))
      .orderBy(desc(purchases.purchaseDate)),
    ctx.db
      .select()
      .from(accountsPayable)
      .where(eq(accountsPayable.supplierId, id)),
  ]);

  let receivedPurchasesCount = 0;
  let totalPurchasedCents = 0;
  for (const p of purchaseRows) {
    if (p.status === 'received') {
      receivedPurchasesCount += 1;
      totalPurchasedCents += p.totalCents;
    }
  }

  let openPayableCents = 0;
  for (const ap of payableRows) {
    if (ap.status === 'cancelled' || ap.status === 'paid') continue;
    openPayableCents += Math.max(
      0,
      ap.originalAmountCents - ap.paidAmountCents - ap.creditedAmountCents
    );
  }

  return {
    supplier: mapSupplierRow(rows[0], {
      purchasesCount: purchaseRows.length,
      receivedPurchasesCount,
      totalPurchasedCents,
      openPayableCents,
    }),
    purchaseHistory: purchaseRows.map((p) => ({
      id: p.id,
      documentNumber: p.documentNumber ?? '',
      purchaseDate: p.purchaseDate.toISOString(),
      receivedAt: p.receivedAt ? p.receivedAt.toISOString() : null,
      status: p.status,
      paymentMode: p.paymentMode,
      installmentsCount: p.installmentsCount,
      totalCents: p.totalCents,
      total: centsToReais(p.totalCents),
    })),
  };
}

export async function createSupplier(
  ctx: DatabaseContext,
  input: {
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
): Promise<SupplierDTO> {
  const normalizedDoc =
    input.document && input.document.trim() !== '' ? input.document.trim() : null;

  if (normalizedDoc) {
    const dup = await ctx.db
      .select({ id: suppliers.id, name: suppliers.name })
      .from(suppliers)
      .where(eq(suppliers.document, normalizedDoc))
      .limit(1);
    if (dup.length > 0) {
      throw new AppError(
        409,
        'DUPLICATE_SUPPLIER_DOCUMENT',
        `CPF/CNPJ "${normalizedDoc}" já está cadastrado para "${dup[0].name}".`
      );
    }
  }

  const now = new Date();
  const [created] = await ctx.db
    .insert(suppliers)
    .values({
      id: input.id ?? makeId('sup'),
      name: input.name.trim(),
      tradeName: input.tradeName ?? null,
      document: normalizedDoc,
      phone: input.phone ?? null,
      whatsapp: input.whatsapp ?? null,
      email: input.email ?? null,
      addressStreet: input.addressStreet ?? null,
      addressNumber: input.addressNumber ?? null,
      addressComplement: input.addressComplement ?? null,
      addressNeighborhood: input.addressNeighborhood ?? null,
      addressCity: input.addressCity ?? null,
      addressState: input.addressState ?? null,
      addressZip: input.addressZip ?? null,
      notes: input.notes ?? null,
      active: input.active ?? true,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return mapSupplierRow(created);
}

export async function updateSupplier(
  ctx: DatabaseContext,
  id: string,
  input: {
    name?: string;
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
): Promise<SupplierDTO> {
  const existingRows = await ctx.db
    .select()
    .from(suppliers)
    .where(eq(suppliers.id, id))
    .limit(1);

  if (existingRows.length === 0) {
    throw new AppError(404, 'SUPPLIER_NOT_FOUND', 'Fornecedor não encontrado.');
  }

  const current = existingRows[0];
  let nextDoc = current.document;
  if (input.document !== undefined) {
    nextDoc = input.document && input.document.trim() !== '' ? input.document.trim() : null;
    if (nextDoc) {
      const dup = await ctx.db
        .select({ id: suppliers.id, name: suppliers.name })
        .from(suppliers)
        .where(and(eq(suppliers.document, nextDoc), ne(suppliers.id, id)))
        .limit(1);
      if (dup.length > 0) {
        throw new AppError(
          409,
          'DUPLICATE_SUPPLIER_DOCUMENT',
          `CPF/CNPJ "${nextDoc}" já está cadastrado para "${dup[0].name}".`
        );
      }
    }
  }

  const [updated] = await ctx.db
    .update(suppliers)
    .set({
      name: input.name !== undefined ? input.name.trim() : current.name,
      tradeName: input.tradeName !== undefined ? input.tradeName : current.tradeName,
      document: nextDoc,
      phone: input.phone !== undefined ? input.phone : current.phone,
      whatsapp: input.whatsapp !== undefined ? input.whatsapp : current.whatsapp,
      email: input.email !== undefined ? input.email : current.email,
      addressStreet:
        input.addressStreet !== undefined ? input.addressStreet : current.addressStreet,
      addressNumber:
        input.addressNumber !== undefined ? input.addressNumber : current.addressNumber,
      addressComplement:
        input.addressComplement !== undefined
          ? input.addressComplement
          : current.addressComplement,
      addressNeighborhood:
        input.addressNeighborhood !== undefined
          ? input.addressNeighborhood
          : current.addressNeighborhood,
      addressCity: input.addressCity !== undefined ? input.addressCity : current.addressCity,
      addressState:
        input.addressState !== undefined ? input.addressState : current.addressState,
      addressZip: input.addressZip !== undefined ? input.addressZip : current.addressZip,
      notes: input.notes !== undefined ? input.notes : current.notes,
      active: input.active !== undefined ? input.active : current.active,
      updatedAt: new Date(),
    })
    .where(eq(suppliers.id, id))
    .returning();

  const detail = await getSupplierById(ctx, updated.id);
  return detail.supplier;
}

export async function archiveOrDeleteSupplier(
  ctx: DatabaseContext,
  id: string,
  options: { hard?: boolean } = {}
): Promise<{ supplier: SupplierDTO; archived: boolean; physicallyDeleted: boolean }> {
  const { supplier } = await getSupplierById(ctx, id);

  const [hasPurchases, hasPayables, hasReturns] = await Promise.all([
    ctx.db
      .select({ id: purchases.id })
      .from(purchases)
      .where(eq(purchases.supplierId, id))
      .limit(1),
    ctx.db
      .select({ id: accountsPayable.id })
      .from(accountsPayable)
      .where(eq(accountsPayable.supplierId, id))
      .limit(1),
    ctx.db
      .select({ id: purchaseReturns.id })
      .from(purchaseReturns)
      .where(eq(purchaseReturns.supplierId, id))
      .limit(1),
  ]);

  const hasHistory =
    hasPurchases.length > 0 || hasPayables.length > 0 || hasReturns.length > 0;

  if (options.hard) {
    if (hasHistory) {
      throw new AppError(
        409,
        'SUPPLIER_HAS_HISTORY',
        'Não é possível excluir fisicamente um fornecedor com histórico de compras, contas a pagar ou devoluções. Inative o fornecedor em vez de excluí-lo.'
      );
    }
    await ctx.db.delete(suppliers).where(eq(suppliers.id, id));
    return { supplier, archived: false, physicallyDeleted: true };
  }

  const archived = await updateSupplier(ctx, id, { active: false });
  return { supplier: archived, archived: true, physicallyDeleted: false };
}

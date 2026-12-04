import { and, desc, eq, gte, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  customerCreditLedger,
  customerCreditLimitLogs,
  customerInteractions,
  customerReceivablePayments,
  customerReceivableReversals,
  customerReceivables,
  customers,
  financialEntries,
  receivableRenegotiations,
  saleItems,
  saleReturns,
  sales,
  payments,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { centsToReais } from '../utils/money';
import {
  buildFormattedAddress,
  normalizeDocumentDigits,
  validateCustomerDocument,
} from '../utils/validators';
import { makeId } from './categories.service';
import { isPgUniqueViolation, toLocalIsoDate } from './cash.service';
import { recordAuditLog, type OperatorDTO } from './operators.service';

export interface CustomerInteractionDTO {
  id: string;
  customerId: string;
  interactionType: string;
  summary: string;
  details: string;
  operatorId: string | null;
  operatorName: string;
  createdAt: string;
}

export interface CustomerCreditLimitLogDTO {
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

export interface CustomerDTO {
  id: string;
  personType: 'pf' | 'pj' | string;
  name: string;
  tradeName: string;
  document: string;
  birthDate: string | null;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  addressZip: string;
  addressStreet: string;
  addressNumber: string;
  addressComplement: string;
  addressNeighborhood: string;
  addressCity: string;
  addressState: string;
  notes: string;
  creditLimitCents: number;
  creditLimit: number;
  storeCreditCents: number;
  storeCredit: number;
  openReceivablesCents: number;
  openReceivables: number;
  overdueReceivablesCents: number;
  overdueReceivables: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerCreditLedgerDTO {
  id: string;
  customerId: string;
  entryType: string;
  amountCents: number;
  amount: number;
  balanceAfterCents: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  note: string;
  createdAt: string;
}

export interface CustomerReceivablePaymentDTO {
  id: string;
  receivableId: string;
  paymentDate: string;
  method: string;
  amountCents: number;
  amount: number;
  principalCents: number;
  principal: number;
  interestCents: number;
  interest: number;
  fineCents: number;
  fine: number;
  discountCents: number;
  discount: number;
  operatorId: string | null;
  operatorName: string | null;
  note: string;
  reversed: boolean;
  reversal: {
    id: string;
    reason: string;
    operatorName: string;
    createdAt: string;
  } | null;
  createdAt: string;
}

export interface CustomerReceivableDTO {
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
  status: string;
  paidAt: string | null;
  notes: string;
  renegotiatedFromId: string | null;
  renegotiatedIntoId: string | null;
  payments: CustomerReceivablePaymentDTO[];
  createdAt: string;
  updatedAt: string;
}

export function addDaysToIsoDate(isoDate: string, daysToAdd: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysToAdd));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function resolveEffectiveReceivableStatus(
  row: { status: string; dueDate: string; originalAmountCents: number; paidAmountCents: number },
  todayIso: string
): { effectiveStatus: string; remainingCents: number } {
  const remainingCents = Math.max(0, row.originalAmountCents - row.paidAmountCents);
  if (row.status === 'cancelled') {
    return { effectiveStatus: 'cancelled', remainingCents: 0 };
  }
  if (row.status === 'renegotiated') {
    return { effectiveStatus: 'renegotiated', remainingCents: 0 };
  }
  if (remainingCents === 0 || row.status === 'paid') {
    return { effectiveStatus: 'paid', remainingCents: 0 };
  }
  if (row.dueDate < todayIso) {
    return { effectiveStatus: 'overdue', remainingCents };
  }
  if (row.paidAmountCents > 0) {
    return { effectiveStatus: 'partial', remainingCents };
  }
  return { effectiveStatus: 'pending', remainingCents };
}

function mapCustomer(
  row: typeof customers.$inferSelect,
  openReceivablesCents = 0,
  overdueReceivablesCents = 0
): CustomerDTO {
  return {
    id: row.id,
    personType: row.personType ?? 'pf',
    name: row.name,
    tradeName: row.tradeName ?? '',
    document: row.document ?? '',
    birthDate: row.birthDate ?? null,
    phone: row.phone ?? '',
    whatsapp: row.whatsapp ?? '',
    email: row.email ?? '',
    address: row.address ?? '',
    addressZip: row.addressZip ?? '',
    addressStreet: row.addressStreet ?? '',
    addressNumber: row.addressNumber ?? '',
    addressComplement: row.addressComplement ?? '',
    addressNeighborhood: row.addressNeighborhood ?? '',
    addressCity: row.addressCity ?? '',
    addressState: row.addressState ?? '',
    notes: row.notes ?? '',
    creditLimitCents: row.creditLimitCents,
    creditLimit: centsToReais(row.creditLimitCents),
    storeCreditCents: row.storeCreditCents,
    storeCredit: centsToReais(row.storeCreditCents),
    openReceivablesCents,
    openReceivables: centsToReais(openReceivablesCents),
    overdueReceivablesCents,
    overdueReceivables: centsToReais(overdueReceivablesCents),
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listCustomers(
  ctx: DatabaseContext,
  options: {
    includeInactive?: boolean;
    status?: 'active' | 'inactive' | 'all';
    search?: string;
    personType?: 'pf' | 'pj' | 'all';
  } = {}
): Promise<CustomerDTO[]> {
  const conditions = [];
  const statusFilter =
    options.status ?? (options.includeInactive ? 'all' : 'active');
  if (statusFilter === 'active') {
    conditions.push(eq(customers.active, true));
  } else if (statusFilter === 'inactive') {
    conditions.push(eq(customers.active, false));
  }
  if (options.personType && options.personType !== 'all') {
    conditions.push(eq(customers.personType, options.personType));
  }
  if (options.search && options.search.trim().length > 0) {
    const q = `%${options.search.trim()}%`;
    const digits = normalizeDocumentDigits(options.search);
    const searchOr = [
      ilike(customers.name, q),
      ilike(customers.tradeName, q),
      ilike(customers.document, q),
      ilike(customers.phone, q),
      ilike(customers.whatsapp, q),
      ilike(customers.email, q),
    ];
    if (digits) {
      searchOr.push(ilike(customers.document, `%${digits}%`));
    }
    conditions.push(or(...searchOr));
  }

  const todayIso = toLocalIsoDate(new Date());
  const [rows, recRows] = await Promise.all([
    ctx.db
      .select()
      .from(customers)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(customers.name),
    ctx.db.select().from(customerReceivables),
  ]);

  const openByCust = new Map<string, number>();
  const overdueByCust = new Map<string, number>();
  for (const r of recRows) {
    const { effectiveStatus, remainingCents } = resolveEffectiveReceivableStatus(r, todayIso);
    if (remainingCents <= 0) continue;
    openByCust.set(r.customerId, (openByCust.get(r.customerId) ?? 0) + remainingCents);
    if (effectiveStatus === 'overdue') {
      overdueByCust.set(r.customerId, (overdueByCust.get(r.customerId) ?? 0) + remainingCents);
    }
  }

  return rows.map((row) =>
    mapCustomer(
      row,
      openByCust.get(row.id) ?? 0,
      overdueByCust.get(row.id) ?? 0
    )
  );
}

export async function listCustomersPaginated(
  ctx: DatabaseContext,
  options: {
    includeInactive?: boolean;
    status?: 'active' | 'inactive' | 'all';
    search?: string;
    personType?: 'pf' | 'pj' | 'all';
    page?: number;
    pageSize?: number;
    sortBy?: 'name' | 'createdAt' | 'creditLimit' | 'openReceivables';
    sortDir?: 'asc' | 'desc';
  } = {}
): Promise<{
  customers: CustomerDTO[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}> {
  const all = await listCustomers(ctx, options);
  const sortBy = options.sortBy ?? 'name';
  const sortDir = options.sortDir ?? 'asc';
  const dir = sortDir === 'desc' ? -1 : 1;

  all.sort((a, b) => {
    if (sortBy === 'createdAt') {
      return (a.createdAt.localeCompare(b.createdAt)) * dir;
    }
    if (sortBy === 'creditLimit') {
      return (a.creditLimitCents - b.creditLimitCents) * dir;
    }
    if (sortBy === 'openReceivables') {
      return (a.openReceivablesCents - b.openReceivablesCents) * dir;
    }
    return a.name.localeCompare(b.name, 'pt-BR') * dir;
  });

  const total = all.length;
  const pageSize = Math.min(Math.max(options.pageSize ?? 50, 1), 500);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(options.page ?? 1, 1), totalPages);
  const start = (page - 1) * pageSize;
  const paginated = options.page || options.pageSize ? all.slice(start, start + pageSize) : all;

  return {
    customers: paginated,
    pagination: {
      page,
      pageSize: options.page || options.pageSize ? pageSize : Math.max(total, 1),
      total,
      totalPages: options.page || options.pageSize ? totalPages : 1,
    },
  };
}

export async function getCustomerById(
  ctx: DatabaseContext,
  id: string
): Promise<{
  customer: CustomerDTO;
  creditLedger: CustomerCreditLedgerDTO[];
  creditLimitLogs: CustomerCreditLimitLogDTO[];
  interactions: CustomerInteractionDTO[];
  receivables: CustomerReceivableDTO[];
}> {
  const rows = await ctx.db.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (rows.length === 0) {
    throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente não encontrado.');
  }

  const [ledgerRows, limitLogRows, interactionRows, receivables] = await Promise.all([
    ctx.db
      .select()
      .from(customerCreditLedger)
      .where(eq(customerCreditLedger.customerId, id))
      .orderBy(desc(customerCreditLedger.createdAt))
      .limit(100),
    ctx.db
      .select()
      .from(customerCreditLimitLogs)
      .where(eq(customerCreditLimitLogs.customerId, id))
      .orderBy(desc(customerCreditLimitLogs.createdAt))
      .limit(100),
    ctx.db
      .select()
      .from(customerInteractions)
      .where(eq(customerInteractions.customerId, id))
      .orderBy(desc(customerInteractions.createdAt))
      .limit(200),
    listCustomerReceivables(ctx, { customerId: id }),
  ]);

  const openCents = receivables
    .filter((r) => r.status !== 'paid' && r.status !== 'cancelled' && r.status !== 'renegotiated')
    .reduce((acc, r) => acc + r.remainingCents, 0);
  const overdueCents = receivables
    .filter((r) => r.status === 'overdue')
    .reduce((acc, r) => acc + r.remainingCents, 0);

  return {
    customer: mapCustomer(rows[0], openCents, overdueCents),
    creditLedger: ledgerRows.map((l) => ({
      id: l.id,
      customerId: l.customerId,
      entryType: l.entryType,
      amountCents: l.amountCents,
      amount: centsToReais(l.amountCents),
      balanceAfterCents: l.balanceAfterCents,
      balanceAfter: centsToReais(l.balanceAfterCents),
      referenceType: l.referenceType,
      referenceId: l.referenceId,
      note: l.note ?? '',
      createdAt: l.createdAt.toISOString(),
    })),
    creditLimitLogs: limitLogRows.map((l) => ({
      id: l.id,
      customerId: l.customerId,
      previousLimitCents: l.previousLimitCents,
      previousLimit: centsToReais(l.previousLimitCents),
      newLimitCents: l.newLimitCents,
      newLimit: centsToReais(l.newLimitCents),
      reason: l.reason,
      operatorId: l.operatorId,
      operatorName: l.operatorName,
      createdAt: l.createdAt.toISOString(),
    })),
    interactions: interactionRows.map((i) => ({
      id: i.id,
      customerId: i.customerId,
      interactionType: i.interactionType,
      summary: i.summary,
      details: i.details ?? '',
      operatorId: i.operatorId,
      operatorName: i.operatorName,
      createdAt: i.createdAt.toISOString(),
    })),
    receivables,
  };
}

async function assertUniqueCustomerDocument(
  executor: DatabaseContext['db'],
  formattedDoc: string | null,
  excludeId?: string
): Promise<void> {
  if (!formattedDoc) return;
  const digits = normalizeDocumentDigits(formattedDoc);
  const allWithDocs = await executor
    .select({ id: customers.id, name: customers.name, document: customers.document })
    .from(customers)
    .where(excludeId ? ne(customers.id, excludeId) : undefined);

  for (const row of allWithDocs) {
    if (!row.document) continue;
    if (
      row.document === formattedDoc ||
      (digits && normalizeDocumentDigits(row.document) === digits)
    ) {
      throw new AppError(
        409,
        'DUPLICATE_CUSTOMER_DOCUMENT',
        `CPF/CNPJ "${formattedDoc}" já está cadastrado para "${row.name}".`
      );
    }
  }
}

export async function createCustomer(
  ctx: DatabaseContext,
  input: {
    id?: string;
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
    active: boolean;
  },
  actor?: OperatorDTO | null
): Promise<CustomerDTO> {
  const personType = input.personType ?? 'pf';
  const docCheck = validateCustomerDocument(input.document, personType);
  if (!docCheck.valid) {
    throw new AppError(400, 'INVALID_CUSTOMER_DOCUMENT', docCheck.error ?? 'CPF/CNPJ inválido.');
  }
  const normalizedDoc = docCheck.formatted;
  await assertUniqueCustomerDocument(ctx.db, normalizedDoc);

  const syncedAddress = buildFormattedAddress(input);
  const now = new Date();
  const id = input.id ?? makeId('cli');

  const created = await ctx.db.transaction(async (tx) => {
    const [row] = await tx
      .insert(customers)
      .values({
        id,
        personType,
        name: input.name.trim(),
        tradeName: input.tradeName ?? null,
        document: normalizedDoc,
        birthDate: input.birthDate ?? null,
        phone: input.phone ?? null,
        whatsapp: input.whatsapp ?? null,
        email: input.email ?? null,
        address: syncedAddress,
        addressZip: input.addressZip ?? null,
        addressStreet: input.addressStreet ?? null,
        addressNumber: input.addressNumber ?? null,
        addressComplement: input.addressComplement ?? null,
        addressNeighborhood: input.addressNeighborhood ?? null,
        addressCity: input.addressCity ?? null,
        addressState: input.addressState ?? null,
        notes: input.notes ?? null,
        creditLimitCents: input.creditLimitCents,
        storeCreditCents: 0,
        active: input.active,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (input.creditLimitCents > 0) {
      await tx.insert(customerCreditLimitLogs).values({
        id: makeId('ccl'),
        customerId: row.id,
        previousLimitCents: 0,
        newLimitCents: input.creditLimitCents,
        reason: input.creditLimitReason?.trim() || 'Limite inicial no cadastro do cliente',
        operatorId: actor?.id ?? null,
        operatorName: actor?.name ?? 'Sistema',
        createdAt: now,
      });
    }

    await recordAuditLog(tx, {
      module: 'customers',
      action: 'customer_created',
      entityType: 'customer',
      entityId: row.id,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? 'Sistema',
      summary: `Cliente "${row.name}" (${personType.toUpperCase()}) cadastrado`,
      newValues: {
        name: row.name,
        personType,
        document: normalizedDoc,
        creditLimitCents: row.creditLimitCents,
      },
    });

    return row;
  });

  return mapCustomer(created, 0, 0);
}

export async function updateCustomer(
  ctx: DatabaseContext,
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
  }>,
  actor?: OperatorDTO | null
): Promise<CustomerDTO> {
  const existingRows = await ctx.db.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (existingRows.length === 0) {
    throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente não encontrado.');
  }
  const current = existingRows[0];
  const nextPersonType = (input.personType ?? current.personType ?? 'pf') as 'pf' | 'pj';

  let nextDocument = current.document;
  if (input.document !== undefined) {
    const docCheck = validateCustomerDocument(input.document, nextPersonType);
    if (!docCheck.valid) {
      throw new AppError(400, 'INVALID_CUSTOMER_DOCUMENT', docCheck.error ?? 'CPF/CNPJ inválido.');
    }
    nextDocument = docCheck.formatted;
    await assertUniqueCustomerDocument(ctx.db, nextDocument, id);
  } else if (input.personType && current.document) {
    const docCheck = validateCustomerDocument(current.document, nextPersonType);
    if (!docCheck.valid) {
      throw new AppError(400, 'INVALID_CUSTOMER_DOCUMENT', docCheck.error ?? 'CPF/CNPJ incompatível com o tipo de pessoa.');
    }
  }

  const nextAddressFields = {
    address: input.address !== undefined ? input.address : current.address,
    addressZip: input.addressZip !== undefined ? input.addressZip : current.addressZip,
    addressStreet: input.addressStreet !== undefined ? input.addressStreet : current.addressStreet,
    addressNumber: input.addressNumber !== undefined ? input.addressNumber : current.addressNumber,
    addressComplement:
      input.addressComplement !== undefined ? input.addressComplement : current.addressComplement,
    addressNeighborhood:
      input.addressNeighborhood !== undefined
        ? input.addressNeighborhood
        : current.addressNeighborhood,
    addressCity: input.addressCity !== undefined ? input.addressCity : current.addressCity,
    addressState: input.addressState !== undefined ? input.addressState : current.addressState,
  };
  const syncedAddress = buildFormattedAddress(nextAddressFields);
  const nextCreditLimit = input.creditLimitCents ?? current.creditLimitCents;
  const now = new Date();

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(customers)
      .set({
        personType: nextPersonType,
        name: input.name !== undefined ? input.name.trim() : current.name,
        tradeName: input.tradeName !== undefined ? input.tradeName : current.tradeName,
        document: nextDocument,
        birthDate: input.birthDate !== undefined ? input.birthDate : current.birthDate,
        phone: input.phone !== undefined ? input.phone : current.phone,
        whatsapp: input.whatsapp !== undefined ? input.whatsapp : current.whatsapp,
        email: input.email !== undefined ? input.email : current.email,
        address: syncedAddress,
        addressZip: nextAddressFields.addressZip,
        addressStreet: nextAddressFields.addressStreet,
        addressNumber: nextAddressFields.addressNumber,
        addressComplement: nextAddressFields.addressComplement,
        addressNeighborhood: nextAddressFields.addressNeighborhood,
        addressCity: nextAddressFields.addressCity,
        addressState: nextAddressFields.addressState,
        notes: input.notes !== undefined ? input.notes : current.notes,
        creditLimitCents: nextCreditLimit,
        active: input.active ?? current.active,
        updatedAt: now,
      })
      .where(eq(customers.id, id));

    if (nextCreditLimit !== current.creditLimitCents) {
      await tx.insert(customerCreditLimitLogs).values({
        id: makeId('ccl'),
        customerId: id,
        previousLimitCents: current.creditLimitCents,
        newLimitCents: nextCreditLimit,
        reason: input.creditLimitReason?.trim() || 'Alteração cadastral de limite de crédito',
        operatorId: actor?.id ?? null,
        operatorName: actor?.name ?? 'Sistema',
        createdAt: now,
      });
    }

    await recordAuditLog(tx, {
      module: 'customers',
      action: 'customer_updated',
      entityType: 'customer',
      entityId: id,
      operatorId: actor?.id ?? null,
      operatorName: actor?.name ?? 'Sistema',
      summary: `Cadastro do cliente "${input.name?.trim() ?? current.name}" atualizado`,
      previousValues: {
        name: current.name,
        document: current.document,
        creditLimitCents: current.creditLimitCents,
        active: current.active,
      },
      newValues: {
        name: input.name?.trim() ?? current.name,
        document: nextDocument,
        creditLimitCents: nextCreditLimit,
        active: input.active ?? current.active,
      },
    });
  });

  const detail = await getCustomerById(ctx, id);
  return detail.customer;
}

export async function updateCustomerCreditLimit(
  ctx: DatabaseContext,
  id: string,
  input: {
    creditLimitCents: number;
    reason: string;
    operatorId?: string | null;
    operatorName?: string | null;
  }
): Promise<CustomerDTO> {
  const existingRows = await ctx.db.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (existingRows.length === 0) {
    throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente não encontrado.');
  }
  const current = existingRows[0];
  const now = new Date();

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(customers)
      .set({
        creditLimitCents: input.creditLimitCents,
        updatedAt: now,
      })
      .where(eq(customers.id, id));

    await tx.insert(customerCreditLimitLogs).values({
      id: makeId('ccl'),
      customerId: id,
      previousLimitCents: current.creditLimitCents,
      newLimitCents: input.creditLimitCents,
      reason: input.reason.trim(),
      operatorId: input.operatorId ?? null,
      operatorName: input.operatorName?.trim() || 'Sistema',
      createdAt: now,
    });

    await recordAuditLog(tx, {
      module: 'crediario',
      action: 'customer_credit_limit_updated',
      entityType: 'customer',
      entityId: id,
      operatorId: input.operatorId ?? null,
      operatorName: input.operatorName?.trim() || 'Sistema',
      summary: `Limite de crédito de "${current.name}" alterado de R$ ${centsToReais(current.creditLimitCents).toFixed(2)} para R$ ${centsToReais(input.creditLimitCents).toFixed(2)}`,
      previousValues: { creditLimitCents: current.creditLimitCents },
      newValues: { creditLimitCents: input.creditLimitCents },
      reason: input.reason.trim(),
    });
  });

  const detail = await getCustomerById(ctx, id);
  return detail.customer;
}

export async function archiveOrDeleteCustomer(
  ctx: DatabaseContext,
  id: string,
  options: { hard?: boolean; actor?: OperatorDTO | null } = {}
): Promise<{ customer: CustomerDTO | null; archived: boolean; physicallyDeleted: boolean }> {
  const detail = await getCustomerById(ctx, id);

  if (options.hard) {
    const [hasSales, hasReceivables, hasCreditLedger, hasInteractions, hasLimitLogs] =
      await Promise.all([
        ctx.db.select({ id: sales.id }).from(sales).where(eq(sales.customerId, id)).limit(1),
        ctx.db
          .select({ id: customerReceivables.id })
          .from(customerReceivables)
          .where(eq(customerReceivables.customerId, id))
          .limit(1),
        ctx.db
          .select({ id: customerCreditLedger.id })
          .from(customerCreditLedger)
          .where(eq(customerCreditLedger.customerId, id))
          .limit(1),
        ctx.db
          .select({ id: customerInteractions.id })
          .from(customerInteractions)
          .where(eq(customerInteractions.customerId, id))
          .limit(1),
        ctx.db
          .select({ id: customerCreditLimitLogs.id })
          .from(customerCreditLimitLogs)
          .where(eq(customerCreditLimitLogs.customerId, id))
          .limit(1),
      ]);

    if (
      hasSales.length > 0 ||
      hasReceivables.length > 0 ||
      hasCreditLedger.length > 0 ||
      hasInteractions.length > 0 ||
      hasLimitLogs.length > 0
    ) {
      throw new AppError(
        409,
        'CUSTOMER_HAS_HISTORY',
        'Não é possível excluir fisicamente este cliente pois ele possui histórico de vendas, crediário, crédito ou atendimentos. Inative o cliente em vez de excluí-lo.'
      );
    }

    await ctx.db.transaction(async (tx) => {
      await tx.delete(customers).where(eq(customers.id, id));
      await recordAuditLog(tx, {
        module: 'customers',
        action: 'customer_deleted',
        entityType: 'customer',
        entityId: id,
        operatorId: options.actor?.id ?? null,
        operatorName: options.actor?.name ?? 'Sistema',
        summary: `Cliente "${detail.customer.name}" excluído fisicamente (sem histórico)`,
        previousValues: { name: detail.customer.name, document: detail.customer.document },
      });
    });

    return { customer: detail.customer, archived: false, physicallyDeleted: true };
  }

  const archived = await updateCustomer(ctx, id, { active: false }, options.actor);
  return { customer: archived, archived: true, physicallyDeleted: false };
}

export async function listCustomerInteractions(
  ctx: DatabaseContext,
  customerId: string
): Promise<CustomerInteractionDTO[]> {
  const exists = await ctx.db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);
  if (exists.length === 0) {
    throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente não encontrado.');
  }

  const rows = await ctx.db
    .select()
    .from(customerInteractions)
    .where(eq(customerInteractions.customerId, customerId))
    .orderBy(desc(customerInteractions.createdAt));

  return rows.map((i) => ({
    id: i.id,
    customerId: i.customerId,
    interactionType: i.interactionType,
    summary: i.summary,
    details: i.details ?? '',
    operatorId: i.operatorId,
    operatorName: i.operatorName,
    createdAt: i.createdAt.toISOString(),
  }));
}

export async function addCustomerInteraction(
  ctx: DatabaseContext,
  customerId: string,
  input: {
    interactionType: 'note' | 'call' | 'whatsapp' | 'visit' | 'collection' | 'other';
    summary: string;
    details?: string | null;
    operatorId?: string | null;
    operatorName?: string | null;
  }
): Promise<CustomerInteractionDTO> {
  const custRows = await ctx.db
    .select({ id: customers.id, name: customers.name })
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);
  if (custRows.length === 0) {
    throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente não encontrado.');
  }

  const now = new Date();
  const id = makeId('cint');
  const opName = input.operatorName?.trim() || 'Operador';

  const [created] = await ctx.db.transaction(async (tx) => {
    const inserted = await tx
      .insert(customerInteractions)
      .values({
        id,
        customerId,
        interactionType: input.interactionType,
        summary: input.summary.trim(),
        details: input.details ?? null,
        operatorId: input.operatorId ?? null,
        operatorName: opName,
        createdAt: now,
      })
      .returning();

    await recordAuditLog(tx, {
      module: 'customers',
      action: 'customer_interaction_added',
      entityType: 'customer',
      entityId: customerId,
      operatorId: input.operatorId ?? null,
      operatorName: opName,
      summary: `Atendimento registrado para "${custRows[0].name}": ${input.summary.trim()}`,
    });

    return inserted;
  });

  return {
    id: created.id,
    customerId: created.customerId,
    interactionType: created.interactionType,
    summary: created.summary,
    details: created.details ?? '',
    operatorId: created.operatorId,
    operatorName: created.operatorName,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function getCustomerCrmProfile(
  ctx: DatabaseContext,
  customerId: string,
  options: { startDate?: string; endDate?: string } = {}
): Promise<{
  customer: CustomerDTO;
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
  receivables: CustomerReceivableDTO[];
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
  creditLedger: CustomerCreditLedgerDTO[];
  creditLimitLogs: CustomerCreditLimitLogDTO[];
  interactions: CustomerInteractionDTO[];
}> {
  const detail = await getCustomerById(ctx, customerId);

  const saleConditions = [eq(sales.customerId, customerId)];
  if (options.startDate) {
    saleConditions.push(gte(sales.soldAt, new Date(`${options.startDate}T00:00:00.000Z`)));
  }
  if (options.endDate) {
    saleConditions.push(sql`${sales.soldAt} <= ${new Date(`${options.endDate}T23:59:59.999Z`)}`);
  }

  const [saleRows, returnRows, renegRows] = await Promise.all([
    ctx.db
      .select()
      .from(sales)
      .where(and(...saleConditions))
      .orderBy(desc(sales.soldAt)),
    ctx.db
      .select()
      .from(saleReturns)
      .where(eq(saleReturns.customerId, customerId))
      .orderBy(desc(saleReturns.createdAt)),
    ctx.db
      .select()
      .from(receivableRenegotiations)
      .where(eq(receivableRenegotiations.customerId, customerId))
      .orderBy(desc(receivableRenegotiations.createdAt)),
  ]);

  const saleIds = saleRows.map((s) => s.id);
  const [saleItemRows, paymentRows] =
    saleIds.length > 0
      ? await Promise.all([
          ctx.db.select().from(saleItems).where(inArray(saleItems.saleId, saleIds)),
          ctx.db.select().from(payments).where(inArray(payments.saleId, saleIds)),
        ])
      : [[], []];

  const itemsBySale = new Map<string, (typeof saleItemRows)[number][]>();
  for (const si of saleItemRows) {
    const list = itemsBySale.get(si.saleId) ?? [];
    list.push(si);
    itemsBySale.set(si.saleId, list);
  }
  const paysBySale = new Map<string, (typeof paymentRows)[number][]>();
  for (const p of paymentRows) {
    const list = paysBySale.get(p.saleId) ?? [];
    list.push(p);
    paysBySale.set(p.saleId, list);
  }

  const validSales = saleRows.filter((s) => s.status !== 'cancelled');
  const cancelledSalesCount = saleRows.length - validSales.length;
  const totalSpentCents = validSales.reduce(
    (acc, s) => acc + Math.max(0, s.totalCents - s.returnedCents),
    0
  );
  const averageTicketCents =
    validSales.length > 0 ? Math.round(totalSpentCents / validSales.length) : 0;
  const lastPurchaseDate = validSales[0]?.soldAt ?? null;
  const daysSinceLastPurchase = lastPurchaseDate
    ? Math.max(0, Math.floor((Date.now() - lastPurchaseDate.getTime()) / 86400000))
    : null;
  const totalReturnedCents = saleRows.reduce((acc, s) => acc + s.returnedCents, 0);

  const openReceivablesCents = detail.receivables
    .filter((r) => r.status !== 'paid' && r.status !== 'cancelled' && r.status !== 'renegotiated')
    .reduce((acc, r) => acc + r.remainingCents, 0);
  const overdueReceivablesCents = detail.receivables
    .filter((r) => r.status === 'overdue')
    .reduce((acc, r) => acc + r.remainingCents, 0);
  const paidReceivablesCents = detail.receivables.reduce((acc, r) => acc + r.paidAmountCents, 0);

  let classification: 'active' | 'inactive' | 'recurrent' | 'delinquent' = 'active';
  if (overdueReceivablesCents > 0) {
    classification = 'delinquent';
  } else if (
    !detail.customer.active ||
    (daysSinceLastPurchase !== null && daysSinceLastPurchase > 90)
  ) {
    classification = 'inactive';
  } else if (validSales.length >= 3) {
    classification = 'recurrent';
  }

  return {
    customer: detail.customer,
    classification,
    kpis: {
      totalSalesCount: saleRows.length,
      nonCancelledSalesCount: validSales.length,
      cancelledSalesCount,
      totalSpentCents,
      totalSpent: centsToReais(totalSpentCents),
      averageTicketCents,
      averageTicket: centsToReais(averageTicketCents),
      lastPurchaseAt: lastPurchaseDate ? lastPurchaseDate.toISOString() : null,
      daysSinceLastPurchase,
      totalReturnedCents,
      totalReturned: centsToReais(totalReturnedCents),
      openReceivablesCents,
      openReceivables: centsToReais(openReceivablesCents),
      overdueReceivablesCents,
      overdueReceivables: centsToReais(overdueReceivablesCents),
      paidReceivablesCents,
      paidReceivables: centsToReais(paidReceivablesCents),
      storeCreditCents: detail.customer.storeCreditCents,
      storeCredit: centsToReais(detail.customer.storeCreditCents),
    },
    salesHistory: saleRows.map((s) => {
      const netTotalCents =
        s.status === 'cancelled' ? 0 : Math.max(0, s.totalCents - s.returnedCents);
      return {
        id: s.id,
        saleNumber: s.saleNumber ?? null,
        soldAt: s.soldAt.toISOString(),
        status: s.status,
        paymentMethod: s.paymentMethod,
        totalCents: s.totalCents,
        total: centsToReais(s.totalCents),
        returnedCents: s.returnedCents,
        netTotalCents,
        netTotal: centsToReais(netTotalCents),
        downPaymentCents: s.downPaymentCents ?? 0,
        financedCents: s.financedCents ?? 0,
        items: (itemsBySale.get(s.id) ?? []).map((si) => ({
          id: si.id,
          productId: si.productId,
          productName: si.productName,
          qty: si.qty,
          returnedQty: si.returnedQty,
          unitPriceCents: si.unitPriceCents,
          lineTotalCents: si.lineTotalCents,
        })),
        payments: (paysBySale.get(s.id) ?? []).map((p) => ({
          id: p.id,
          method: p.method,
          amountCents: p.amountCents,
          paidAt: p.paidAt.toISOString(),
        })),
      };
    }),
    returnsHistory: returnRows.map((r) => ({
      id: r.id,
      saleId: r.saleId,
      returnType: r.returnType,
      reason: r.reason,
      refundMethod: r.refundMethod,
      totalReturnedCents: r.totalReturnedCents,
      createdAt: r.createdAt.toISOString(),
    })),
    receivables: detail.receivables,
    renegotiations: renegRows.map((rn) => ({
      id: rn.id,
      originalRemainingCents: rn.originalRemainingCents,
      discountCents: rn.discountCents,
      interestCents: rn.interestCents,
      newTotalCents: rn.newTotalCents,
      installmentsCount: rn.installmentsCount,
      firstDueDate: rn.firstDueDate,
      intervalDays: rn.intervalDays,
      reason: rn.reason,
      operatorName: rn.operatorName,
      createdAt: rn.createdAt.toISOString(),
    })),
    creditLedger: detail.creditLedger,
    creditLimitLogs: detail.creditLimitLogs,
    interactions: detail.interactions,
  };
}

export async function adjustCustomerStoreCreditInTx(
  tx: DatabaseContext['db'],
  input: {
    customerId: string;
    entryType: 'credit' | 'debit';
    amountCents: number;
    referenceType?: string | null;
    referenceId?: string | null;
    note: string;
  }
): Promise<{ balanceAfterCents: number }> {
  const now = new Date();

  if (input.entryType === 'debit') {
    const updatedRows = await tx
      .update(customers)
      .set({
        storeCreditCents: sql`${customers.storeCreditCents} - ${input.amountCents}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(customers.id, input.customerId),
          gte(customers.storeCreditCents, input.amountCents)
        )
      )
      .returning({ storeCreditCents: customers.storeCreditCents });

    if (updatedRows.length === 0) {
      throw new AppError(
        409,
        'INSUFFICIENT_STORE_CREDIT',
        'Saldo de crédito em loja do cliente é insuficiente para esta operação.'
      );
    }

    const balanceAfterCents = updatedRows[0].storeCreditCents;
    await tx.insert(customerCreditLedger).values({
      id: makeId('ccr'),
      customerId: input.customerId,
      entryType: 'debit',
      amountCents: input.amountCents,
      balanceAfterCents,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      note: input.note,
      createdAt: now,
    });
    return { balanceAfterCents };
  }

  const updatedRows = await tx
    .update(customers)
    .set({
      storeCreditCents: sql`${customers.storeCreditCents} + ${input.amountCents}`,
      updatedAt: now,
    })
    .where(eq(customers.id, input.customerId))
    .returning({ storeCreditCents: customers.storeCreditCents });

  if (updatedRows.length === 0) {
    throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente não encontrado para crédito.');
  }

  const balanceAfterCents = updatedRows[0].storeCreditCents;
  await tx.insert(customerCreditLedger).values({
    id: makeId('ccr'),
    customerId: input.customerId,
    entryType: 'credit',
    amountCents: input.amountCents,
    balanceAfterCents,
    referenceType: input.referenceType ?? null,
    referenceId: input.referenceId ?? null,
    note: input.note,
    createdAt: now,
  });
  return { balanceAfterCents };
}

export async function adjustCustomerCreditManual(
  ctx: DatabaseContext,
  customerId: string,
  input: {
    entryType: 'credit' | 'debit';
    amountCents: number;
    note: string;
    operatorId?: string | null;
    operatorName?: string | null;
  }
): Promise<{ customer: CustomerDTO; balanceAfterCents: number }> {
  const result = await ctx.db.transaction(async (tx) => {
    const res = await adjustCustomerStoreCreditInTx(tx, {
      customerId,
      entryType: input.entryType,
      amountCents: input.amountCents,
      referenceType: 'manual_adjustment',
      referenceId: customerId,
      note: input.note,
    });

    await recordAuditLog(tx, {
      module: 'customers',
      action: input.entryType === 'credit' ? 'customer_credit_add' : 'customer_credit_debit',
      entityType: 'customer',
      entityId: customerId,
      operatorId: input.operatorId ?? null,
      operatorName: input.operatorName?.trim() || 'Operador',
      summary: `Ajuste manual de crédito (${input.entryType}): R$ ${centsToReais(input.amountCents).toFixed(2)}`,
      details: { amountCents: input.amountCents, note: input.note },
      reason: input.note,
    });

    return res;
  });

  const detail = await getCustomerById(ctx, customerId);
  return { customer: detail.customer, balanceAfterCents: result.balanceAfterCents };
}

export async function listCustomerReceivables(
  ctx: DatabaseContext,
  options: { customerId?: string; status?: string } = {}
): Promise<CustomerReceivableDTO[]> {
  const todayIso = toLocalIsoDate(new Date());
  const conditions = [];
  if (options.customerId) {
    conditions.push(eq(customerReceivables.customerId, options.customerId));
  }

  const [rows, custRows, payRows, revRows] = await Promise.all([
    ctx.db
      .select()
      .from(customerReceivables)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(customerReceivables.dueDate, desc(customerReceivables.createdAt)),
    ctx.db.select({ id: customers.id, name: customers.name }).from(customers),
    ctx.db
      .select()
      .from(customerReceivablePayments)
      .orderBy(desc(customerReceivablePayments.paymentDate)),
    ctx.db.select().from(customerReceivableReversals),
  ]);

  const custNameMap = new Map<string, string>();
  for (const c of custRows) custNameMap.set(c.id, c.name);

  const reversalByPayment = new Map<string, (typeof revRows)[number]>();
  for (const rv of revRows) {
    reversalByPayment.set(rv.paymentId, rv);
  }

  const paysByRec = new Map<string, CustomerReceivablePaymentDTO[]>();
  for (const p of payRows) {
    const rev = reversalByPayment.get(p.id) ?? null;
    const principal = p.principalCents > 0 ? p.principalCents : p.amountCents;
    const list = paysByRec.get(p.receivableId) ?? [];
    list.push({
      id: p.id,
      receivableId: p.receivableId,
      paymentDate: p.paymentDate.toISOString(),
      method: p.method,
      amountCents: p.amountCents,
      amount: centsToReais(p.amountCents),
      principalCents: principal,
      principal: centsToReais(principal),
      interestCents: p.interestCents ?? 0,
      interest: centsToReais(p.interestCents ?? 0),
      fineCents: p.fineCents ?? 0,
      fine: centsToReais(p.fineCents ?? 0),
      discountCents: p.discountCents ?? 0,
      discount: centsToReais(p.discountCents ?? 0),
      operatorId: p.operatorId ?? null,
      operatorName: p.operatorName ?? null,
      note: p.note ?? '',
      reversed: Boolean(rev),
      reversal: rev
        ? {
            id: rev.id,
            reason: rev.reason,
            operatorName: rev.operatorName,
            createdAt: rev.createdAt.toISOString(),
          }
        : null,
      createdAt: p.createdAt.toISOString(),
    });
    paysByRec.set(p.receivableId, list);
  }

  let mapped = rows.map((r) => {
    const { effectiveStatus, remainingCents } = resolveEffectiveReceivableStatus(r, todayIso);
    return {
      id: r.id,
      saleId: r.saleId,
      customerId: r.customerId,
      customerName: custNameMap.get(r.customerId) ?? 'Cliente',
      installmentNumber: r.installmentNumber,
      totalInstallments: r.totalInstallments,
      description: r.description,
      dueDate: r.dueDate,
      originalAmountCents: r.originalAmountCents,
      originalAmount: centsToReais(r.originalAmountCents),
      paidAmountCents: r.paidAmountCents,
      paidAmount: centsToReais(r.paidAmountCents),
      remainingCents,
      remaining: centsToReais(remainingCents),
      status: effectiveStatus,
      paidAt: r.paidAt ? r.paidAt.toISOString() : null,
      notes: r.notes ?? '',
      renegotiatedFromId: r.renegotiatedFromId ?? null,
      renegotiatedIntoId: r.renegotiatedIntoId ?? null,
      payments: paysByRec.get(r.id) ?? [],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });

  if (options.status && options.status !== 'all') {
    mapped = mapped.filter((r) => r.status === options.status);
  }

  return mapped;
}

export async function registerReceivablePayment(
  ctx: DatabaseContext,
  receivableId: string,
  input: {
    amountCents?: number;
    principalCents?: number;
    interestCents?: number;
    fineCents?: number;
    discountCents?: number;
    method: string;
    paymentDate?: string;
    note?: string | null;
    operatorId?: string | null;
    operatorName?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<{ receivable: CustomerReceivableDTO; paymentId: string; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(customerReceivablePayments)
      .where(eq(customerReceivablePayments.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const list = await listCustomerReceivables(ctx);
      const found = list.find((r) => r.id === existing[0].receivableId);
      if (found) return { receivable: found, paymentId: existing[0].id, deduplicated: true };
    }
  }

  const now = new Date();
  const paymentDateObj = input.paymentDate ? new Date(input.paymentDate) : now;
  const paymentDateIso = toLocalIsoDate(paymentDateObj);
  const interestCents = Math.max(0, input.interestCents ?? 0);
  const fineCents = Math.max(0, input.fineCents ?? 0);
  const discountCents = Math.max(0, input.discountCents ?? 0);
  const hasExplicitAdjustments = interestCents > 0 || fineCents > 0 || discountCents > 0;
  let createdPaymentId = '';

  try {
    await ctx.db.transaction(async (tx) => {
      const recRows = await tx
        .select()
        .from(customerReceivables)
        .where(eq(customerReceivables.id, receivableId))
        .limit(1);

      if (recRows.length === 0) {
        throw new AppError(404, 'RECEIVABLE_NOT_FOUND', 'Parcela de crediário não encontrada.');
      }

      const rec = recRows[0];
      if (rec.status === 'cancelled') {
        throw new AppError(409, 'RECEIVABLE_CANCELLED', 'Parcela cancelada não pode receber baixa.');
      }
      if (rec.status === 'renegotiated') {
        throw new AppError(
          409,
          'RECEIVABLE_RENEGOTIATED',
          'Parcela já renegociada. Registre o recebimento nas novas parcelas da renegociação.'
        );
      }

      const remainingCents = Math.max(0, rec.originalAmountCents - rec.paidAmountCents);
      if (remainingCents <= 0) {
        throw new AppError(409, 'RECEIVABLE_ALREADY_PAID', 'Esta parcela já foi quitada.');
      }

      const principalCents =
        input.principalCents !== undefined
          ? input.principalCents
          : input.amountCents!;

      if (principalCents <= 0) {
        throw new AppError(400, 'INVALID_RECEIVABLE_PRINCIPAL', 'Valor principal deve ser maior que zero.');
      }
      if (principalCents > remainingCents) {
        throw new AppError(
          400,
          'RECEIVABLE_OVERPAYMENT',
          `Valor principal informado excede o saldo em aberto da parcela (R$ ${centsToReais(remainingCents).toFixed(2)}).`
        );
      }
      if (discountCents > principalCents + interestCents + fineCents) {
        throw new AppError(
          400,
          'INVALID_RECEIVABLE_DISCOUNT',
          'Desconto não pode ser maior ou igual ao valor total com juros e multa.'
        );
      }

      const totalPaidCents = hasExplicitAdjustments || input.principalCents !== undefined
        ? principalCents + interestCents + fineCents - discountCents
        : input.amountCents!;

      if (totalPaidCents <= 0) {
        throw new AppError(400, 'INVALID_RECEIVABLE_TOTAL', 'Valor líquido recebido deve ser maior que zero.');
      }

      const nextPaid = rec.paidAmountCents + principalCents;
      const fullyPaid = nextPaid >= rec.originalAmountCents;
      const paymentId = makeId('crp');
      createdPaymentId = paymentId;

      await tx.insert(customerReceivablePayments).values({
        id: paymentId,
        receivableId: rec.id,
        paymentDate: paymentDateObj,
        method: input.method,
        amountCents: totalPaidCents,
        principalCents,
        interestCents,
        fineCents,
        discountCents,
        operatorId: input.operatorId ?? null,
        operatorName: input.operatorName ?? null,
        note: input.note ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        createdAt: now,
      });

      await tx
        .update(customerReceivables)
        .set({
          paidAmountCents: nextPaid,
          status: fullyPaid ? 'paid' : 'partial',
          paidAt: fullyPaid ? paymentDateObj : null,
          updatedAt: now,
        })
        .where(eq(customerReceivables.id, rec.id));

      const detailParts = [
        `Baixa da parcela ${rec.installmentNumber}/${rec.totalInstallments}`,
        interestCents > 0 ? `Juros: R$ ${centsToReais(interestCents).toFixed(2)}` : null,
        fineCents > 0 ? `Multa: R$ ${centsToReais(fineCents).toFixed(2)}` : null,
        discountCents > 0 ? `Desconto: R$ ${centsToReais(discountCents).toFixed(2)}` : null,
        input.note ? input.note : null,
      ]
        .filter(Boolean)
        .join(' · ');

      await tx.insert(financialEntries).values({
        id: makeId('fin'),
        entryType: 'revenue',
        originType: 'customer_receivable_payment',
        originId: paymentId,
        category: 'Recebimento de cliente',
        description: `Recebimento crediário: ${rec.description}`,
        amountCents: totalPaidCents,
        competenceDate: paymentDateIso,
        settlementDate: paymentDateIso,
        paymentMethod: input.method,
        status: 'paid',
        notes: detailParts,
        idempotencyKey: null,
        createdAt: now,
        updatedAt: now,
      });

      await recordAuditLog(tx, {
        module: 'crediario',
        action: 'receivable_payment_registered',
        entityType: 'customer_receivable',
        entityId: rec.id,
        operatorId: input.operatorId ?? null,
        operatorName: input.operatorName ?? 'Operador',
        summary: `Recebimento de crediário (${rec.description}): R$ ${centsToReais(totalPaidCents).toFixed(2)} via ${input.method}`,
        details: {
          paymentId,
          customerId: rec.customerId,
          principalCents,
          interestCents,
          fineCents,
          discountCents,
          totalPaidCents,
          fullyPaid,
        },
        reason: input.note ?? null,
      });
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isPgUniqueViolation(err) && input.idempotencyKey) {
      const existing = await ctx.db
        .select()
        .from(customerReceivablePayments)
        .where(eq(customerReceivablePayments.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (existing.length > 0) {
        const list = await listCustomerReceivables(ctx);
        const found = list.find((r) => r.id === existing[0].receivableId);
        if (found) return { receivable: found, paymentId: existing[0].id, deduplicated: true };
      }
    }
    throw err;
  }

  const list = await listCustomerReceivables(ctx);
  const updated = list.find((r) => r.id === receivableId);
  if (!updated) {
    throw new AppError(404, 'RECEIVABLE_NOT_FOUND', 'Parcela não encontrada após atualização.');
  }
  return { receivable: updated, paymentId: createdPaymentId, deduplicated: false };
}

export async function reverseReceivablePayment(
  ctx: DatabaseContext,
  paymentId: string,
  input: {
    reason: string;
    operatorId?: string | null;
    operatorName?: string | null;
    idempotencyKey?: string | null;
  }
): Promise<{ receivable: CustomerReceivableDTO; reversalId: string; deduplicated: boolean }> {
  if (input.idempotencyKey) {
    const existing = await ctx.db
      .select()
      .from(customerReceivableReversals)
      .where(eq(customerReceivableReversals.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      const list = await listCustomerReceivables(ctx);
      const found = list.find((r) => r.id === existing[0].receivableId);
      if (found) {
        return { receivable: found, reversalId: existing[0].id, deduplicated: true };
      }
    }
  }

  const now = new Date();
  const todayIso = toLocalIsoDate(now);
  let targetReceivableId = '';
  const reversalId = makeId('crev');

  await ctx.db.transaction(async (tx) => {
    const payRows = await tx
      .select()
      .from(customerReceivablePayments)
      .where(eq(customerReceivablePayments.id, paymentId))
      .limit(1);
    if (payRows.length === 0) {
      throw new AppError(404, 'RECEIVABLE_PAYMENT_NOT_FOUND', 'Recebimento não encontrado.');
    }
    const pay = payRows[0];
    targetReceivableId = pay.receivableId;

    const existingRev = await tx
      .select({ id: customerReceivableReversals.id })
      .from(customerReceivableReversals)
      .where(eq(customerReceivableReversals.paymentId, paymentId))
      .limit(1);
    if (existingRev.length > 0) {
      throw new AppError(409, 'RECEIVABLE_PAYMENT_ALREADY_REVERSED', 'Este recebimento já foi estornado.');
    }

    const recRows = await tx
      .select()
      .from(customerReceivables)
      .where(eq(customerReceivables.id, pay.receivableId))
      .limit(1);
    if (recRows.length === 0) {
      throw new AppError(404, 'RECEIVABLE_NOT_FOUND', 'Parcela não encontrada.');
    }
    const rec = recRows[0];
    if (rec.status === 'cancelled' || rec.status === 'renegotiated') {
      throw new AppError(
        409,
        'RECEIVABLE_STATUS_LOCKED',
        'Não é possível estornar pagamento de parcela cancelada ou renegociada.'
      );
    }

    const reversedPrincipalCents =
      pay.principalCents > 0 ? pay.principalCents : pay.amountCents;
    const nextPaid = Math.max(0, rec.paidAmountCents - reversedPrincipalCents);
    const nextStatus =
      nextPaid === 0 ? (rec.dueDate < todayIso ? 'overdue' : 'pending') : 'partial';
    const opName = input.operatorName?.trim() || 'Operador';

    await tx.insert(customerReceivableReversals).values({
      id: reversalId,
      paymentId: pay.id,
      receivableId: rec.id,
      customerId: rec.customerId,
      reversedAmountCents: pay.amountCents,
      reversedPrincipalCents,
      reason: input.reason.trim(),
      operatorId: input.operatorId ?? null,
      operatorName: opName,
      idempotencyKey: input.idempotencyKey ?? null,
      createdAt: now,
    });

    await tx
      .update(customerReceivables)
      .set({
        paidAmountCents: nextPaid,
        status: nextStatus,
        paidAt: null,
        updatedAt: now,
      })
      .where(eq(customerReceivables.id, rec.id));

    await tx.insert(financialEntries).values({
      id: makeId('fin'),
      entryType: 'expense',
      originType: 'customer_receivable_reversal',
      originId: reversalId,
      category: 'Estorno de recebimento',
      description: `Estorno recebimento crediário: ${rec.description}`,
      amountCents: pay.amountCents,
      competenceDate: todayIso,
      settlementDate: todayIso,
      paymentMethod: pay.method,
      status: 'paid',
      notes: `Motivo: ${input.reason.trim()}`,
      idempotencyKey: null,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(tx, {
      module: 'crediario',
      action: 'receivable_payment_reversed',
      entityType: 'customer_receivable',
      entityId: rec.id,
      operatorId: input.operatorId ?? null,
      operatorName: opName,
      summary: `Estorno de recebimento (${rec.description}): R$ ${centsToReais(pay.amountCents).toFixed(2)}`,
      previousValues: { paidAmountCents: rec.paidAmountCents, status: rec.status },
      newValues: { paidAmountCents: nextPaid, status: nextStatus },
      reason: input.reason.trim(),
    });
  });

  const list = await listCustomerReceivables(ctx);
  const updated = list.find((r) => r.id === targetReceivableId);
  if (!updated) {
    throw new AppError(404, 'RECEIVABLE_NOT_FOUND', 'Parcela não encontrada após estorno.');
  }
  return { receivable: updated, reversalId, deduplicated: false };
}

export async function renegotiateCustomerReceivables(
  ctx: DatabaseContext,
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
    operatorName?: string | null;
  }
): Promise<{
  renegotiationId: string;
  newReceivables: CustomerReceivableDTO[];
}> {
  const uniqueIds = Array.from(new Set(input.receivableIds));
  const discountCents = input.discountCents ?? 0;
  const interestCents = input.interestCents ?? 0;
  const intervalDays = input.intervalDays ?? 30;
  const now = new Date();
  const renegId = makeId('ren');
  const createdNewIds: string[] = [];

  await ctx.db.transaction(async (tx) => {
    const custRows = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (custRows.length === 0) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Cliente não encontrado.');
    }

    const targetRows = await tx
      .select()
      .from(customerReceivables)
      .where(
        and(
          eq(customerReceivables.customerId, customerId),
          inArray(customerReceivables.id, uniqueIds)
        )
      );

    if (targetRows.length !== uniqueIds.length) {
      throw new AppError(
        404,
        'RECEIVABLE_NOT_FOUND',
        'Uma ou mais parcelas selecionadas não pertencem a este cliente.'
      );
    }

    let originalRemainingCents = 0;
    for (const r of targetRows) {
      if (['paid', 'cancelled', 'renegotiated'].includes(r.status)) {
        throw new AppError(
          409,
          'RECEIVABLE_NOT_ELIGIBLE',
          `Parcela "${r.description}" está com status "${r.status}" e não pode ser renegociada.`
        );
      }
      const rem = Math.max(0, r.originalAmountCents - r.paidAmountCents);
      if (rem <= 0) {
        throw new AppError(409, 'RECEIVABLE_ALREADY_PAID', `Parcela "${r.description}" já quitada.`);
      }
      originalRemainingCents += rem;
    }

    const newTotalCents = originalRemainingCents - discountCents + interestCents;
    if (newTotalCents <= 0) {
      throw new AppError(
        400,
        'INVALID_RENEGOTIATION_TOTAL',
        'O novo valor total da renegociação deve ser maior que zero.'
      );
    }

    const opName = input.operatorName?.trim() || 'Operador';

    await tx.insert(receivableRenegotiations).values({
      id: renegId,
      customerId,
      originalReceivableIdsJson: uniqueIds,
      originalRemainingCents,
      discountCents,
      interestCents,
      newTotalCents,
      installmentsCount: input.installmentsCount,
      firstDueDate: input.firstDueDate,
      intervalDays,
      reason: input.reason.trim(),
      operatorId: input.operatorId ?? null,
      operatorName: opName,
      createdAt: now,
    });

    await tx
      .update(customerReceivables)
      .set({
        status: 'renegotiated',
        renegotiatedIntoId: renegId,
        updatedAt: now,
      })
      .where(inArray(customerReceivables.id, uniqueIds));

    const baseAmount = Math.floor(newTotalCents / input.installmentsCount);
    const remainder = newTotalCents - baseAmount * input.installmentsCount;
    const newInstallments = Array.from({ length: input.installmentsCount }, (_, idx) => {
      const id = makeId('rec');
      createdNewIds.push(id);
      const amountCents = baseAmount + (idx === 0 ? remainder : 0);
      return {
        id,
        saleId: null,
        customerId,
        installmentNumber: idx + 1,
        totalInstallments: input.installmentsCount,
        description: `Renegociação (${idx + 1}/${input.installmentsCount})`,
        dueDate: addDaysToIsoDate(input.firstDueDate, idx * intervalDays),
        originalAmountCents: amountCents,
        paidAmountCents: 0,
        status: 'pending',
        paidAt: null,
        notes: `Originada da renegociação ${renegId}: ${input.reason.trim()}`,
        renegotiatedFromId: renegId,
        renegotiatedIntoId: null,
        createdAt: now,
        updatedAt: now,
      };
    });

    await tx.insert(customerReceivables).values(newInstallments);

    await recordAuditLog(tx, {
      module: 'crediario',
      action: 'receivables_renegotiated',
      entityType: 'customer',
      entityId: customerId,
      operatorId: input.operatorId ?? null,
      operatorName: opName,
      summary: `Renegociação de ${uniqueIds.length} parcela(s) de "${custRows[0].name}" para ${input.installmentsCount}x de R$ ${centsToReais(newTotalCents).toFixed(2)}`,
      previousValues: {
        receivableIds: uniqueIds,
        originalRemainingCents,
      },
      newValues: {
        renegotiationId: renegId,
        newTotalCents,
        installmentsCount: input.installmentsCount,
        firstDueDate: input.firstDueDate,
        intervalDays,
      },
      reason: input.reason.trim(),
    });
  });

  const allCustRecs = await listCustomerReceivables(ctx, { customerId });
  const newSet = new Set(createdNewIds);
  return {
    renegotiationId: renegId,
    newReceivables: allCustRecs.filter((r) => newSet.has(r.id)),
  };
}

export async function getReceivablesReport(
  ctx: DatabaseContext,
  options: { customerId?: string; startDate?: string; endDate?: string } = {}
): Promise<{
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
  receivables: CustomerReceivableDTO[];
}> {
  const todayIso = toLocalIsoDate(new Date());
  const dueSoonCutoff = addDaysToIsoDate(todayIso, 7);
  const all = await listCustomerReceivables(ctx, { customerId: options.customerId });

  const filtered = all.filter((r) => {
    if (options.startDate && r.dueDate < options.startDate) return false;
    if (options.endDate && r.dueDate > options.endDate) return false;
    return true;
  });

  let openCount = 0;
  let openCents = 0;
  let overdueCount = 0;
  let overdueCents = 0;
  let dueSoonCount = 0;
  let dueSoonCents = 0;
  let paidCount = 0;
  let receivedInPeriodCents = 0;
  let reversedInPeriodCents = 0;

  for (const r of filtered) {
    if (r.status === 'paid') {
      paidCount += 1;
    } else if (r.status === 'overdue') {
      openCount += 1;
      openCents += r.remainingCents;
      overdueCount += 1;
      overdueCents += r.remainingCents;
    } else if (r.status === 'pending' || r.status === 'partial') {
      openCount += 1;
      openCents += r.remainingCents;
      if (r.dueDate >= todayIso && r.dueDate <= dueSoonCutoff) {
        dueSoonCount += 1;
        dueSoonCents += r.remainingCents;
      }
    }

    for (const p of r.payments) {
      const pIso = p.paymentDate.slice(0, 10);
      if (options.startDate && pIso < options.startDate) continue;
      if (options.endDate && pIso > options.endDate) continue;
      if (p.reversed) {
        reversedInPeriodCents += p.amountCents;
      } else {
        receivedInPeriodCents += p.amountCents;
      }
    }
  }

  return {
    summary: {
      openCount,
      openCents,
      overdueCount,
      overdueCents,
      dueSoonCount,
      dueSoonCents,
      paidCount,
      receivedInPeriodCents,
      reversedInPeriodCents,
    },
    receivables: filtered,
  };
}

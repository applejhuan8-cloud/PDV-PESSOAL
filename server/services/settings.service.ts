import { eq } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import { appSettings } from '../db/schema';
import { recordAuditLog, resolveOperatorWithPermission } from './operators.service';

export interface CommercialSettingsDTO {
  storeName: string;
  legalName: string | null;
  document: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  logoDataUrl: string | null;
  receiptHeaderText: string | null;
  receiptFooterText: string | null;
  defaultPrintFormat: '80mm' | 'a4';
  currencySymbol: string;
  dateFormat: 'dd/MM/yyyy' | 'yyyy-MM-dd';
  maxDiscountPercentDefault: number;
  expiryAlertDays: number;
  lowStockAlertEnabled: boolean;
  dailySalesGoalCents: number;
  monthlySalesGoalCents: number;
  uiCompactMode: boolean;
}

export const DEFAULT_COMMERCIAL_SETTINGS: CommercialSettingsDTO = {
  storeName: 'PDV Pessoal',
  legalName: null,
  document: null,
  phone: null,
  whatsapp: null,
  email: null,
  address: null,
  logoDataUrl: null,
  receiptHeaderText: 'Comprovante de Venda',
  receiptFooterText: 'Obrigado pela preferência! Volte sempre.',
  defaultPrintFormat: '80mm',
  currencySymbol: 'R$',
  dateFormat: 'dd/MM/yyyy',
  maxDiscountPercentDefault: 15,
  expiryAlertDays: 30,
  lowStockAlertEnabled: true,
  dailySalesGoalCents: 0,
  monthlySalesGoalCents: 0,
  uiCompactMode: false,
};

const COMMERCIAL_SETTINGS_KEY = 'commercial_settings';

export async function getSetting<T = unknown>(
  ctx: DatabaseContext,
  key: string
): Promise<T | null> {
  const rows = await ctx.db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .limit(1);

  if (rows.length === 0) return null;
  return rows[0].value as T;
}

export async function getAllSettings(ctx: DatabaseContext): Promise<Record<string, unknown>> {
  const rows = await ctx.db.select().from(appSettings);
  const result: Record<string, unknown> = {};
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}

export async function upsertSetting(
  ctx: DatabaseContext,
  key: string,
  value: unknown
): Promise<{ key: string; value: unknown; updatedAt: string }> {
  const now = new Date();
  const [saved] = await ctx.db
    .insert(appSettings)
    .values({
      key,
      value,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value,
        updatedAt: now,
      },
    })
    .returning();

  return {
    key: saved.key,
    value: saved.value,
    updatedAt: saved.updatedAt.toISOString(),
  };
}

export async function getCommercialSettings(
  ctx: DatabaseContext
): Promise<CommercialSettingsDTO> {
  const stored = await getSetting<Partial<CommercialSettingsDTO>>(
    ctx,
    COMMERCIAL_SETTINGS_KEY
  );
  if (!stored || typeof stored !== 'object') {
    return { ...DEFAULT_COMMERCIAL_SETTINGS };
  }
  return {
    ...DEFAULT_COMMERCIAL_SETTINGS,
    ...stored,
  };
}

export async function updateCommercialSettings(
  ctx: DatabaseContext,
  input: CommercialSettingsDTO & { operatorId?: string | null }
): Promise<CommercialSettingsDTO> {
  const operator = await resolveOperatorWithPermission(
    ctx.db,
    input.operatorId,
    'canManageSettings'
  );

  const payload: CommercialSettingsDTO = {
    storeName: input.storeName,
    legalName: input.legalName ?? null,
    document: input.document ?? null,
    phone: input.phone ?? null,
    whatsapp: input.whatsapp ?? null,
    email: input.email ?? null,
    address: input.address ?? null,
    logoDataUrl: input.logoDataUrl ?? null,
    receiptHeaderText: input.receiptHeaderText ?? null,
    receiptFooterText: input.receiptFooterText ?? null,
    defaultPrintFormat: input.defaultPrintFormat ?? '80mm',
    currencySymbol: input.currencySymbol ?? 'R$',
    dateFormat: input.dateFormat ?? 'dd/MM/yyyy',
    maxDiscountPercentDefault: input.maxDiscountPercentDefault ?? 15,
    expiryAlertDays: input.expiryAlertDays ?? 30,
    lowStockAlertEnabled: input.lowStockAlertEnabled ?? true,
    dailySalesGoalCents: input.dailySalesGoalCents ?? 0,
    monthlySalesGoalCents: input.monthlySalesGoalCents ?? 0,
    uiCompactMode: input.uiCompactMode ?? false,
  };

  await upsertSetting(ctx, COMMERCIAL_SETTINGS_KEY, payload);

  await recordAuditLog(ctx.db, {
    action: 'commercial_settings_updated',
    entityType: 'settings',
    entityId: COMMERCIAL_SETTINGS_KEY,
    operatorId: operator?.id ?? null,
    operatorName: operator?.name ?? 'Operador Principal',
    summary: `Configurações comerciais atualizadas (${payload.storeName}).`,
    details: {
      storeName: payload.storeName,
      defaultPrintFormat: payload.defaultPrintFormat,
      expiryAlertDays: payload.expiryAlertDays,
      dailySalesGoalCents: payload.dailySalesGoalCents,
      monthlySalesGoalCents: payload.monthlySalesGoalCents,
    },
  });

  return payload;
}

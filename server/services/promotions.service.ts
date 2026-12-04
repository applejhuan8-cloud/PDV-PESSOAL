import { and, asc, eq, sql } from 'drizzle-orm';
import type { DatabaseContext } from '../db';
import {
  categories,
  products,
  promotions,
  saleAppliedDiscounts,
  sales,
} from '../db/schema';
import { AppError } from '../utils/errors';
import { calculateDiscountCents, centsToReais } from '../utils/money';
import { makeId } from './categories.service';
import { resolveOperatorWithPermission } from './operators.service';

export type PromoType =
  | 'percent'
  | 'fixed'
  | 'promotional_price'
  | 'buy_x_get_y'
  | 'progressive_qty';

export interface ProgressiveTier {
  minQty: number;
  discountPercent: number;
}

export interface PromotionDTO {
  id: string;
  name: string;
  description: string;
  promoType: PromoType | string;
  scope: 'product' | 'category' | 'all' | string;
  productId: string | null;
  productName: string | null;
  categoryName: string | null;
  discountPercent: number | null;
  discountCents: number | null;
  promotionalPriceCents: number | null;
  buyQty: number | null;
  getQty: number | null;
  progressiveTiers: ProgressiveTier[];
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usageCount: number;
  priority: number;
  combinable: boolean;
  incompatibleGroup: string | null;
  validDays: number[] | null;
  validStartTime: string | null;
  validEndTime: string | null;
  minQty: number | null;
  minOrderCents: number | null;
  limitPerCustomer: number | null;
  allowManualCombine: boolean;
  status: 'active' | 'paused' | 'ended' | string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluatedPromotionApplication {
  promotionId: string;
  promotionName: string;
  promoType: string;
  scope: string;
  productId: string | null;
  discountCents: number;
  description: string;
}

export interface CartEvaluationItemDTO {
  productId: string;
  productName: string;
  categoryName: string;
  qty: number;
  unitPriceCents: number;
  grossLineTotalCents: number;
  promotionDiscountCents: number;
  netLineTotalCents: number;
  appliedPromotions: EvaluatedPromotionApplication[];
}

export interface CartPromotionsEvaluationDTO {
  subtotalCents: number;
  promotionDiscountCents: number;
  manualDiscountPercent: number;
  manualDiscountCents: number;
  manualDiscountBlocked: boolean;
  totalDiscountCents: number;
  totalCents: number;
  items: CartEvaluationItemDTO[];
  appliedPromotions: EvaluatedPromotionApplication[];
  skippedPromotions: { promotionId: string; promotionName: string; reason: string }[];
}

function mapPromotion(
  row: typeof promotions.$inferSelect,
  productNameMap: Map<string, string>
): PromotionDTO {
  const rawTiers = Array.isArray(row.progressiveTiersJson) ? row.progressiveTiersJson : [];
  const progressiveTiers: ProgressiveTier[] = rawTiers
    .filter(
      (t): t is { minQty: number; discountPercent: number } =>
        Boolean(t) &&
        typeof t === 'object' &&
        typeof (t as { minQty?: unknown }).minQty === 'number' &&
        typeof (t as { discountPercent?: unknown }).discountPercent === 'number'
    )
    .sort((a, b) => a.minQty - b.minQty);

  const rawDays = Array.isArray(row.validDaysJson) ? row.validDaysJson : null;
  const validDays = rawDays
    ? rawDays.filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6)
    : null;

  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    promoType: row.promoType,
    scope: row.scope,
    productId: row.productId,
    productName: row.productId ? (productNameMap.get(row.productId) ?? null) : null,
    categoryName: row.categoryName,
    discountPercent: row.discountPercent !== null ? Number(row.discountPercent) : null,
    discountCents: row.discountCents,
    promotionalPriceCents: row.promotionalPriceCents,
    buyQty: row.buyQty,
    getQty: row.getQty,
    progressiveTiers,
    startsAt: row.startsAt ? row.startsAt.toISOString() : null,
    endsAt: row.endsAt ? row.endsAt.toISOString() : null,
    usageLimit: row.usageLimit,
    usageCount: row.usageCount,
    priority: row.priority,
    combinable: row.combinable,
    incompatibleGroup: row.incompatibleGroup,
    validDays: validDays && validDays.length > 0 ? validDays : null,
    validStartTime: row.validStartTime ?? null,
    validEndTime: row.validEndTime ?? null,
    minQty: row.minQty ?? null,
    minOrderCents: row.minOrderCents ?? null,
    limitPerCustomer: row.limitPerCustomer ?? null,
    allowManualCombine: row.allowManualCombine ?? true,
    status: row.status ?? (row.active ? 'active' : 'paused'),
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listPromotions(
  ctx: DatabaseContext,
  options: { activeOnly?: boolean } = {}
): Promise<PromotionDTO[]> {
  const [promoRows, prodRows] = await Promise.all([
    ctx.db
      .select()
      .from(promotions)
      .where(options.activeOnly ? eq(promotions.active, true) : undefined)
      .orderBy(asc(promotions.priority), asc(promotions.createdAt)),
    ctx.db.select({ id: products.id, name: products.name }).from(products),
  ]);

  const productNameMap = new Map<string, string>();
  for (const p of prodRows) productNameMap.set(p.id, p.name);

  return promoRows.map((row) => mapPromotion(row, productNameMap));
}

export async function getPromotionById(ctx: DatabaseContext, id: string): Promise<PromotionDTO> {
  const rows = await ctx.db.select().from(promotions).where(eq(promotions.id, id)).limit(1);
  if (rows.length === 0) {
    throw new AppError(404, 'PROMOTION_NOT_FOUND', 'Promoção não encontrada.');
  }
  const prodRows = await ctx.db.select({ id: products.id, name: products.name }).from(products);
  const productNameMap = new Map<string, string>();
  for (const p of prodRows) productNameMap.set(p.id, p.name);
  return mapPromotion(rows[0], productNameMap);
}

function validatePromotionRuleFields(input: {
  promoType: string;
  scope: string;
  productId?: string | null;
  categoryName?: string | null;
  discountPercent?: number | null;
  discountCents?: number | null;
  promotionalPriceCents?: number | null;
  buyQty?: number | null;
  getQty?: number | null;
  progressiveTiers?: ProgressiveTier[] | null;
  startsAt?: string | null;
  endsAt?: string | null;
  validStartTime?: string | null;
  validEndTime?: string | null;
}) {
  if (input.scope === 'product' && !input.productId) {
    throw new AppError(400, 'INVALID_PROMOTION', 'Selecione o produto da promoção.');
  }
  if (input.scope === 'category' && !input.categoryName) {
    throw new AppError(400, 'INVALID_PROMOTION', 'Selecione a categoria da promoção.');
  }
  if (input.startsAt && input.endsAt && new Date(input.startsAt) > new Date(input.endsAt)) {
    throw new AppError(
      400,
      'INVALID_PROMOTION_DATES',
      'Data inicial da promoção não pode ser maior que a data final.'
    );
  }
  if (
    input.validStartTime &&
    input.validEndTime &&
    input.validStartTime > input.validEndTime
  ) {
    throw new AppError(
      400,
      'INVALID_PROMOTION_TIMES',
      'Horário inicial da promoção não pode ser maior que o horário final.'
    );
  }
  if (input.promoType === 'percent' && (!input.discountPercent || input.discountPercent <= 0)) {
    throw new AppError(400, 'INVALID_PROMOTION', 'Informe o percentual de desconto maior que zero.');
  }
  if (input.promoType === 'fixed' && (!input.discountCents || input.discountCents <= 0)) {
    throw new AppError(400, 'INVALID_PROMOTION', 'Informe o valor fixo de desconto maior que zero.');
  }
  if (
    input.promoType === 'promotional_price' &&
    (!input.promotionalPriceCents || input.promotionalPriceCents <= 0)
  ) {
    throw new AppError(400, 'INVALID_PROMOTION', 'Informe o preço promocional maior que zero.');
  }
  if (
    input.promoType === 'buy_x_get_y' &&
    (!input.buyQty || input.buyQty <= 0 || !input.getQty || input.getQty <= 0)
  ) {
    throw new AppError(
      400,
      'INVALID_PROMOTION',
      'Informe as quantidades Compre X e Ganhe Y maiores que zero.'
    );
  }
  if (
    input.promoType === 'progressive_qty' &&
    (!input.progressiveTiers || input.progressiveTiers.length === 0)
  ) {
    throw new AppError(
      400,
      'INVALID_PROMOTION',
      'Informe ao menos uma faixa de desconto progressivo.'
    );
  }
}

export async function createPromotion(
  ctx: DatabaseContext,
  input: {
    id?: string;
    name: string;
    description?: string | null;
    promoType: PromoType;
    scope: 'product' | 'category' | 'all';
    productId?: string | null;
    categoryName?: string | null;
    discountPercent?: number | null;
    discountCents?: number | null;
    promotionalPriceCents?: number | null;
    buyQty?: number | null;
    getQty?: number | null;
    progressiveTiers?: ProgressiveTier[] | null;
    startsAt?: string | null;
    endsAt?: string | null;
    usageLimit?: number | null;
    priority: number;
    combinable: boolean;
    incompatibleGroup?: string | null;
    validDays?: number[] | null;
    validStartTime?: string | null;
    validEndTime?: string | null;
    minQty?: number | null;
    minOrderCents?: number | null;
    limitPerCustomer?: number | null;
    allowManualCombine?: boolean;
    status?: 'active' | 'paused' | 'ended';
    active: boolean;
    operatorId?: string | null;
  }
): Promise<PromotionDTO> {
  await resolveOperatorWithPermission(ctx.db, input.operatorId, 'canManagePromotions');
  validatePromotionRuleFields(input);

  const now = new Date();
  const id = input.id ?? makeId('promo');

  const resolvedStatus =
    input.status && input.status !== 'active'
      ? input.status
      : input.active
        ? 'active'
        : 'paused';
  const resolvedActive = resolvedStatus === 'active' && input.active;

  await ctx.db.insert(promotions).values({
    id,
    name: input.name.trim(),
    description: input.description ?? null,
    promoType: input.promoType,
    scope: input.scope,
    productId: input.scope === 'product' ? input.productId ?? null : null,
    categoryName: input.scope === 'category' ? input.categoryName ?? null : null,
    discountPercent:
      input.discountPercent !== undefined && input.discountPercent !== null
        ? input.discountPercent.toFixed(2)
        : null,
    discountCents: input.discountCents ?? null,
    promotionalPriceCents: input.promotionalPriceCents ?? null,
    buyQty: input.buyQty ?? null,
    getQty: input.getQty ?? null,
    progressiveTiersJson: input.progressiveTiers ?? null,
    startsAt: input.startsAt ? new Date(input.startsAt) : null,
    endsAt: input.endsAt ? new Date(input.endsAt) : null,
    usageLimit: input.usageLimit ?? null,
    usageCount: 0,
    priority: input.priority,
    combinable: input.combinable,
    incompatibleGroup: input.incompatibleGroup ?? null,
    validDaysJson: input.validDays && input.validDays.length > 0 ? input.validDays : null,
    validStartTime: input.validStartTime ?? null,
    validEndTime: input.validEndTime ?? null,
    minQty: input.minQty ?? null,
    minOrderCents: input.minOrderCents ?? null,
    limitPerCustomer: input.limitPerCustomer ?? null,
    allowManualCombine: input.allowManualCombine ?? true,
    status: resolvedStatus,
    active: resolvedActive,
    createdAt: now,
    updatedAt: now,
  });

  return getPromotionById(ctx, id);
}

export async function updatePromotion(
  ctx: DatabaseContext,
  id: string,
  input: Partial<{
    name: string;
    description: string | null;
    promoType: PromoType;
    scope: 'product' | 'category' | 'all';
    productId: string | null;
    categoryName: string | null;
    discountPercent: number | null;
    discountCents: number | null;
    promotionalPriceCents: number | null;
    buyQty: number | null;
    getQty: number | null;
    progressiveTiers: ProgressiveTier[] | null;
    startsAt: string | null;
    endsAt: string | null;
    usageLimit: number | null;
    priority: number;
    combinable: boolean;
    incompatibleGroup: string | null;
    validDays: number[] | null;
    validStartTime: string | null;
    validEndTime: string | null;
    minQty: number | null;
    minOrderCents: number | null;
    limitPerCustomer: number | null;
    allowManualCombine: boolean;
    status: 'active' | 'paused' | 'ended';
    active: boolean;
    operatorId: string | null;
  }>
): Promise<PromotionDTO> {
  await resolveOperatorWithPermission(ctx.db, input.operatorId, 'canManagePromotions');

  const existingRows = await ctx.db
    .select()
    .from(promotions)
    .where(eq(promotions.id, id))
    .limit(1);
  if (existingRows.length === 0) {
    throw new AppError(404, 'PROMOTION_NOT_FOUND', 'Promoção não encontrada.');
  }
  const cur = existingRows[0];

  const nextScope = input.scope ?? (cur.scope as 'product' | 'category' | 'all');
  const nextType = input.promoType ?? (cur.promoType as PromoType);
  const nextProductId =
    input.productId !== undefined ? input.productId : cur.productId;
  const nextCategoryName =
    input.categoryName !== undefined ? input.categoryName : cur.categoryName;
  const nextDiscountPercent =
    input.discountPercent !== undefined
      ? input.discountPercent
      : cur.discountPercent !== null
        ? Number(cur.discountPercent)
        : null;
  const nextDiscountCents =
    input.discountCents !== undefined ? input.discountCents : cur.discountCents;
  const nextPromoPrice =
    input.promotionalPriceCents !== undefined
      ? input.promotionalPriceCents
      : cur.promotionalPriceCents;
  const nextBuyQty = input.buyQty !== undefined ? input.buyQty : cur.buyQty;
  const nextGetQty = input.getQty !== undefined ? input.getQty : cur.getQty;
  const nextTiers =
    input.progressiveTiers !== undefined
      ? input.progressiveTiers
      : ((cur.progressiveTiersJson as ProgressiveTier[] | null) ?? null);
  const nextStartsAt =
    input.startsAt !== undefined
      ? input.startsAt
      : cur.startsAt
        ? cur.startsAt.toISOString()
        : null;
  const nextEndsAt =
    input.endsAt !== undefined
      ? input.endsAt
      : cur.endsAt
        ? cur.endsAt.toISOString()
        : null;
  const nextValidStartTime =
    input.validStartTime !== undefined ? input.validStartTime : cur.validStartTime;
  const nextValidEndTime =
    input.validEndTime !== undefined ? input.validEndTime : cur.validEndTime;

  validatePromotionRuleFields({
    promoType: nextType,
    scope: nextScope,
    productId: nextProductId,
    categoryName: nextCategoryName,
    discountPercent: nextDiscountPercent,
    discountCents: nextDiscountCents,
    promotionalPriceCents: nextPromoPrice,
    buyQty: nextBuyQty,
    getQty: nextGetQty,
    progressiveTiers: nextTiers,
    startsAt: nextStartsAt,
    endsAt: nextEndsAt,
    validStartTime: nextValidStartTime,
    validEndTime: nextValidEndTime,
  });

  let nextStatus = cur.status ?? (cur.active ? 'active' : 'paused');
  let nextActive = cur.active;

  if (input.status !== undefined && input.active === undefined) {
    nextStatus = input.status;
    nextActive = input.status === 'active';
  } else if (input.active !== undefined && input.status === undefined) {
    nextActive = input.active;
    nextStatus = input.active ? 'active' : 'paused';
  } else if (input.status !== undefined && input.active !== undefined) {
    nextStatus = input.status;
    nextActive = input.status === 'active' && input.active;
  }

  await ctx.db
    .update(promotions)
    .set({
      name: input.name !== undefined ? input.name.trim() : cur.name,
      description: input.description !== undefined ? input.description : cur.description,
      promoType: nextType,
      scope: nextScope,
      productId: nextScope === 'product' ? nextProductId : null,
      categoryName: nextScope === 'category' ? nextCategoryName : null,
      discountPercent:
        nextDiscountPercent !== null ? nextDiscountPercent.toFixed(2) : null,
      discountCents: nextDiscountCents,
      promotionalPriceCents: nextPromoPrice,
      buyQty: nextBuyQty,
      getQty: nextGetQty,
      progressiveTiersJson: nextTiers,
      startsAt: nextStartsAt ? new Date(nextStartsAt) : null,
      endsAt: nextEndsAt ? new Date(nextEndsAt) : null,
      usageLimit: input.usageLimit !== undefined ? input.usageLimit : cur.usageLimit,
      priority: input.priority ?? cur.priority,
      combinable: input.combinable ?? cur.combinable,
      incompatibleGroup:
        input.incompatibleGroup !== undefined
          ? input.incompatibleGroup
          : cur.incompatibleGroup,
      validDaysJson:
        input.validDays !== undefined
          ? input.validDays && input.validDays.length > 0
            ? input.validDays
            : null
          : cur.validDaysJson,
      validStartTime: nextValidStartTime,
      validEndTime: nextValidEndTime,
      minQty: input.minQty !== undefined ? input.minQty : cur.minQty,
      minOrderCents:
        input.minOrderCents !== undefined ? input.minOrderCents : cur.minOrderCents,
      limitPerCustomer:
        input.limitPerCustomer !== undefined
          ? input.limitPerCustomer
          : cur.limitPerCustomer,
      allowManualCombine:
        input.allowManualCombine !== undefined
          ? input.allowManualCombine
          : cur.allowManualCombine,
      status: nextStatus,
      active: nextActive,
      updatedAt: new Date(),
    })
    .where(eq(promotions.id, id));

  return getPromotionById(ctx, id);
}

export async function evaluateCartPromotionsInTx(
  executor: DatabaseContext['db'],
  input: {
    items: {
      productId: string;
      productName: string;
      categoryName: string;
      qty: number;
      unitPriceCents: number;
    }[];
    manualDiscountPercent?: number;
    customerId?: string | null;
    applyPromotions?: boolean;
    now?: Date;
  }
): Promise<CartPromotionsEvaluationDTO> {
  const now = input.now ?? new Date();
  let manualDiscountPercent = Math.round((input.manualDiscountPercent ?? 0) * 100) / 100;

  const evalItems: CartEvaluationItemDTO[] = input.items.map((item) => {
    const gross = item.unitPriceCents * item.qty;
    return {
      productId: item.productId,
      productName: item.productName,
      categoryName: item.categoryName,
      qty: item.qty,
      unitPriceCents: item.unitPriceCents,
      grossLineTotalCents: gross,
      promotionDiscountCents: 0,
      netLineTotalCents: gross,
      appliedPromotions: [],
    };
  });

  const subtotalCents = evalItems.reduce((acc, i) => acc + i.grossLineTotalCents, 0);
  const appliedPromotions: EvaluatedPromotionApplication[] = [];
  const skippedPromotions: { promotionId: string; promotionName: string; reason: string }[] = [];
  let blocksManualDiscount = false;

  const nowDay = now.getDay();
  const nowHhMm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  if (input.applyPromotions !== false && evalItems.length > 0) {
    const promoRows = await executor
      .select()
      .from(promotions)
      .where(eq(promotions.active, true))
      .orderBy(asc(promotions.priority), asc(promotions.createdAt));

    const prodNameMap = new Map<string, string>();
    for (const item of evalItems) prodNameMap.set(item.productId, item.productName);
    const activePromos = promoRows.map((r) => mapPromotion(r, prodNameMap));

    const itemLockedByExclusive = new Set<string>();
    const usedIncompatibleGroups = new Set<string>();
    let cartHasExclusivePromo = false;

    for (const promo of activePromos) {
      if (promo.status && promo.status !== 'active') continue;
      if (promo.startsAt && new Date(promo.startsAt) > now) continue;
      if (promo.endsAt && new Date(promo.endsAt) < now) continue;

      if (promo.validDays && promo.validDays.length > 0 && !promo.validDays.includes(nowDay)) {
        skippedPromotions.push({
          promotionId: promo.id,
          promotionName: promo.name,
          reason: 'Não válida para este dia da semana',
        });
        continue;
      }

      if (
        (promo.validStartTime && nowHhMm < promo.validStartTime) ||
        (promo.validEndTime && nowHhMm > promo.validEndTime)
      ) {
        skippedPromotions.push({
          promotionId: promo.id,
          promotionName: promo.name,
          reason: 'Fora do horário de vigência da promoção',
        });
        continue;
      }

      if (promo.usageLimit !== null && promo.usageCount >= promo.usageLimit) {
        skippedPromotions.push({
          promotionId: promo.id,
          promotionName: promo.name,
          reason: 'Limite de usos atingido',
        });
        continue;
      }

      if (promo.minOrderCents !== null && subtotalCents < promo.minOrderCents) {
        skippedPromotions.push({
          promotionId: promo.id,
          promotionName: promo.name,
          reason: `Pedido mínimo de R$ ${centsToReais(promo.minOrderCents).toFixed(2)} não atingido`,
        });
        continue;
      }

      const matchingQty = evalItems
        .filter(
          (it) =>
            promo.scope === 'all' ||
            (promo.scope === 'product' && promo.productId === it.productId) ||
            (promo.scope === 'category' &&
              promo.categoryName &&
              it.categoryName.toLowerCase() === promo.categoryName.toLowerCase())
        )
        .reduce((acc, it) => acc + it.qty, 0);

      if (matchingQty === 0) continue;

      if (promo.minQty !== null && matchingQty < promo.minQty) {
        skippedPromotions.push({
          promotionId: promo.id,
          promotionName: promo.name,
          reason: `Quantidade mínima (${promo.minQty} un) não atingida`,
        });
        continue;
      }

      if (promo.limitPerCustomer !== null) {
        if (!input.customerId) {
          skippedPromotions.push({
            promotionId: promo.id,
            promotionName: promo.name,
            reason: 'Promoção exige cliente identificado para controle de limite por cliente',
          });
          continue;
        }
        const usageByCustRes = await executor
          .select({ count: sql<number>`COUNT(DISTINCT ${sales.id})::int` })
          .from(saleAppliedDiscounts)
          .innerJoin(sales, eq(saleAppliedDiscounts.saleId, sales.id))
          .where(
            and(
              eq(saleAppliedDiscounts.promotionId, promo.id),
              eq(sales.customerId, input.customerId),
              sql`${sales.status} <> 'cancelled'`
            )
          );
        const usedByCust = Number(usageByCustRes[0]?.count ?? 0);
        if (usedByCust >= promo.limitPerCustomer) {
          skippedPromotions.push({
            promotionId: promo.id,
            promotionName: promo.name,
            reason: 'Limite por cliente atingido',
          });
          continue;
        }
      }

      if (promo.incompatibleGroup && usedIncompatibleGroups.has(promo.incompatibleGroup)) {
        skippedPromotions.push({
          promotionId: promo.id,
          promotionName: promo.name,
          reason: `Incompatível com promoção do grupo "${promo.incompatibleGroup}"`,
        });
        continue;
      }

      if (cartHasExclusivePromo && !promo.combinable) {
        skippedPromotions.push({
          promotionId: promo.id,
          promotionName: promo.name,
          reason: 'Promoção exclusiva já aplicada no carrinho',
        });
        continue;
      }

      if (promo.scope === 'all' && promo.promoType === 'fixed') {
        const remainingCart = evalItems.reduce((acc, i) => acc + i.netLineTotalCents, 0);
        const discount = Math.min(remainingCart, promo.discountCents ?? 0);
        if (discount > 0) {
          if (!promo.combinable && appliedPromotions.length > 0) {
            skippedPromotions.push({
              promotionId: promo.id,
              promotionName: promo.name,
              reason: 'Não combinável com promoções já aplicadas',
            });
            continue;
          }
          let distributed = 0;
          for (let idx = 0; idx < evalItems.length; idx++) {
            const item = evalItems[idx];
            const share =
              idx === evalItems.length - 1
                ? discount - distributed
                : remainingCart > 0
                  ? Math.round((discount * item.netLineTotalCents) / remainingCart)
                  : 0;
            const cappedShare = Math.min(item.netLineTotalCents, share);
            item.promotionDiscountCents += cappedShare;
            item.netLineTotalCents -= cappedShare;
            distributed += cappedShare;
          }
          appliedPromotions.push({
            promotionId: promo.id,
            promotionName: promo.name,
            promoType: promo.promoType,
            scope: promo.scope,
            productId: null,
            discountCents: distributed,
            description: `${promo.name} (-R$ ${centsToReais(distributed).toFixed(2)})`,
          });
          if (promo.incompatibleGroup) usedIncompatibleGroups.add(promo.incompatibleGroup);
          if (!promo.combinable) cartHasExclusivePromo = true;
          if (!promo.allowManualCombine) blocksManualDiscount = true;
        }
        continue;
      }

      let promoTotalDiscount = 0;
      let matchedAnyItem = false;

      for (const item of evalItems) {
        const matches =
          promo.scope === 'all' ||
          (promo.scope === 'product' && promo.productId === item.productId) ||
          (promo.scope === 'category' &&
            promo.categoryName &&
            item.categoryName.toLowerCase() === promo.categoryName.toLowerCase());

        if (!matches) continue;
        matchedAnyItem = true;

        if (itemLockedByExclusive.has(item.productId)) {
          continue;
        }
        if (!promo.combinable && item.appliedPromotions.length > 0) {
          continue;
        }

        const baseAmount = item.netLineTotalCents;
        if (baseAmount <= 0) continue;

        let itemDiscount = 0;
        let descLabel = promo.name;

        if (promo.promoType === 'percent' && promo.discountPercent) {
          itemDiscount = calculateDiscountCents(baseAmount, promo.discountPercent);
          descLabel = `${promo.name} (${promo.discountPercent}% off)`;
        } else if (promo.promoType === 'fixed' && promo.discountCents) {
          itemDiscount = Math.min(baseAmount, promo.discountCents * item.qty);
          descLabel = `${promo.name} (-R$ ${centsToReais(promo.discountCents).toFixed(2)}/un)`;
        } else if (
          promo.promoType === 'promotional_price' &&
          promo.promotionalPriceCents !== null &&
          promo.promotionalPriceCents < item.unitPriceCents
        ) {
          const targetTotal = promo.promotionalPriceCents * item.qty;
          itemDiscount = Math.max(0, Math.min(baseAmount, baseAmount - targetTotal));
          descLabel = `${promo.name} (Preço promo R$ ${centsToReais(promo.promotionalPriceCents).toFixed(2)})`;
        } else if (
          promo.promoType === 'buy_x_get_y' &&
          promo.buyQty &&
          promo.getQty
        ) {
          const bundleSize = promo.buyQty + promo.getQty;
          const freeUnits = Math.floor(item.qty / bundleSize) * promo.getQty;
          if (freeUnits > 0) {
            itemDiscount = Math.min(baseAmount, freeUnits * item.unitPriceCents);
            descLabel = `${promo.name} (${freeUnits} un grátis)`;
          }
        } else if (
          promo.promoType === 'progressive_qty' &&
          promo.progressiveTiers.length > 0
        ) {
          const matchingTiers = promo.progressiveTiers.filter((t) => item.qty >= t.minQty);
          const bestTier = matchingTiers[matchingTiers.length - 1];
          if (bestTier) {
            itemDiscount = calculateDiscountCents(baseAmount, bestTier.discountPercent);
            descLabel = `${promo.name} (${bestTier.minQty}+ un: ${bestTier.discountPercent}% off)`;
          }
        }

        if (itemDiscount > 0) {
          item.promotionDiscountCents += itemDiscount;
          item.netLineTotalCents -= itemDiscount;
          promoTotalDiscount += itemDiscount;
          const itemApp: EvaluatedPromotionApplication = {
            promotionId: promo.id,
            promotionName: promo.name,
            promoType: promo.promoType,
            scope: promo.scope,
            productId: item.productId,
            discountCents: itemDiscount,
            description: descLabel,
          };
          item.appliedPromotions.push(itemApp);
          if (!promo.combinable) {
            itemLockedByExclusive.add(item.productId);
          }
        }
      }

      if (matchedAnyItem && promoTotalDiscount > 0) {
        appliedPromotions.push({
          promotionId: promo.id,
          promotionName: promo.name,
          promoType: promo.promoType,
          scope: promo.scope,
          productId: promo.productId,
          discountCents: promoTotalDiscount,
          description: `${promo.name} (-R$ ${centsToReais(promoTotalDiscount).toFixed(2)})`,
        });
        if (promo.incompatibleGroup) {
          usedIncompatibleGroups.add(promo.incompatibleGroup);
        }
        if (!promo.combinable && promo.scope === 'all') {
          cartHasExclusivePromo = true;
        }
        if (!promo.allowManualCombine) {
          blocksManualDiscount = true;
        }
      }
    }
  }

  let manualDiscountBlocked = false;
  if (blocksManualDiscount && manualDiscountPercent > 0) {
    manualDiscountPercent = 0;
    manualDiscountBlocked = true;
  }

  const promotionDiscountCents = evalItems.reduce((acc, i) => acc + i.promotionDiscountCents, 0);
  const afterPromoCents = Math.max(0, subtotalCents - promotionDiscountCents);
  const manualDiscountCents = calculateDiscountCents(afterPromoCents, manualDiscountPercent);
  const totalDiscountCents = Math.min(subtotalCents, promotionDiscountCents + manualDiscountCents);
  const totalCents = Math.max(0, subtotalCents - totalDiscountCents);

  return {
    subtotalCents,
    promotionDiscountCents,
    manualDiscountPercent,
    manualDiscountCents,
    manualDiscountBlocked,
    totalDiscountCents,
    totalCents,
    items: evalItems,
    appliedPromotions,
    skippedPromotions,
  };
}

export async function evaluateCartPromotionsPreview(
  ctx: DatabaseContext,
  input: {
    items: { productId: string; qty: number }[];
    manualDiscountPercent?: number;
    customerId?: string | null;
  }
): Promise<CartPromotionsEvaluationDTO> {
  if (input.items.length === 0) {
    return {
      subtotalCents: 0,
      promotionDiscountCents: 0,
      manualDiscountPercent: input.manualDiscountPercent ?? 0,
      manualDiscountCents: 0,
      manualDiscountBlocked: false,
      totalDiscountCents: 0,
      totalCents: 0,
      items: [],
      appliedPromotions: [],
      skippedPromotions: [],
    };
  }

  const [prodRows, catRows] = await Promise.all([
    ctx.db.select().from(products),
    ctx.db.select().from(categories),
  ]);
  const prodMap = new Map(prodRows.map((p) => [p.id, p]));
  const catMap = new Map(catRows.map((c) => [c.id, c.name]));

  const merged = new Map<string, number>();
  for (const i of input.items) {
    merged.set(i.productId, (merged.get(i.productId) ?? 0) + i.qty);
  }

  const resolvedItems: {
    productId: string;
    productName: string;
    categoryName: string;
    qty: number;
    unitPriceCents: number;
  }[] = [];

  for (const [productId, qty] of merged.entries()) {
    const p = prodMap.get(productId);
    if (!p) continue;
    resolvedItems.push({
      productId: p.id,
      productName: p.name,
      categoryName: p.categoryId ? (catMap.get(p.categoryId) ?? 'Geral') : 'Geral',
      qty,
      unitPriceCents: p.salePriceCents,
    });
  }

  return evaluateCartPromotionsInTx(ctx.db, {
    items: resolvedItems,
    manualDiscountPercent: input.manualDiscountPercent ?? 0,
    customerId: input.customerId ?? null,
    applyPromotions: true,
  });
}

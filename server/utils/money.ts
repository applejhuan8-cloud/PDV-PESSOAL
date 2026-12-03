export function reaisToCents(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Valor monetário inválido: ${value}`);
  }
  return Math.round(value * 100);
}

export function centsToReais(cents: number): number {
  if (!Number.isFinite(cents)) {
    return 0;
  }
  return Math.round(cents) / 100;
}

export function calculateDiscountCents(subtotalCents: number, discountPercent: number): number {
  if (subtotalCents <= 0 || discountPercent <= 0) return 0;
  const clamped = Math.min(100, Math.max(0, discountPercent));
  return Math.round((subtotalCents * clamped) / 100);
}

export function calculateGrossProfitPerUnitCents(
  salePriceCents: number,
  costPriceCents: number | null | undefined
): number | null {
  if (costPriceCents === null || costPriceCents === undefined) {
    return null;
  }
  return salePriceCents - costPriceCents;
}

/**
 * Margem bruta percentual sobre o preço de venda:
 * ((preço de venda - custo) / preço de venda) * 100, calculada com valores inteiros em centavos.
 */
export function calculateProfitMarginPercent(
  salePriceCents: number,
  costPriceCents: number | null | undefined
): number | null {
  if (costPriceCents === null || costPriceCents === undefined || salePriceCents <= 0) {
    return null;
  }
  const profitCents = salePriceCents - costPriceCents;
  return Math.round((profitCents * 10000) / salePriceCents) / 100;
}

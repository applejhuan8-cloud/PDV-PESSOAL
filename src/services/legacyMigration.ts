import { STORAGE_KEYS } from '../utils/formatters';
import type { LegacyImportPayload } from './api';

export interface LegacyDetectionResult {
  hasLegacyData: boolean;
  productsCount: number;
  salesCount: number;
  hasTheme: boolean;
  corruptedKeys: string[];
  payload: LegacyImportPayload | null;
}

export function detectLegacyLocalStorage(): LegacyDetectionResult {
  const corruptedKeys: string[] = [];
  let products: LegacyImportPayload['products'] = [];
  let sales: LegacyImportPayload['sales'] = [];
  let theme: 'light' | 'dark' | null = null;
  let hasAnyKey = false;

  const rawProducts = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
  if (rawProducts !== null) {
    hasAnyKey = true;
    try {
      const parsed = JSON.parse(rawProducts);
      if (!Array.isArray(parsed)) {
        corruptedKeys.push(STORAGE_KEYS.PRODUCTS);
      } else {
        products = parsed
          .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
          .map((p) => ({
            id: String(p.id),
            name: String(p.name),
            barcode: typeof p.barcode === 'string' ? p.barcode : '',
            price: Number(p.price),
            category: typeof p.category === 'string' && p.category.trim() ? p.category : 'Geral',
            stock: Math.max(0, Math.trunc(Number(p.stock ?? 0))),
          }));
        if (products.length !== parsed.length) {
          corruptedKeys.push(STORAGE_KEYS.PRODUCTS);
        }
      }
    } catch {
      corruptedKeys.push(STORAGE_KEYS.PRODUCTS);
    }
  }

  const rawSales = localStorage.getItem(STORAGE_KEYS.SALES);
  if (rawSales !== null) {
    hasAnyKey = true;
    try {
      const parsed = JSON.parse(rawSales);
      if (!Array.isArray(parsed)) {
        corruptedKeys.push(STORAGE_KEYS.SALES);
      } else {
        sales = parsed
          .filter(
            (s) =>
              s &&
              typeof s.id === 'string' &&
              typeof s.timestamp === 'string' &&
              Array.isArray(s.items)
          )
          .map((s) => ({
            id: String(s.id),
            timestamp: String(s.timestamp),
            items: s.items.map((item: Record<string, unknown>) => ({
              productId: typeof item.productId === 'string' ? item.productId : null,
              name: String(item.name ?? 'Item'),
              qty: Math.max(1, Math.trunc(Number(item.qty ?? 1))),
              unitPrice: Number(item.unitPrice ?? 0),
            })),
            paymentMethod: String(s.paymentMethod ?? 'Dinheiro'),
            subtotal: Number(s.subtotal ?? 0),
            discountPercent: Number(s.discountPercent ?? 0),
            total: Number(s.total ?? 0),
            amountReceived:
              typeof s.amountReceived === 'number' ? s.amountReceived : null,
            change: typeof s.change === 'number' ? s.change : null,
          }));
        if (sales.length !== parsed.length) {
          corruptedKeys.push(STORAGE_KEYS.SALES);
        }
      }
    } catch {
      corruptedKeys.push(STORAGE_KEYS.SALES);
    }
  }

  const rawTheme = localStorage.getItem(STORAGE_KEYS.THEME);
  if (rawTheme === 'light' || rawTheme === 'dark') {
    theme = rawTheme;
  }

  const hasValidRecords = products.length > 0 || sales.length > 0;

  return {
    hasLegacyData: hasAnyKey && (hasValidRecords || theme !== null),
    productsCount: products.length,
    salesCount: sales.length,
    hasTheme: theme !== null,
    corruptedKeys,
    payload:
      corruptedKeys.length === 0 && (hasValidRecords || theme !== null)
        ? { products, sales, theme }
        : null,
  };
}

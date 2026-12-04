import { Product } from '../types';

export const STORAGE_KEYS = {
  PRODUCTS: 'pdv_products',
  SALES: 'pdv_sales',
  THEME: 'pdv_theme',
} as const;

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatDateTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function formatDateTimeBR(isoTimestamp: string): string {
  return formatDateTime(isoTimestamp);
}

export function reaisToCents(value: string | number): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value * 100) : null;
  }
  const normalized = value.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed * 100);
}

export function getLocalDateString(dateInput: Date | string = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const SEED_PRODUCTS: Product[] = [
  {
    id: 'prod_1',
    name: 'Café Torrado e Moído 500g',
    barcode: '7891000100101',
    price: 18.9,
    category: 'Mercearia',
    stock: 24,
  },
  {
    id: 'prod_2',
    name: 'Água Mineral Sem Gás 500ml',
    barcode: '7891000200202',
    price: 3.5,
    category: 'Bebidas',
    stock: 48,
  },
  {
    id: 'prod_3',
    name: 'Refrigerante Cola Lata 350ml',
    barcode: '7891000300303',
    price: 5.5,
    category: 'Bebidas',
    stock: 36,
  },
  {
    id: 'prod_4',
    name: 'Chocolate Ao Leite Barra 90g',
    barcode: '7891000400404',
    price: 7.9,
    category: 'Doces',
    stock: 15,
  },
  {
    id: 'prod_5',
    name: 'Pão de Queijo Tradicional (Unidade)',
    barcode: '7891000500505',
    price: 4.5,
    category: 'Padaria',
    stock: 18,
  },
  {
    id: 'prod_6',
    name: 'Caderno Universitário 96 Folhas',
    barcode: '7891000600606',
    price: 16.5,
    category: 'Papelaria',
    stock: 12,
  },
  {
    id: 'prod_7',
    name: 'Caneta Esferográfica Azul',
    barcode: '7891000700707',
    price: 2.75,
    category: 'Papelaria',
    stock: 40,
  },
  {
    id: 'prod_8',
    name: 'Sabonete Hidratante 90g',
    barcode: '7891000800808',
    price: 4.2,
    category: 'Higiene',
    stock: 0,
  },
];

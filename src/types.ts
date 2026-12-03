export type PaymentMethod = 'Dinheiro' | 'Pix' | 'Cartão Débito' | 'Cartão Crédito';

export interface Product {
  id: string;
  name: string;
  barcode: string;
  price: number;
  category: string;
  stock: number;
}

export interface CartItem {
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
}

export interface SaleItem {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
}

export interface Sale {
  id: string;
  timestamp: string;
  items: SaleItem[];
  paymentMethod: PaymentMethod;
  subtotal: number;
  discountPercent: number;
  total: number;
  amountReceived?: number;
  change?: number;
}

export type ToastType = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

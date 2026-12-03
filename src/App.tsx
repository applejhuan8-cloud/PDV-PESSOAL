import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckoutModal } from './components/CheckoutModal';
import { ConfirmClearModal } from './components/ConfirmClearModal';
import { ProductModal } from './components/ProductModal';
import { ReceiptPrintView } from './components/ReceiptPrintView';
import { SalesHistory } from './components/SalesHistory';
import { ToastContainer } from './components/ToastContainer';
import {
  CartItem,
  PaymentMethod,
  Product,
  Sale,
  ToastMessage,
  ToastType,
} from './types';
import {
  formatBRL,
  formatDateTime,
  generateId,
  SEED_PRODUCTS,
  STORAGE_KEYS,
} from './utils/formatters';

type ActiveTab = 'pos' | 'history';

function loadInitialProducts(): Product[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
    if (raw === null) {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(SEED_PRODUCTS));
      return SEED_PRODUCTS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Fallback to seed products if localStorage data is corrupted
  }
  localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(SEED_PRODUCTS));
  return SEED_PRODUCTS;
}

function loadInitialSales(): Sale[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SALES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadInitialDarkMode(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.THEME) === 'dark';
  } catch {
    return false;
  }
}

export default function App() {
  const [products, setProducts] = useState<Product[]>(loadInitialProducts);
  const [sales, setSales] = useState<Sale[]>(loadInitialSales);
  const [isDark, setIsDark] = useState<boolean>(loadInitialDarkMode);

  const [activeTab, setActiveTab] = useState<ActiveTab>('pos');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountInput, setDiscountInput] = useState<string>('0');

  const [isProductModalOpen, setIsProductModalOpen] = useState<boolean>(false);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState<boolean>(false);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState<boolean>(false);
  const [isMobileCartOpen, setIsMobileCartOpen] = useState<boolean>(false);

  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage quota errors
    }
  }, [isDark]);

  // Persist products to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(products));
    } catch {
      // Ignore storage quota errors
    }
  }, [products]);

  // Persist sales to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SALES, JSON.stringify(sales));
    } catch {
      // Ignore storage quota errors
    }
  }, [sales]);

  // Autofocus search bar on load and when switching back to Frente de Caixa
  useEffect(() => {
    if (activeTab === 'pos') {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 40);
      return () => clearTimeout(timer);
    }
  }, [activeTab]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (
      type: ToastType,
      message: string,
      actionLabel?: string,
      onAction?: () => void
    ) => {
      const id = generateId('toast');
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, type, message, actionLabel, onAction },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, actionLabel ? 6500 : 3500);
    },
    []
  );

  const handlePrintReceipt = useCallback((saleToPrint: Sale) => {
    setReceiptSale(saleToPrint);
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
      }, 60);
    });
  }, []);

  // Global keyboard shortcuts: F2 focuses search bar, Esc closes any open modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        setIsProductModalOpen(false);
        setIsCheckoutModalOpen(false);
        setIsClearConfirmOpen(false);
        setActiveTab('pos');
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 30);
      } else if (e.key === 'Escape') {
        if (isClearConfirmOpen) {
          setIsClearConfirmOpen(false);
        } else if (isCheckoutModalOpen) {
          setIsCheckoutModalOpen(false);
        } else if (isProductModalOpen) {
          setIsProductModalOpen(false);
        } else if (isMobileCartOpen) {
          setIsMobileCartOpen(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isClearConfirmOpen, isCheckoutModalOpen, isProductModalOpen, isMobileCartOpen]);

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(products.map((p) => p.category.trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return ['Todos', ...unique];
  }, [products]);

  useEffect(() => {
    if (selectedCategory !== 'Todos' && !categories.includes(selectedCategory)) {
      setSelectedCategory('Todos');
    }
  }, [categories, selectedCategory]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory =
        selectedCategory === 'Todos' || product.category === selectedCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.barcode.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, selectedCategory]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.productId, item.qty);
    }
    return map;
  }, [cart]);

  const addProductToCart = useCallback(
    (product: Product) => {
      if (product.stock <= 0) {
        addToast('error', `"${product.name}" está esgotado.`);
        return;
      }

      setCart((prev) => {
        const existing = prev.find((item) => item.productId === product.id);
        if (existing) {
          if (existing.qty >= product.stock) {
            addToast(
              'error',
              `Estoque máximo atingido para "${product.name}" (${product.stock} un.).`
            );
            return prev;
          }
          return prev.map((item) =>
            item.productId === product.id
              ? { ...item, qty: item.qty + 1, unitPrice: product.price, name: product.name }
              : item
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            unitPrice: product.price,
            qty: 1,
          },
        ];
      });
    },
    [addToast]
  );

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    e.preventDefault();
    const exactBarcodeMatch = products.find(
      (p) => p.barcode.trim() !== '' && p.barcode.trim() === trimmed
    );

    if (exactBarcodeMatch) {
      addProductToCart(exactBarcodeMatch);
      setSearchQuery('');
      return;
    }

    if (filteredProducts.length === 1) {
      addProductToCart(filteredProducts[0]);
      setSearchQuery('');
      return;
    }

    if (filteredProducts.length === 0) {
      addToast('error', `Nenhum produto encontrado para "${trimmed}".`);
    }
  };

  const updateCartQty = (productId: string, delta: number) => {
    const product = products.find((p) => p.id === productId);
    setCart((prev) => {
      const target = prev.find((item) => item.productId === productId);
      if (!target) return prev;
      const nextQty = target.qty + delta;
      if (nextQty <= 0) {
        return prev.filter((item) => item.productId !== productId);
      }
      if (product && nextQty > product.stock) {
        addToast(
          'error',
          `Estoque disponível para "${product.name}": ${product.stock} un.`
        );
        return prev;
      }
      return prev.map((item) =>
        item.productId === productId ? { ...item, qty: nextQty } : item
      );
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleConfirmClearCart = () => {
    setCart([]);
    setDiscountInput('0');
    setIsClearConfirmOpen(false);
    addToast('info', 'Carrinho limpo.');
    searchInputRef.current?.focus();
  };

  const subtotal = useMemo(
    () =>
      Math.round(
        cart.reduce((sum, item) => sum + item.unitPrice * item.qty, 0) * 100
      ) / 100,
    [cart]
  );

  const discountPercent = useMemo(() => {
    const parsed = Number(discountInput.replace(',', '.'));
    if (Number.isNaN(parsed) || parsed < 0) return 0;
    if (parsed > 100) return 100;
    return Math.round(parsed * 100) / 100;
  }, [discountInput]);

  const total = useMemo(() => {
    const discounted = subtotal * (1 - discountPercent / 100);
    return Math.max(0, Math.round(discounted * 100) / 100);
  }, [subtotal, discountPercent]);

  const totalCartUnits = useMemo(
    () => cart.reduce((sum, item) => sum + item.qty, 0),
    [cart]
  );

  const handleSaveProduct = (savedProduct: Product, isEdit: boolean) => {
    setProducts((prev) => {
      if (isEdit) {
        return prev.map((p) => (p.id === savedProduct.id ? savedProduct : p));
      }
      return [savedProduct, ...prev];
    });

    // Keep cart items synchronized if an edited product is currently in cart
    if (isEdit) {
      setCart((prev) =>
        prev
          .map((item) => {
            if (item.productId !== savedProduct.id) return item;
            const cappedQty = Math.min(item.qty, savedProduct.stock);
            if (cappedQty <= 0) return null;
            return {
              ...item,
              name: savedProduct.name,
              unitPrice: savedProduct.price,
              qty: cappedQty,
            };
          })
          .filter((item): item is CartItem => item !== null)
      );
    }

    addToast(
      'success',
      isEdit
        ? `Produto "${savedProduct.name}" atualizado.`
        : `Produto "${savedProduct.name}" cadastrado.`
    );
  };

  const handleDeleteProduct = (productId: string) => {
    const target = products.find((p) => p.id === productId);
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    setCart((prev) => prev.filter((item) => item.productId !== productId));
    if (target) {
      addToast('info', `Produto "${target.name}" removido.`);
    }
  };

  const handleConfirmSale = (
    paymentMethod: PaymentMethod,
    amountReceived?: number,
    change?: number
  ) => {
    if (cart.length === 0) return;

    // Validate stock for every cart line before confirming
    for (const item of cart) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) {
        addToast('error', `Produto "${item.name}" não encontrado no estoque.`);
        return;
      }
      if (product.stock < item.qty) {
        addToast(
          'error',
          `Estoque insuficiente para "${product.name}". Disponível: ${product.stock}.`
        );
        return;
      }
    }

    // Deduct stock quantities
    setProducts((prev) =>
      prev.map((product) => {
        const cartItem = cart.find((c) => c.productId === product.id);
        if (!cartItem) return product;
        return {
          ...product,
          stock: Math.max(0, product.stock - cartItem.qty),
        };
      })
    );

    const newSale: Sale = {
      id: generateId('venda'),
      timestamp: new Date().toISOString(),
      items: cart.map((item) => ({
        productId: item.productId,
        name: item.name,
        qty: item.qty,
        unitPrice: item.unitPrice,
      })),
      paymentMethod,
      subtotal,
      discountPercent,
      total,
      amountReceived,
      change,
    };

    setSales((prev) => [newSale, ...prev]);
    setLastCompletedSale(newSale);
    setReceiptSale(newSale);
    setCart([]);
    setDiscountInput('0');
    setIsCheckoutModalOpen(false);
    setIsMobileCartOpen(false);

    addToast(
      'success',
      `Venda de ${formatBRL(newSale.total)} confirmada!`,
      'Imprimir Comprovante',
      () => handlePrintReceipt(newSale)
    );

    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
  };

  const renderCartContent = () => (
    <div className="flex flex-col h-full">
      {/* Cart Header */}
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <i className="fa-solid fa-cart-shopping text-[#10B981] text-sm" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Carrinho
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            · {totalCartUnits} {totalCartUnits === 1 ? 'item' : 'itens'}
          </span>
        </div>

        <button
          type="button"
          disabled={cart.length === 0}
          onClick={() => setIsClearConfirmOpen(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <i className="fa-solid fa-trash-can" aria-hidden="true" />
          <span>Limpar Carrinho</span>
        </button>
      </div>

      {/* Cart Items */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
        {cart.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-5">
            <div>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 mb-3">
                <i className="fa-solid fa-basket-shopping text-lg" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Carrinho vazio
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-[240px] mx-auto leading-relaxed">
                Clique nos produtos ao lado ou bipar o código de barras na busca para iniciar uma venda.
              </p>
            </div>

            {lastCompletedSale && (
              <div className="w-full rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 text-left space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      Última venda concluída
                    </p>
                    <p className="text-xs text-emerald-700/80 dark:text-emerald-400/80 mt-0.5 tabular-nums">
                      {formatDateTime(lastCompletedSale.timestamp)} · {lastCompletedSale.paymentMethod}
                    </p>
                  </div>
                  <span className="text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {formatBRL(lastCompletedSale.total)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handlePrintReceipt(lastCompletedSale)}
                  className="w-full py-2 px-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <i className="fa-solid fa-print" aria-hidden="true" />
                  <span>Imprimir Comprovante</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {cart.map((item) => {
              const prod = products.find((p) => p.id === item.productId);
              const maxStock = prod ? prod.stock : item.qty;

              return (
                <div key={item.productId} className="py-3 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {formatBRL(item.unitPrice)} un.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.productId)}
                      aria-label={`Remover ${item.name} do carrinho`}
                      title="Remover item"
                      className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer shrink-0"
                    >
                      <i className="fa-solid fa-trash text-xs" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, -1)}
                        aria-label={`Diminuir quantidade de ${item.name}`}
                        className="h-8 w-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-l-lg transition-colors cursor-pointer"
                      >
                        <i className="fa-solid fa-minus text-xs" aria-hidden="true" />
                      </button>
                      <span className="w-9 text-center text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        disabled={item.qty >= maxStock}
                        onClick={() => updateCartQty(item.productId, 1)}
                        aria-label={`Aumentar quantidade de ${item.name}`}
                        className="h-8 w-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed rounded-r-lg transition-colors cursor-pointer"
                      >
                        <i className="fa-solid fa-plus text-xs" aria-hidden="true" />
                      </button>
                    </div>

                    <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatBRL(item.unitPrice * item.qty)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cart Summary & Checkout Footer */}
      <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-5 py-4 space-y-3.5 shrink-0">
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
            <span>Subtotal</span>
            <span className="tabular-nums font-medium text-slate-900 dark:text-slate-200">
              {formatBRL(subtotal)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="cart-discount"
              className="text-slate-600 dark:text-slate-400 whitespace-nowrap"
            >
              Desconto (%)
            </label>
            <div className="flex items-center gap-2">
              {discountPercent > 0 && (
                <span className="text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                  -{formatBRL(subtotal - total)}
                </span>
              )}
              <input
                id="cart-discount"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                onBlur={() => {
                  if (discountInput.trim() === '') setDiscountInput('0');
                }}
                disabled={cart.length === 0}
                className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between">
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Total
            </span>
            <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {formatBRL(total)}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={cart.length === 0}
          onClick={() => setIsCheckoutModalOpen(true)}
          className="w-full py-3 px-4 rounded-xl bg-[#10B981] hover:bg-emerald-600 disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <i className="fa-solid fa-check-double text-sm" aria-hidden="true" />
          <span>Finalizar Venda</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div id="app-shell" className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm">
          <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
            {/* Zone 1: Brand Title */}
            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#10B981] text-white text-sm">
                <i className="fa-solid fa-cash-register" aria-hidden="true" />
              </span>
              <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                PDV Pessoal
              </span>
            </div>

            {/* Zone 2: Navigation Links */}
            <nav aria-label="Navegação principal" className="flex items-center gap-2 sm:gap-6">
              <button
                type="button"
                onClick={() => setActiveTab('pos')}
                className={`py-2 px-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 ${
                  activeTab === 'pos'
                    ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Frente de Caixa
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`py-2 px-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 ${
                  activeTab === 'history'
                    ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Histórico de Vendas
              </button>
            </nav>

            {/* Zone 3: Primary Action & Theme Toggle */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsProductModalOpen(true)}
                className="px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <i className="fa-solid fa-box-open text-xs" aria-hidden="true" />
                <span className="hidden sm:inline">Produtos</span>
              </button>

              <button
                type="button"
                onClick={() => setIsDark((prev) => !prev)}
                aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
                title={isDark ? 'Modo claro' : 'Modo escuro'}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                <i
                  className={`fa-solid ${isDark ? 'fa-sun' : 'fa-moon'} text-sm`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 pb-24 lg:pb-6">
          {activeTab === 'pos' ? (
            <div className="flex flex-col lg:flex-row gap-6 items-start">
              {/* Left Column: Search + Categories + Product Grid */}
              <section className="flex-1 min-w-0 w-full space-y-5">
                {/* Search Bar */}
                <div className="relative">
                  <i
                    className="fa-solid fa-magnifying-glass text-slate-400 text-sm absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Buscar produto por nome ou código de barras (Enter adiciona · F2 foca)"
                    aria-label="Buscar produto por nome ou código de barras"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-11 pr-24 py-3.5 text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/25 transition-shadow"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Limpar busca"
                      className="absolute right-3 top-1/2 -translate-y-1/2 px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                </div>

                {/* Category Filter Tabs */}
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
                    {categories.map((category) => {
                      const active = selectedCategory === category;
                      return (
                        <button
                          key={category}
                          type="button"
                          onClick={() => setSelectedCategory(category)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {category}
                        </button>
                      );
                    })}
                  </div>

                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {filteredProducts.length}{' '}
                    {filteredProducts.length === 1 ? 'produto' : 'produtos'}
                  </span>
                </div>

                {/* Product Grid */}
                {filteredProducts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-16 px-6 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 mb-3">
                      <i className="fa-solid fa-magnifying-glass text-lg" aria-hidden="true" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Nenhum produto encontrado
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Tente outro termo de busca ou cadastre um novo produto.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsProductModalOpen(true)}
                      className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white transition-colors cursor-pointer inline-flex items-center gap-2"
                    >
                      <i className="fa-solid fa-plus" aria-hidden="true" />
                      <span>Cadastrar Produto</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {filteredProducts.map((product) => {
                      const isOutOfStock = product.stock <= 0;
                      const inCartQty = cartQtyMap.get(product.id) ?? 0;

                      return (
                        <div
                          key={product.id}
                          onClick={() => {
                            if (!isOutOfStock) addProductToCart(product);
                          }}
                          className={`group rounded-xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
                            isOutOfStock
                              ? 'border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/50 opacity-75 cursor-not-allowed'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#10B981] dark:hover:border-[#10B981] cursor-pointer'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                              <span className="truncate">
                                {product.category}
                                {product.barcode && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-mono">{product.barcode}</span>
                                  </>
                                )}
                              </span>
                              {inCartQty > 0 && (
                                <span className="font-semibold tabular-nums text-[#10B981] whitespace-nowrap shrink-0">
                                  {inCartQty} no carrinho
                                </span>
                              )}
                            </div>

                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                              {product.name}
                            </h3>
                          </div>

                          <div className="flex items-end justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                            <div>
                              <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                                {formatBRL(product.price)}
                              </p>
                              <p
                                className={`text-xs tabular-nums mt-0.5 flex items-center gap-1.5 ${
                                  isOutOfStock
                                    ? 'text-[#EF4444] font-semibold'
                                    : product.stock <= 5
                                      ? 'text-amber-600 dark:text-amber-400 font-medium'
                                      : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {isOutOfStock ? (
                                  <>
                                    <i className="fa-solid fa-ban text-[11px]" aria-hidden="true" />
                                    <span>Esgotado</span>
                                  </>
                                ) : (
                                  <span>Estoque: {product.stock}</span>
                                )}
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={isOutOfStock}
                              onClick={(e) => {
                                e.stopPropagation();
                                addProductToCart(product);
                              }}
                              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:cursor-not-allowed text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                            >
                              <i className="fa-solid fa-plus text-[11px]" aria-hidden="true" />
                              <span>Adicionar</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Right Column: Desktop Cart Sidebar */}
              <aside className="hidden lg:flex flex-col w-[380px] xl:w-[410px] shrink-0 sticky top-20 h-[calc(100vh-6.5rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                {renderCartContent()}
              </aside>
            </div>
          ) : (
            <SalesHistory sales={sales} onPrintReceipt={handlePrintReceipt} />
          )}
        </main>

        {/* Mobile Sticky Cart Summary Bar (<= 15% mobile viewport height) */}
        {activeTab === 'pos' && (
          <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 shadow-lg">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setIsMobileCartOpen(true)}
                className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[#10B981] shrink-0">
                  <i className="fa-solid fa-cart-shopping text-sm" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {totalCartUnits} {totalCartUnits === 1 ? 'item' : 'itens'} · Toque para abrir
                  </p>
                  <p className="text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatBRL(total)}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(true)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap"
                >
                  Ver Carrinho
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => setIsCheckoutModalOpen(true)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-45 text-white cursor-pointer whitespace-nowrap"
                >
                  Finalizar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Collapsible Cart Bottom Sheet */}
        {activeTab === 'pos' && isMobileCartOpen && (
          <div
            className="lg:hidden fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] flex flex-col justify-end"
            role="dialog"
            aria-modal="true"
            aria-label="Carrinho de compras"
            onClick={() => setIsMobileCartOpen(false)}
          >
            <div
              className="w-full max-h-[85vh] rounded-t-2xl border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-center py-2 border-b border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(false)}
                  aria-label="Fechar carrinho"
                  className="px-6 py-1 text-xs font-medium text-slate-500 dark:text-slate-400 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <i className="fa-solid fa-chevron-down" aria-hidden="true" />
                  <span>Recolher</span>
                </button>
              </div>
              <div className="flex-1 overflow-hidden flex flex-col min-h-[380px]">
                {renderCartContent()}
              </div>
            </div>
          </div>
        )}

        {/* Modals & Toasts */}
        <ProductModal
          isOpen={isProductModalOpen}
          products={products}
          onClose={() => {
            setIsProductModalOpen(false);
            if (activeTab === 'pos') {
              setTimeout(() => searchInputRef.current?.focus(), 40);
            }
          }}
          onSaveProduct={handleSaveProduct}
          onDeleteProduct={handleDeleteProduct}
          onNotify={(type, msg) => addToast(type, msg)}
        />

        <CheckoutModal
          isOpen={isCheckoutModalOpen}
          items={cart}
          subtotal={subtotal}
          discountPercent={discountPercent}
          total={total}
          onClose={() => setIsCheckoutModalOpen(false)}
          onConfirmSale={handleConfirmSale}
        />

        <ConfirmClearModal
          isOpen={isClearConfirmOpen}
          itemCount={totalCartUnits}
          onConfirm={handleConfirmClearCart}
          onCancel={() => setIsClearConfirmOpen(false)}
        />

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>

      {/* 80mm Print Receipt Area */}
      <ReceiptPrintView sale={receiptSale} />
    </>
  );
}

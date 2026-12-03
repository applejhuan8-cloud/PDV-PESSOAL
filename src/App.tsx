import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CashAndFinancialWorkspace } from './components/CashAndFinancialWorkspace';
import { CheckoutModal } from './components/CheckoutModal';
import { ConfirmClearModal } from './components/ConfirmClearModal';
import { DataManagementModal } from './components/DataManagementModal';
import { ProductHistoryModal } from './components/ProductHistoryModal';
import { ProductModal } from './components/ProductModal';
import { ProductsInventoryView } from './components/ProductsInventoryView';
import { PurchasesWorkspace } from './components/PurchasesWorkspace';
import { ReceiptPrintView } from './components/ReceiptPrintView';
import { SalesHistory } from './components/SalesHistory';
import { StockMovementModal } from './components/StockMovementModal';
import { ToastContainer } from './components/ToastContainer';
import {
  api,
  ApiClientError,
  type LegacyImportStatus,
} from './services/api';
import {
  detectLegacyLocalStorage,
  type LegacyDetectionResult,
} from './services/legacyMigration';
import {
  CartItem,
  InventorySummary,
  ManualStockMovementType,
  PaymentMethod,
  Product,
  Sale,
  StockMovement,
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

type ActiveTab = 'pos' | 'inventory' | 'purchases' | 'cash_finance' | 'history';

const EMPTY_SUMMARY: InventorySummary = {
  totalProducts: 0,
  activeProducts: 0,
  inactiveProducts: 0,
  totalUnitsInStock: 0,
  knownCostProductsCount: 0,
  unknownCostProductsCount: 0,
  estimatedInventoryCostCents: 0,
  estimatedInventoryCost: 0,
  estimatedInventorySaleCents: 0,
  estimatedInventorySale: 0,
  lowStockCount: 0,
  outOfStockCount: 0,
};

function loadInitialDarkMode(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.THEME) === 'dark';
  } catch {
    return false;
  }
}

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [inventorySummary, setInventorySummary] = useState<InventorySummary>(EMPTY_SUMMARY);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);
  const [overduePayablesCount, setOverduePayablesCount] = useState<number>(0);
  const [isCashSessionOpen, setIsCashSessionOpen] = useState<boolean>(false);
  const [isDark, setIsDark] = useState<boolean>(loadInitialDarkMode);

  const [activeTab, setActiveTab] = useState<ActiveTab>('pos');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountInput, setDiscountInput] = useState<string>('0');

  const [isProductModalOpen, setIsProductModalOpen] = useState<boolean>(false);
  const [editingProductForModal, setEditingProductForModal] = useState<Product | null>(null);
  const [isStockMovementModalOpen, setIsStockMovementModalOpen] = useState<boolean>(false);
  const [movementModalContext, setMovementModalContext] = useState<{
    productId: string | null;
    movementType: ManualStockMovementType;
    referenceMovement: StockMovement | null;
  }>({
    productId: null,
    movementType: 'entry',
    referenceMovement: null,
  });
  const [historyModalProduct, setHistoryModalProduct] = useState<Product | null>(null);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState<boolean>(false);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState<boolean>(false);
  const [isDataModalOpen, setIsDataModalOpen] = useState<boolean>(false);
  const [isMobileCartOpen, setIsMobileCartOpen] = useState<boolean>(false);
  const [isSubmittingSale, setIsSubmittingSale] = useState<boolean>(false);
  const [checkoutIdempotencyKey, setCheckoutIdempotencyKey] = useState<string>('');

  const [importStatus, setImportStatus] = useState<LegacyImportStatus | null>(null);
  const [legacyDetection, setLegacyDetection] = useState<LegacyDetectionResult>(() =>
    detectLegacyLocalStorage()
  );
  const [isMigrationBannerDismissed, setIsMigrationBannerDismissed] = useState<boolean>(false);
  const [isSeedingSamples, setIsSeedingSamples] = useState<boolean>(false);

  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  const refreshInventoryState = useCallback(async () => {
    const [fetchedProducts, fetchedSummary, fetchedMovements] = await Promise.all([
      api.fetchProducts({ status: 'all' }),
      api.fetchInventorySummary(),
      api.fetchStockMovements({ limit: 300 }),
    ]);
    setProducts(fetchedProducts);
    setInventorySummary(fetchedSummary);
    setStockMovements(fetchedMovements);
  }, []);

  const loadDatabaseState = useCallback(async () => {
    try {
      const [
        fetchedProducts,
        fetchedSummary,
        fetchedMovements,
        fetchedSales,
        settings,
        status,
        payablesSum,
        activeCash,
      ] = await Promise.all([
        api.fetchProducts({ status: 'all' }),
        api.fetchInventorySummary(),
        api.fetchStockMovements({ limit: 300 }),
        api.fetchSales(),
        api.fetchSettings(),
        api.fetchImportStatus(),
        api.fetchPayablesSummary().catch(() => null),
        api.fetchActiveCashSession().catch(() => null),
      ]);

      setProducts(fetchedProducts);
      setInventorySummary(fetchedSummary);
      setStockMovements(fetchedMovements);
      setSales(fetchedSales);
      setImportStatus(status);
      if (payablesSum) {
        setOverduePayablesCount(payablesSum.overdueCount);
      }
      setIsCashSessionOpen(Boolean(activeCash));
      setLegacyDetection(detectLegacyLocalStorage());

      if (settings.theme === 'dark' || settings.theme === 'light') {
        setIsDark(settings.theme === 'dark');
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Não foi possível conectar ao servidor local do PDV.';
      setToasts((prev) => [
        ...prev.slice(-3),
        { id: generateId('toast'), type: 'error', message: msg },
      ]);
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void loadDatabaseState();
  }, [loadDatabaseState]);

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
        setEditingProductForModal(null);
        setIsStockMovementModalOpen(false);
        setHistoryModalProduct(null);
        setIsCheckoutModalOpen(false);
        setIsClearConfirmOpen(false);
        setIsDataModalOpen(false);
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
        } else if (isStockMovementModalOpen) {
          setIsStockMovementModalOpen(false);
        } else if (historyModalProduct) {
          setHistoryModalProduct(null);
        } else if (isProductModalOpen) {
          setIsProductModalOpen(false);
          setEditingProductForModal(null);
        } else if (isDataModalOpen) {
          setIsDataModalOpen(false);
        } else if (isMobileCartOpen) {
          setIsMobileCartOpen(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isClearConfirmOpen,
    isCheckoutModalOpen,
    isStockMovementModalOpen,
    historyModalProduct,
    isProductModalOpen,
    isDataModalOpen,
    isMobileCartOpen,
  ]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products]
  );

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(activeProducts.map((p) => p.category.trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return ['Todos', ...unique];
  }, [activeProducts]);

  useEffect(() => {
    if (selectedCategory !== 'Todos' && !categories.includes(selectedCategory)) {
      setSelectedCategory('Todos');
    }
  }, [categories, selectedCategory]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((product) => {
      const matchesCategory =
        selectedCategory === 'Todos' || product.category === selectedCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.barcode.toLowerCase().includes(q) ||
        (product.sku ?? '').toLowerCase().includes(q)
      );
    });
  }, [activeProducts, searchQuery, selectedCategory]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.productId, item.qty);
    }
    return map;
  }, [cart]);

  const addProductToCart = useCallback(
    (product: Product) => {
      if (product.active === false) {
        addToast('error', `"${product.name}" está inativo e não pode ser vendido.`);
        return;
      }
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
    const trimmedLower = trimmed.toLowerCase();
    const exactCodeMatch = activeProducts.find(
      (p) =>
        (p.barcode.trim() !== '' && p.barcode.trim() === trimmed) ||
        ((p.sku ?? '').trim() !== '' && (p.sku ?? '').trim().toLowerCase() === trimmedLower)
    );

    if (exactCodeMatch) {
      addProductToCart(exactCodeMatch);
      setSearchQuery('');
      return;
    }

    if (filteredProducts.length === 1) {
      addProductToCart(filteredProducts[0]);
      setSearchQuery('');
      return;
    }

    if (filteredProducts.length === 0) {
      addToast('error', `Nenhum produto ativo encontrado para "${trimmed}".`);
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

  const handleSaveProduct = async (
    savedProduct: Product,
    isEdit: boolean,
    meta?: { priceReason?: string }
  ): Promise<boolean> => {
    try {
      const salePriceCents =
        savedProduct.salePriceCents ?? Math.round(savedProduct.price * 100);
      const costPriceCents =
        savedProduct.costPriceCents !== undefined
          ? savedProduct.costPriceCents
          : savedProduct.costPrice !== undefined && savedProduct.costPrice !== null
            ? Math.round(savedProduct.costPrice * 100)
            : null;

      const persisted = isEdit
        ? await api.updateProduct(savedProduct.id, {
            name: savedProduct.name,
            barcode: savedProduct.barcode || null,
            sku: savedProduct.sku || null,
            description: savedProduct.description || null,
            category: savedProduct.category,
            salePriceCents,
            costPriceCents,
            stock: savedProduct.stock,
            minStock: savedProduct.minStock ?? 0,
            unit: savedProduct.unit || 'un',
            active: savedProduct.active !== false,
            priceReason: meta?.priceReason,
          })
        : await api.createProduct({
            id: savedProduct.id,
            name: savedProduct.name,
            barcode: savedProduct.barcode || null,
            sku: savedProduct.sku || null,
            description: savedProduct.description || null,
            category: savedProduct.category,
            salePriceCents,
            costPriceCents,
            stock: savedProduct.stock,
            minStock: savedProduct.minStock ?? 0,
            unit: savedProduct.unit || 'un',
            active: savedProduct.active !== false,
            priceReason: meta?.priceReason,
          });

      await refreshInventoryState();

      if (isEdit) {
        if (persisted.active === false) {
          setCart((prev) => prev.filter((item) => item.productId !== persisted.id));
        } else {
          setCart((prev) =>
            prev
              .map((item) => {
                if (item.productId !== persisted.id) return item;
                const cappedQty = Math.min(item.qty, persisted.stock);
                if (cappedQty <= 0) return null;
                return {
                  ...item,
                  name: persisted.name,
                  unitPrice: persisted.price,
                  qty: cappedQty,
                };
              })
              .filter((item): item is CartItem => item !== null)
          );
        }
      }

      addToast(
        'success',
        isEdit
          ? `Produto "${persisted.name}" atualizado.`
          : `Produto "${persisted.name}" cadastrado.`
      );
      return true;
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao salvar produto.';
      addToast('error', msg);
      return false;
    }
  };

  const handleDeleteProduct = async (productId: string): Promise<void> => {
    const target = products.find((p) => p.id === productId);
    try {
      await api.deleteProduct(productId);
      await refreshInventoryState();
      setCart((prev) => prev.filter((item) => item.productId !== productId));
      if (target) {
        addToast('info', `Produto "${target.name}" inativado.`);
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao remover produto.';
      addToast('error', msg);
    }
  };

  const handleToggleProductActive = async (product: Product): Promise<void> => {
    const nextActive = product.active === false;
    try {
      await api.updateProduct(product.id, { active: nextActive });
      await refreshInventoryState();
      if (!nextActive) {
        setCart((prev) => prev.filter((item) => item.productId !== product.id));
      }
      addToast(
        nextActive ? 'success' : 'info',
        nextActive
          ? `Produto "${product.name}" reativado para vendas.`
          : `Produto "${product.name}" inativado.`
      );
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao alterar status do produto.';
      addToast('error', msg);
    }
  };

  const handleHardDeleteProduct = async (product: Product): Promise<void> => {
    try {
      await api.deleteProduct(product.id, { hard: true });
      await refreshInventoryState();
      setCart((prev) => prev.filter((item) => item.productId !== product.id));
      addToast('info', `Produto "${product.name}" excluído.`);
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao excluir produto.';
      addToast('error', msg);
    }
  };

  const handleSeedExampleProducts = async () => {
    if (isSeedingSamples) return;
    setIsSeedingSamples(true);
    try {
      for (const sample of SEED_PRODUCTS) {
        await api.createProduct({
          id: sample.id,
          name: sample.name,
          barcode: sample.barcode || null,
          category: sample.category,
          salePriceCents: Math.round(sample.price * 100),
          costPriceCents: null,
          stock: sample.stock,
          minStock: 0,
          unit: 'un',
        });
      }
      await loadDatabaseState();
      addToast('success', 'Produtos iniciais carregados no banco de dados.');
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Erro ao carregar produtos de exemplo.';
      addToast('error', msg);
    } finally {
      setIsSeedingSamples(false);
    }
  };

  const handleToggleDarkMode = () => {
    setIsDark((prev) => {
      const next = !prev;
      void api.saveSetting('theme', next ? 'dark' : 'light').catch(() => {});
      return next;
    });
  };

  const openCheckoutModal = () => {
    setCheckoutIdempotencyKey(generateId('idem'));
    setIsCheckoutModalOpen(true);
  };

  const handleConfirmSale = async (
    paymentMethod: PaymentMethod,
    amountReceived?: number
  ) => {
    if (cart.length === 0 || isSubmittingSale) return;

    for (const item of cart) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) {
        addToast('error', `Produto "${item.name}" não encontrado no estoque.`);
        return;
      }
      if (product.active === false) {
        addToast('error', `Produto "${product.name}" está inativo e não pode ser vendido.`);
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

    setIsSubmittingSale(true);
    try {
      const { sale: createdSale } = await api.createSale({
        items: cart.map((item) => ({
          productId: item.productId,
          qty: item.qty,
        })),
        discountPercent,
        paymentMethod,
        amountReceivedCents:
          typeof amountReceived === 'number'
            ? Math.round(amountReceived * 100)
            : null,
        idempotencyKey: checkoutIdempotencyKey || generateId('idem'),
      });

      await refreshInventoryState();
      setSales((prev) => {
        const withoutDup = prev.filter((s) => s.id !== createdSale.id);
        return [createdSale, ...withoutDup];
      });
      setLastCompletedSale(createdSale);
      setReceiptSale(createdSale);
      setCart([]);
      setDiscountInput('0');
      setCheckoutIdempotencyKey('');
      setIsCheckoutModalOpen(false);
      setIsMobileCartOpen(false);

      addToast(
        'success',
        `Venda de ${formatBRL(createdSale.total)} confirmada!`,
        'Imprimir Comprovante',
        () => handlePrintReceipt(createdSale)
      );

      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 60);
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao registrar venda.';
      addToast('error', msg);
    } finally {
      setIsSubmittingSale(false);
    }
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
          onClick={openCheckoutModal}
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
            <nav aria-label="Navegação principal" className="flex items-center gap-1 sm:gap-5 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab('pos')}
                className={`py-2 px-2.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 ${
                  activeTab === 'pos'
                    ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Frente de Caixa
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('inventory')}
                className={`py-2 px-2.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 inline-flex items-center gap-1.5 ${
                  activeTab === 'inventory'
                    ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span>Produtos e Estoque</span>
                {inventorySummary.lowStockCount + inventorySummary.outOfStockCount > 0 && (
                  <span
                    className="tabular-nums text-[11px] font-semibold text-amber-600 dark:text-amber-400"
                    title="Produtos com estoque baixo ou esgotado"
                  >
                    ({inventorySummary.lowStockCount + inventorySummary.outOfStockCount})
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('purchases')}
                className={`py-2 px-2.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 inline-flex items-center gap-1.5 ${
                  activeTab === 'purchases'
                    ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span>Compras e Financeiro</span>
                {overduePayablesCount > 0 && (
                  <span
                    className="tabular-nums text-[11px] font-semibold text-[#EF4444]"
                    title="Contas a pagar vencidas"
                  >
                    ({overduePayablesCount})
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cash_finance')}
                className={`py-2 px-2.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 inline-flex items-center gap-1.5 ${
                  activeTab === 'cash_finance'
                    ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span>Caixa e Relatórios</span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    isCashSessionOpen
                      ? 'bg-[#10B981]'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                  title={isCashSessionOpen ? 'Caixa aberto' : 'Caixa fechado'}
                  aria-label={isCashSessionOpen ? 'Caixa aberto' : 'Caixa fechado'}
                />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`py-2 px-2.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border-b-2 ${
                  activeTab === 'history'
                    ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Histórico de Vendas
              </button>
            </nav>

            {/* Zone 3: Primary Action, Data Management & Theme Toggle */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEditingProductForModal(null);
                  setIsProductModalOpen(true);
                }}
                className="px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <i className="fa-solid fa-box-open text-xs" aria-hidden="true" />
                <span className="hidden sm:inline">Produtos</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLegacyDetection(detectLegacyLocalStorage());
                  setIsDataModalOpen(true);
                }}
                aria-label="Banco de dados, migração e backup"
                title="Migração e Backup"
                className="px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <i className="fa-solid fa-database text-xs" aria-hidden="true" />
                <span className="hidden md:inline">Backup</span>
              </button>

              <button
                type="button"
                onClick={handleToggleDarkMode}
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
          {/* Legacy LocalStorage Migration Notice */}
          {!isLoadingData &&
            !isMigrationBannerDismissed &&
            importStatus &&
            !importStatus.completed &&
            (legacyDetection.hasLegacyData || legacyDetection.corruptedKeys.length > 0) && (
              <div className="mb-5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3">
                  <i
                    className={`fa-solid ${
                      legacyDetection.corruptedKeys.length > 0
                        ? 'fa-triangle-exclamation text-[#EF4444]'
                        : 'fa-file-import text-[#10B981]'
                    } text-sm mt-0.5 sm:mt-0`}
                    aria-hidden="true"
                  />
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                    {legacyDetection.corruptedKeys.length > 0
                      ? `Dados antigos inválidos detectados em (${legacyDetection.corruptedKeys.join(', ')}). Os originais foram mantidos intactos.`
                      : `Dados antigos encontrados no navegador (${legacyDetection.productsCount} produtos e ${legacyDetection.salesCount} vendas). Deseja importar para o banco local?`}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsMigrationBannerDismissed(true)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    Agora não
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDataModalOpen(true)}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer whitespace-nowrap"
                  >
                    Revisar e Importar
                  </button>
                </div>
              </div>
            )}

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
                    placeholder="Buscar produto por nome, SKU ou código de barras (Enter adiciona · F2 foca)"
                    aria-label="Buscar produto por nome, SKU ou código de barras"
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
                {isLoadingData ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="h-36 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 animate-pulse"
                      />
                    ))}
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-16 px-6 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 mb-3">
                      <i className="fa-solid fa-magnifying-glass text-lg" aria-hidden="true" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Nenhum produto encontrado
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {activeProducts.length === 0
                        ? 'Cadastre seus produtos ativos ou importe seus dados anteriores.'
                        : 'Tente outro termo de busca ou cadastre um novo produto.'}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProductForModal(null);
                          setIsProductModalOpen(true);
                        }}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white transition-colors cursor-pointer inline-flex items-center gap-2"
                      >
                        <i className="fa-solid fa-plus" aria-hidden="true" />
                        <span>Cadastrar Produto</span>
                      </button>
                      {products.length === 0 &&
                        legacyDetection.corruptedKeys.length === 0 && (
                          <button
                            type="button"
                            disabled={isSeedingSamples}
                            onClick={handleSeedExampleProducts}
                            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center gap-2"
                          >
                            <i className="fa-solid fa-boxes-stacked" aria-hidden="true" />
                            <span>
                              {isSeedingSamples
                                ? 'Carregando...'
                                : 'Carregar Produtos de Exemplo'}
                            </span>
                          </button>
                        )}
                    </div>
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
                                {(product.sku || product.barcode) && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-mono">
                                      {product.sku || product.barcode}
                                    </span>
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
                                    : product.stockStatus === 'low' ||
                                        ((product.minStock ?? 0) === 0 && product.stock <= 5)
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
                                  <span>
                                    Estoque: {product.stock} {product.unit || 'un'}
                                    {product.stockStatus === 'low' ? ' · Baixo' : ''}
                                  </span>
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
          ) : activeTab === 'inventory' ? (
            <ProductsInventoryView
              products={products}
              summary={inventorySummary}
              movements={stockMovements}
              isLoading={isLoadingData}
              onOpenNewProduct={() => {
                setEditingProductForModal(null);
                setIsProductModalOpen(true);
              }}
              onEditProduct={(prod) => {
                setEditingProductForModal(prod);
                setIsProductModalOpen(true);
              }}
              onOpenMovementModal={(productId = null, movementType = 'entry', referenceMovement = null) => {
                setMovementModalContext({
                  productId: productId ?? null,
                  movementType,
                  referenceMovement: referenceMovement ?? null,
                });
                setIsStockMovementModalOpen(true);
              }}
              onOpenHistoryModal={(prod) => setHistoryModalProduct(prod)}
              onToggleProductActive={handleToggleProductActive}
              onHardDeleteProduct={handleHardDeleteProduct}
            />
          ) : activeTab === 'purchases' ? (
            <PurchasesWorkspace
              products={products}
              onInventoryChanged={refreshInventoryState}
              onNotify={(type, msg) => addToast(type, msg)}
              onOverdueCountChange={setOverduePayablesCount}
            />
          ) : activeTab === 'cash_finance' ? (
            <CashAndFinancialWorkspace
              onNotify={(type, msg) => addToast(type, msg)}
              onCashStatusChange={setIsCashSessionOpen}
            />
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
                  onClick={openCheckoutModal}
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
          initialEditProduct={editingProductForModal}
          onClose={() => {
            setIsProductModalOpen(false);
            setEditingProductForModal(null);
            if (activeTab === 'pos') {
              setTimeout(() => searchInputRef.current?.focus(), 40);
            }
          }}
          onSaveProduct={handleSaveProduct}
          onDeleteProduct={handleDeleteProduct}
          onNotify={(type, msg) => addToast(type, msg)}
        />

        <StockMovementModal
          isOpen={isStockMovementModalOpen}
          products={products}
          initialProductId={movementModalContext.productId}
          initialMovementType={movementModalContext.movementType}
          referenceMovement={movementModalContext.referenceMovement}
          onClose={() => setIsStockMovementModalOpen(false)}
          onSuccess={refreshInventoryState}
          onNotify={(type, msg) => addToast(type, msg)}
        />

        <ProductHistoryModal
          isOpen={Boolean(historyModalProduct)}
          product={historyModalProduct}
          onClose={() => setHistoryModalProduct(null)}
          onCorrectMovement={(mov) => {
            setHistoryModalProduct(null);
            setMovementModalContext({
              productId: mov.productId,
              movementType: 'correction',
              referenceMovement: mov,
            });
            setIsStockMovementModalOpen(true);
          }}
        />

        <CheckoutModal
          isOpen={isCheckoutModalOpen}
          items={cart}
          subtotal={subtotal}
          discountPercent={discountPercent}
          total={total}
          isSubmitting={isSubmittingSale}
          onClose={() => setIsCheckoutModalOpen(false)}
          onConfirmSale={handleConfirmSale}
        />

        <ConfirmClearModal
          isOpen={isClearConfirmOpen}
          itemCount={totalCartUnits}
          onConfirm={handleConfirmClearCart}
          onCancel={() => setIsClearConfirmOpen(false)}
        />

        <DataManagementModal
          isOpen={isDataModalOpen}
          importStatus={importStatus}
          legacyDetection={legacyDetection}
          onClose={() => setIsDataModalOpen(false)}
          onDataChanged={loadDatabaseState}
          onNotify={(type, msg) => addToast(type, msg)}
        />

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>

      {/* 80mm Print Receipt Area */}
      <ReceiptPrintView sale={receiptSale} />
    </>
  );
}

import { useMemo, useState } from 'react';
import type {
  InventorySummary,
  ManualStockMovementType,
  Product,
  StockMovement,
  StockStatus,
} from '../types';
import { formatBRL, formatDateTime, getLocalDateString } from '../utils/formatters';

interface ProductsInventoryViewProps {
  products: Product[];
  summary: InventorySummary;
  movements: StockMovement[];
  isLoading: boolean;
  onOpenNewProduct: () => void;
  onEditProduct: (product: Product) => void;
  onOpenMovementModal: (
    productId?: string | null,
    movementType?: ManualStockMovementType,
    referenceMovement?: StockMovement | null
  ) => void;
  onOpenHistoryModal: (product: Product) => void;
  onToggleProductActive: (product: Product) => Promise<void>;
  onHardDeleteProduct: (product: Product) => Promise<void>;
}

const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  initial: 'Estoque Inicial',
  sale: 'Venda PDV',
  entry: 'Entrada Manual',
  exit: 'Saída Manual',
  adjustment_in: 'Ajuste Positivo',
  adjustment_out: 'Ajuste Negativo',
  loss: 'Perda',
  damage: 'Avaria',
  inventory: 'Inventário Físico',
  correction: 'Correção de Divergência',
  supplier_return: 'Devolução ao Fornecedor',
};

const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  ok: 'Normal',
  low: 'Estoque Baixo',
  out: 'Esgotado',
};

export function ProductsInventoryView({
  products,
  summary,
  movements,
  isLoading,
  onOpenNewProduct,
  onEditProduct,
  onOpenMovementModal,
  onOpenHistoryModal,
  onToggleProductActive,
  onHardDeleteProduct,
}: ProductsInventoryViewProps) {
  const [subTab, setSubTab] = useState<'catalog' | 'movements'>('catalog');

  // Catalog filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Todos');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | StockStatus>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [confirmHardDeleteId, setConfirmHardDeleteId] = useState<string | null>(null);

  // Movement filters
  const [movProductFilter, setMovProductFilter] = useState('all');
  const [movTypeFilter, setMovTypeFilter] = useState('all');
  const [movStartDate, setMovStartDate] = useState('');
  const [movEndDate, setMovEndDate] = useState('');

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(products.map((p) => p.category.trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return ['Todos', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter === 'active' && p.active === false) return false;
      if (statusFilter === 'inactive' && p.active !== false) return false;
      if (categoryFilter !== 'Todos' && p.category !== categoryFilter) return false;

      const resolvedStatus: StockStatus =
        p.stockStatus ??
        (p.stock <= 0 ? 'out' : (p.minStock ?? 0) > 0 && p.stock <= (p.minStock ?? 0) ? 'low' : 'ok');

      if (stockStatusFilter !== 'all' && resolvedStatus !== stockStatusFilter) return false;

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        (p.sku ?? '').toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, categoryFilter, stockStatusFilter, statusFilter]);

  const filteredMovements = useMemo(() => {
    return movements.filter((mov) => {
      if (movProductFilter !== 'all' && mov.productId !== movProductFilter) return false;
      if (movTypeFilter !== 'all' && mov.movementType !== movTypeFilter) return false;
      if (movStartDate) {
        const localDate = getLocalDateString(mov.createdAt);
        if (localDate < movStartDate) return false;
      }
      if (movEndDate) {
        const localDate = getLocalDateString(mov.createdAt);
        if (localDate > movEndDate) return false;
      }
      return true;
    });
  }, [movements, movProductFilter, movTypeFilter, movStartDate, movEndDate]);

  const handleKpiStockFilter = (target: 'all' | StockStatus) => {
    setSubTab('catalog');
    setStatusFilter('active');
    setStockStatusFilter((prev) => (prev === target ? 'all' : target));
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Produtos e Estoque
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Catálogo completo, custos, margens, alertas de reposição e histórico auditável de movimentações
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenMovementModal(null, 'entry', null)}
            className="px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap"
          >
            <i className="fa-solid fa-arrows-up-down text-xs" aria-hidden="true" />
            <span>Movimentar Estoque</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewProduct}
            className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap"
          >
            <i className="fa-solid fa-plus text-xs" aria-hidden="true" />
            <span>Novo Produto</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Produtos Ativos
            </span>
            <i className="fa-solid fa-boxes-stacked text-xs text-slate-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {summary.activeProducts}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.totalUnitsInStock} un. em estoque · {summary.inactiveProducts}{' '}
            {summary.inactiveProducts === 1 ? 'inativo' : 'inativos'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Valor em Estoque (Custo)
            </span>
            <i className="fa-solid fa-coins text-xs text-[#10B981]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatBRL(summary.estimatedInventoryCost)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.unknownCostProductsCount > 0
              ? `${summary.knownCostProductsCount} de ${summary.activeProducts} ativos com custo informado`
              : `Valor de venda est.: ${formatBRL(summary.estimatedInventorySale)}`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleKpiStockFilter('low')}
          className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
            subTab === 'catalog' && stockStatusFilter === 'low'
              ? 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Estoque Baixo
            </span>
            <i className="fa-solid fa-triangle-exclamation text-xs text-amber-500" aria-hidden="true" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              summary.lowStockCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {summary.lowStockCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stockStatusFilter === 'low' ? 'Filtro aplicado · Clique para limpar' : 'Clique para filtrar'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => handleKpiStockFilter('out')}
          className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
            subTab === 'catalog' && stockStatusFilter === 'out'
              ? 'border-[#EF4444] bg-red-50/50 dark:bg-red-950/20'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#EF4444]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Produtos Esgotados
            </span>
            <i className="fa-solid fa-ban text-xs text-[#EF4444]" aria-hidden="true" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              summary.outOfStockCount > 0
                ? 'text-[#EF4444]'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {summary.outOfStockCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stockStatusFilter === 'out' ? 'Filtro aplicado · Clique para limpar' : 'Clique para filtrar'}
          </p>
        </button>
      </div>

      {/* Sub-Tabs Container */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setSubTab('catalog')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'catalog'
                  ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Catálogo de Produtos ({filteredProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('movements')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'movements'
                  ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Movimentações de Estoque ({filteredMovements.length})
            </button>
          </div>
        </div>

        {subTab === 'catalog' ? (
          <div className="p-5 space-y-4">
            {/* Catalog Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-5 relative">
                <i
                  className="fa-solid fa-magnifying-glass text-xs text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nome, código de barras ou SKU..."
                  aria-label="Buscar produtos no catálogo"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filtrar por categoria"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'Todos' ? 'Todas as categorias' : cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <select
                  value={stockStatusFilter}
                  onChange={(e) => setStockStatusFilter(e.target.value as 'all' | StockStatus)}
                  aria-label="Filtrar por situação do estoque"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="all">Estoque: Todos</option>
                  <option value="ok">Normal</option>
                  <option value="low">Estoque Baixo</option>
                  <option value="out">Esgotado</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                  aria-label="Filtrar por status do produto"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="all">Status: Todos</option>
                  <option value="active">Somente Ativos</option>
                  <option value="inactive">Somente Inativos</option>
                </select>
              </div>
            </div>

            {isLoading ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Carregando catálogo...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhum produto encontrado com os filtros selecionados.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Produto</th>
                      <th className="py-3 px-4">SKU / Barras</th>
                      <th className="py-3 px-4">Categoria</th>
                      <th className="py-3 px-4 text-right">Custo</th>
                      <th className="py-3 px-4 text-right">Venda</th>
                      <th className="py-3 px-4 text-right">Margem / Lucro</th>
                      <th className="py-3 px-4 text-right">Estoque / Mín.</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredProducts.map((product) => {
                      const isInactive = product.active === false;
                      const stockStatus: StockStatus =
                        product.stockStatus ??
                        (product.stock <= 0
                          ? 'out'
                          : (product.minStock ?? 0) > 0 && product.stock <= (product.minStock ?? 0)
                            ? 'low'
                            : 'ok');

                      return (
                        <tr
                          key={product.id}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                            isInactive ? 'opacity-65' : ''
                          }`}
                        >
                          <td className="py-3 px-4 max-w-[240px]">
                            <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {product.name}
                            </div>
                            {product.description && (
                              <div
                                className="text-xs text-slate-500 dark:text-slate-400 truncate"
                                title={product.description}
                              >
                                {product.description}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            <div>{product.sku || '—'}</div>
                            {product.barcode && (
                              <div className="text-[11px] text-slate-400">{product.barcode}</div>
                            )}
                          </td>

                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            <span>{product.category}</span>
                            <span className="text-xs text-slate-400 ml-1.5">({product.unit || 'un'})</span>
                          </td>

                          <td className="py-3 px-4 text-right tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {product.costPrice !== null && product.costPrice !== undefined
                              ? formatBRL(product.costPrice)
                              : '—'}
                          </td>

                          <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatBRL(product.price)}
                          </td>

                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            {product.profitMarginPercent !== null &&
                            product.profitMarginPercent !== undefined &&
                            product.grossProfitPerUnit !== null &&
                            product.grossProfitPerUnit !== undefined ? (
                              <div>
                                <div
                                  className={`font-semibold text-xs ${
                                    product.grossProfitPerUnit < 0
                                      ? 'text-[#EF4444]'
                                      : 'text-[#10B981]'
                                  }`}
                                >
                                  {product.profitMarginPercent.toFixed(1)}%
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {formatBRL(product.grossProfitPerUnit)}/un.
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            <div
                              className={`font-semibold ${
                                stockStatus === 'out'
                                  ? 'text-[#EF4444]'
                                  : stockStatus === 'low'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {product.stock} {product.unit || 'un'}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {STOCK_STATUS_LABELS[stockStatus]} · Mín: {product.minStock ?? 0}
                            </div>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap text-xs">
                            <span
                              className={
                                isInactive
                                  ? 'font-medium text-slate-500 dark:text-slate-400'
                                  : 'font-medium text-[#10B981]'
                              }
                            >
                              {isInactive ? 'Inativo' : 'Ativo'}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmHardDeleteId === product.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onHardDeleteProduct(product);
                                    setConfirmHardDeleteId(null);
                                  }}
                                  className="px-2 py-1 text-xs font-semibold rounded bg-[#EF4444] text-white hover:bg-red-600 transition-colors cursor-pointer"
                                >
                                  Excluir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmHardDeleteId(null)}
                                  className="px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onOpenMovementModal(product.id, 'entry', null)}
                                  title="Movimentar estoque"
                                  aria-label={`Movimentar estoque de ${product.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-[#10B981] dark:text-slate-400 dark:hover:text-[#10B981] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <i className="fa-solid fa-arrows-up-down text-xs" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenHistoryModal(product)}
                                  title="Histórico de movimentações e preços"
                                  aria-label={`Histórico de ${product.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <i className="fa-solid fa-clock-rotate-left text-xs" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onEditProduct(product)}
                                  title="Editar produto"
                                  aria-label={`Editar ${product.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <i className="fa-solid fa-pen-to-square text-xs" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onToggleProductActive(product)}
                                  title={isInactive ? 'Reativar produto' : 'Inativar produto'}
                                  aria-label={
                                    isInactive
                                      ? `Reativar ${product.name}`
                                      : `Inativar ${product.name}`
                                  }
                                  className={`h-8 w-8 inline-flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                                    isInactive
                                      ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                      : 'text-slate-500 hover:text-amber-600 dark:text-slate-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                                  }`}
                                >
                                  <i
                                    className={`fa-solid ${isInactive ? 'fa-toggle-off' : 'fa-toggle-on'} text-sm`}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmHardDeleteId(product.id)}
                                  title="Excluir produto"
                                  aria-label={`Excluir ${product.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-[#EF4444] dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                                >
                                  <i className="fa-solid fa-trash text-xs" aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {/* Movements Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <label
                  htmlFor="mov-filter-product"
                  className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Produto
                </label>
                <select
                  id="mov-filter-product"
                  value={movProductFilter}
                  onChange={(e) => setMovProductFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="all">Todos os produtos</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="mov-filter-type"
                  className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Tipo de Movimentação
                </label>
                <select
                  id="mov-filter-type"
                  value={movTypeFilter}
                  onChange={(e) => setMovTypeFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="all">Todos os tipos</option>
                  {Object.entries(MOVEMENT_TYPE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="mov-filter-start"
                  className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Data Inicial
                </label>
                <input
                  id="mov-filter-start"
                  type="date"
                  value={movStartDate}
                  onChange={(e) => setMovStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="mov-filter-end"
                  className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Data Final
                </label>
                <input
                  id="mov-filter-end"
                  type="date"
                  value={movEndDate}
                  onChange={(e) => setMovEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <button
                  type="button"
                  onClick={() => {
                    setMovProductFilter('all');
                    setMovTypeFilter('all');
                    setMovStartDate('');
                    setMovEndDate('');
                  }}
                  className="w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Limpar
                </button>
              </div>
            </div>

            {filteredMovements.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma movimentação registrada para os filtros atuais.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Data / Hora</th>
                      <th className="py-3 px-4">Produto</th>
                      <th className="py-3 px-4">Tipo</th>
                      <th className="py-3 px-4 text-right">Qtd</th>
                      <th className="py-3 px-4 text-right">Saldo (Ant. → Novo)</th>
                      <th className="py-3 px-4">Justificativa / Ref.</th>
                      <th className="py-3 px-4 text-right">Correção</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredMovements.map((mov) => (
                      <tr key={mov.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums text-xs text-slate-600 dark:text-slate-300">
                          {formatDateTime(mov.createdAt)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {mov.productName}
                          </div>
                          {mov.productSku && (
                            <div className="font-mono text-[11px] text-slate-400">
                              SKU: {mov.productSku}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-medium text-slate-700 dark:text-slate-200 text-xs">
                          {MOVEMENT_TYPE_LABELS[mov.movementType] ?? mov.movementType}
                        </td>
                        <td
                          className={`py-3 px-4 text-right whitespace-nowrap tabular-nums font-semibold ${
                            mov.qtyDelta > 0
                              ? 'text-[#10B981]'
                              : mov.qtyDelta < 0
                                ? 'text-[#EF4444]'
                                : 'text-slate-500'
                          }`}
                        >
                          {mov.qtyDelta > 0 ? `+${mov.qtyDelta}` : mov.qtyDelta}{' '}
                          <span className="text-[11px] font-normal text-slate-400">
                            {mov.productUnit}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
                          {mov.previousStock} → <span className="font-semibold">{mov.newStock}</span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-xs">
                          <div className="truncate" title={mov.note ?? ''}>
                            {mov.note || '—'}
                          </div>
                          {mov.referenceId && (
                            <div className="font-mono text-[11px] text-slate-400">
                              Ref: {mov.referenceId}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenMovementModal(mov.productId, 'correction', mov)
                            }
                            className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#10B981] hover:text-[#10B981] transition-colors cursor-pointer"
                          >
                            Corrigir
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

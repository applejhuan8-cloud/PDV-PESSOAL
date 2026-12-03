import { useEffect, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import type { Product, ProductPriceHistory, StockMovement } from '../types';
import { formatBRL, formatDateTime } from '../utils/formatters';

interface ProductHistoryModalProps {
  isOpen: boolean;
  product: Product | null;
  onClose: () => void;
  onCorrectMovement: (movement: StockMovement) => void;
}

const MOVEMENT_LABELS: Record<string, string> = {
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

const PRICE_CHANGE_LABELS: Record<string, string> = {
  initial: 'Cadastro Inicial',
  sale_price: 'Alteração de Preço',
  cost_price: 'Alteração de Custo',
  price_and_cost: 'Preço e Custo',
};

export function ProductHistoryModal({
  isOpen,
  product,
  onClose,
  onCorrectMovement,
}: ProductHistoryModalProps) {
  const [tab, setTab] = useState<'stock' | 'prices'>('stock');
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [priceHistory, setPriceHistory] = useState<ProductPriceHistory[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !product) return;
    setTab('stock');
    setIsLoading(true);
    setError(null);

    Promise.all([
      api.fetchProductMovements(product.id),
      api.fetchProductPriceHistory(product.id),
    ])
      .then(([movs, prices]) => {
        setMovements(movs);
        setPriceHistory(prices);
      })
      .catch((err) => {
        setError(
          err instanceof ApiClientError ? err.message : 'Erro ao carregar histórico.'
        );
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [isOpen, product]);

  if (!isOpen || !product) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-history-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2
              id="product-history-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              Histórico: {product.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              Saldo atual: {product.stock} {product.unit || 'un'}
              {product.sku && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono">SKU {product.sku}</span>
                </>
              )}
              <span aria-hidden="true"> · </span>
              Venda: {formatBRL(product.price)}
              {product.costPrice !== null && product.costPrice !== undefined && (
                <>
                  <span aria-hidden="true"> · </span>
                  Custo: {formatBRL(product.costPrice)}
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar histórico do produto"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'stock'
                ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Movimentações de Estoque ({movements.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('prices')}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'prices'
                ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Preços e Custos ({priceHistory.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {isLoading ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              Carregando registros...
            </p>
          ) : error ? (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-4 text-sm text-[#EF4444]">
              {error}
            </div>
          ) : tab === 'stock' ? (
            movements.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-10 text-center">
                Nenhuma movimentação de estoque registrada para este produto.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3.5">Data / Hora</th>
                      <th className="py-2.5 px-3.5">Tipo</th>
                      <th className="py-2.5 px-3.5 text-right">Qtd</th>
                      <th className="py-2.5 px-3.5 text-right">Saldo</th>
                      <th className="py-2.5 px-3.5">Justificativa</th>
                      <th className="py-2.5 px-3.5 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
                    {movements.map((mov) => (
                      <tr key={mov.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3.5 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300 text-xs">
                          {formatDateTime(mov.createdAt)}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">
                          {MOVEMENT_LABELS[mov.movementType] ?? mov.movementType}
                        </td>
                        <td
                          className={`py-2.5 px-3.5 text-right whitespace-nowrap tabular-nums font-semibold ${
                            mov.qtyDelta > 0
                              ? 'text-[#10B981]'
                              : mov.qtyDelta < 0
                                ? 'text-[#EF4444]'
                                : 'text-slate-500'
                          }`}
                        >
                          {mov.qtyDelta > 0 ? `+${mov.qtyDelta}` : mov.qtyDelta}
                        </td>
                        <td className="py-2.5 px-3.5 text-right whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
                          {mov.previousStock} → <span className="font-semibold">{mov.newStock}</span>
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-600 dark:text-slate-400 max-w-xs">
                          <div className="truncate" title={mov.note ?? ''}>
                            {mov.note || '—'}
                          </div>
                          {mov.referenceId && (
                            <div className="font-mono text-[11px] text-slate-400">
                              Ref: {mov.referenceId}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onCorrectMovement(mov)}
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
            )
          ) : priceHistory.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-10 text-center">
              Nenhuma alteração de preço ou custo registrada ainda.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3.5">Data / Hora</th>
                    <th className="py-2.5 px-3.5">Evento</th>
                    <th className="py-2.5 px-3.5 text-right">Custo (Ant. → Novo)</th>
                    <th className="py-2.5 px-3.5 text-right">Venda (Ant. → Novo)</th>
                    <th className="py-2.5 px-3.5">Motivo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
                  {priceHistory.map((ph) => (
                    <tr key={ph.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3.5 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300 text-xs">
                        {formatDateTime(ph.createdAt)}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">
                        {PRICE_CHANGE_LABELS[ph.changeType] ?? ph.changeType}
                      </td>
                      <td className="py-2.5 px-3.5 text-right whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
                        {ph.previousCostPrice !== null ? formatBRL(ph.previousCostPrice) : '—'}
                        {' → '}
                        <span className="font-semibold">
                          {ph.newCostPrice !== null ? formatBRL(ph.newCostPrice) : '—'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-right whitespace-nowrap tabular-nums text-slate-900 dark:text-slate-100">
                        {ph.previousSalePrice !== null ? formatBRL(ph.previousSalePrice) : '—'}
                        {' → '}
                        <span className="font-semibold text-[#10B981]">
                          {formatBRL(ph.newSalePrice)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-600 dark:text-slate-400">
                        {ph.reason || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

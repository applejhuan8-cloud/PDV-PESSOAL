import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import { Operator, Product, Sale, SaleReturn } from '../types';
import { formatBRL, formatDateTime, getLocalDateString } from '../utils/formatters';
import { CustomersPanel } from './CustomersPanel';
import { PrintableDocument } from './DocumentPrintView';
import { PostSaleModal } from './PostSaleModal';

interface SalesHistoryProps {
  sales: Sale[];
  products: Product[];
  activeOperatorName: string;
  activeOperator?: Operator | null;
  onPrintReceipt: (sale: Sale) => void;
  onPrintDocument: (doc: PrintableDocument) => void;
  onSalesChanged: () => Promise<void>;
  onCustomersChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const SALE_STATUS_LABELS: Record<string, string> = {
  completed: 'Concluída',
  partially_returned: 'Devolvida Parcial',
  returned: 'Devolvida Total',
  cancelled: 'Cancelada',
};

const REFUND_LABELS: Record<string, string> = {
  cash: 'Dinheiro',
  pix: 'Pix',
  debit: 'Débito',
  credit_reversal: 'Estorno Crédito',
  store_credit: 'Crédito Cliente',
  none: 'Sem reembolso',
};

export function SalesHistory({
  sales,
  products,
  activeOperatorName,
  activeOperator = null,
  onPrintReceipt,
  onPrintDocument,
  onSalesChanged,
  onCustomersChanged,
  onNotify,
}: SalesHistoryProps) {
  const canRefundSale = activeOperator ? activeOperator.canRefundSale : true;
  const canCancelSale = activeOperator ? activeOperator.canCancelSale : true;
  const [subTab, setSubTab] = useState<'sales' | 'returns' | 'customers'>('sales');
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateString());
  const [showAllDates, setShowAllDates] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [saleReturns, setSaleReturns] = useState<SaleReturn[]>([]);
  const [isLoadingReturns, setIsLoadingReturns] = useState(false);

  const [postSaleTarget, setPostSaleTarget] = useState<{
    sale: Sale;
    mode: 'return' | 'cancel';
  } | null>(null);

  const loadReturns = useCallback(async () => {
    setIsLoadingReturns(true);
    try {
      const list = await api.fetchSaleReturns();
      setSaleReturns(list);
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao carregar devoluções.';
      onNotify('error', msg);
    } finally {
      setIsLoadingReturns(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (subTab === 'returns') {
      void loadReturns();
    }
  }, [subTab, loadReturns]);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...sales].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    return sorted.filter((sale) => {
      if (!showAllDates && selectedDate) {
        if (getLocalDateString(sale.timestamp) !== selectedDate) return false;
      }
      if (statusFilter !== 'all' && (sale.status ?? 'completed') !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const numStr = sale.saleNumber ? String(sale.saleNumber) : '';
      const customerStr = (sale.customerName ?? '').toLowerCase();
      const itemsStr = sale.items.map((i) => i.name.toLowerCase()).join(' ');
      return (
        numStr.includes(q) ||
        sale.id.toLowerCase().includes(q) ||
        customerStr.includes(q) ||
        itemsStr.includes(q) ||
        sale.paymentMethod.toLowerCase().includes(q)
      );
    });
  }, [sales, selectedDate, showAllDates, statusFilter, searchQuery]);

  const totalSelected = useMemo(
    () =>
      filteredSales
        .filter((s) => s.status !== 'cancelled')
        .reduce((sum, sale) => sum + (sale.netTotal ?? sale.total), 0),
    [filteredSales]
  );

  const activeSalesCount = useMemo(
    () => filteredSales.filter((s) => s.status !== 'cancelled').length,
    [filteredSales]
  );

  const avgTicket = activeSalesCount > 0 ? totalSelected / activeSalesCount : 0;

  return (
    <div className="space-y-5">
      {/* Module Sub-Tabs */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 pt-3 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-6 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubTab('sales')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'sales'
                ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Vendas ({sales.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('returns')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'returns'
                ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Devoluções e Trocas
          </button>
          <button
            type="button"
            onClick={() => setSubTab('customers')}
            className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'customers'
                ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Clientes e Crediário
          </button>
        </div>
      </div>

      {subTab === 'sales' ? (
        <>
          {/* Top Filter & Summary Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {showAllDates ? 'Receita Líquida Geral' : 'Receita Líquida do Dia'}
                </p>
                <p className="mt-1 text-2xl sm:text-3xl font-bold tabular-nums text-[#10B981]">
                  {formatBRL(totalSelected)}
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {activeSalesCount} {activeSalesCount === 1 ? 'venda ativa' : 'vendas ativas'} ·
                  Ticket {formatBRL(avgTicket)}
                </p>
              </div>
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-[#10B981]">
                <i className="fa-solid fa-chart-line text-xl" aria-hidden="true" />
              </div>
            </div>

            <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Histórico de Vendas e Pós-Venda
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Consulte por número, cliente ou data, reimprima cupons ou realize devoluções/trocas e cancelamentos.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={filteredSales.length === 0}
                  onClick={() =>
                    onPrintDocument({
                      type: 'sales_report',
                      format: 'a4',
                      sales: filteredSales,
                      subtitle: showAllDates ? 'Todas as datas' : `Data: ${selectedDate}`,
                    })
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#10B981] hover:text-[#10B981] disabled:opacity-45 cursor-pointer inline-flex items-center gap-1.5 shrink-0"
                >
                  <i className="fa-solid fa-print text-xs" aria-hidden="true" />
                  <span>Imprimir Relatório (A4)</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por #número, cliente ou produto..."
                  className="flex-1 min-w-[180px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100"
                />

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="all">Status: Todos</option>
                  <option value="completed">Concluídas</option>
                  <option value="partially_returned">Devolvidas Parcial</option>
                  <option value="returned">Devolvidas Total</option>
                  <option value="cancelled">Canceladas</option>
                </select>

                <input
                  type="date"
                  aria-label="Filtrar vendas por data"
                  value={selectedDate}
                  onChange={(e) => {
                    setSelectedDate(e.target.value);
                    setShowAllDates(false);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs sm:text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />

                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(getLocalDateString());
                    setShowAllDates(false);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    !showAllDates && selectedDate === getLocalDateString()
                      ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Hoje
                </button>

                <button
                  type="button"
                  onClick={() => setShowAllDates((prev) => !prev)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    showAllDates
                      ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Todas as datas
                </button>
              </div>
            </div>
          </div>

          {/* Sales Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {filteredSales.length === 0 ? (
              <div className="py-16 px-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 mb-3">
                  <i className="fa-solid fa-receipt text-lg" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Nenhuma venda encontrada
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Ajuste os filtros ou finalize uma nova venda na Frente de Caixa.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4"># / Data</th>
                      <th className="py-3 px-4">Itens / Cliente</th>
                      <th className="py-3 px-4">Pagamento</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredSales.map((sale) => {
                      const totalUnits = sale.items.reduce((sum, item) => sum + item.qty, 0);
                      const itemsSummary = sale.items
                        .map((item) => `${item.qty}x ${item.name}`)
                        .join(', ');
                      const statusKey = sale.status ?? 'completed';
                      const isCancelled = statusKey === 'cancelled';

                      return (
                        <tr
                          key={sale.id}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                            isCancelled ? 'opacity-65' : ''
                          }`}
                        >
                          <td className="py-3 px-4 whitespace-nowrap text-xs">
                            <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                              #{sale.saleNumber ?? sale.id.slice(-6)}
                            </div>
                            <div className="tabular-nums text-slate-500 dark:text-slate-400">
                              {formatDateTime(sale.timestamp)}
                            </div>
                          </td>
                          <td className="py-3 px-4 max-w-md">
                            <div
                              className="text-slate-900 dark:text-slate-100 font-medium truncate"
                              title={itemsSummary}
                            >
                              {itemsSummary}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {totalUnits} un. · Subtotal {formatBRL(sale.subtotal)}
                              {sale.customerName ? ` · Cliente: ${sale.customerName}` : ''}
                              {sale.operatorName ? ` · Op.: ${sale.operatorName}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">
                            <div>{sale.paymentMethod}</div>
                            {(sale.promotionDiscount ?? 0) > 0 || sale.discountPercent > 0 ? (
                              <div className="text-[11px] text-[#10B981]">
                                Desc.:{' '}
                                {formatBRL(
                                  (sale.promotionDiscount ?? 0) + (sale.manualDiscount ?? 0)
                                )}
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold">
                            <span
                              className={
                                isCancelled
                                  ? 'text-[#EF4444]'
                                  : statusKey === 'completed'
                                    ? 'text-[#10B981]'
                                    : 'text-amber-600 dark:text-amber-400'
                              }
                            >
                              {SALE_STATUS_LABELS[statusKey] ?? statusKey}
                            </span>
                            {(sale.returned ?? 0) > 0 && (
                              <div className="text-[11px] text-amber-600 font-normal tabular-nums">
                                Devolvido: {formatBRL(sale.returned ?? 0)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            <div>{formatBRL(sale.total)}</div>
                            {sale.netTotal !== undefined && sale.netTotal !== sale.total && (
                              <div className="text-[11px] text-slate-500 font-normal">
                                Líq: {formatBRL(sale.netTotal)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onPrintReceipt(sale)}
                                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#10B981] hover:text-[#10B981] cursor-pointer"
                              >
                                Imprimir
                              </button>
                              {!isCancelled && (
                                <>
                                  <button
                                    type="button"
                                    disabled={!canRefundSale}
                                    title={
                                      !canRefundSale
                                        ? 'Operador sem permissão para devolução ou troca'
                                        : undefined
                                    }
                                    onClick={() =>
                                      setPostSaleTarget({ sale, mode: 'return' })
                                    }
                                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-500 hover:text-amber-600 disabled:opacity-45 cursor-pointer"
                                  >
                                    Devolver / Trocar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!canCancelSale}
                                    title={
                                      !canCancelSale
                                        ? 'Operador sem permissão para cancelar vendas'
                                        : undefined
                                    }
                                    onClick={() =>
                                      setPostSaleTarget({ sale, mode: 'cancel' })
                                    }
                                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/50 text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-45 cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : subTab === 'returns' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Histórico de Devoluções e Trocas
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Registros de pós-venda com rastreamento de reembolso, crédito em loja, troca e reposição de estoque.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadReturns()}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Atualizar
            </button>
          </div>

          {isLoadingReturns ? (
            <div className="py-12 text-center text-sm text-slate-500">Carregando...</div>
          ) : saleReturns.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Nenhuma devolução ou troca registrada.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500">
                    <th className="py-2.5 px-3">Data</th>
                    <th className="py-2.5 px-3">Venda</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3">Motivo / Resp.</th>
                    <th className="py-2.5 px-3">Modalidade</th>
                    <th className="py-2.5 px-3 text-right">Valor</th>
                    <th className="py-2.5 px-3 text-right">Comprovante</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {saleReturns.map((ret) => {
                    const origSale = sales.find((s) => s.id === ret.saleId);
                    return (
                      <tr key={ret.id}>
                        <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-xs text-slate-500">
                          {formatDateTime(ret.createdAt)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs font-semibold">
                          #{ret.saleNumber ?? ret.saleId.slice(-6)}
                          {ret.customerName && (
                            <div className="font-sans font-normal text-slate-500">
                              {ret.customerName}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs font-semibold">
                          {ret.returnType === 'total'
                            ? 'Total'
                            : ret.returnType === 'exchange'
                              ? 'Troca'
                              : 'Parcial'}
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          <div className="text-slate-800 dark:text-slate-200">{ret.reason}</div>
                          <div className="text-slate-400">Resp.: {ret.responsible}</div>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {REFUND_LABELS[ret.refundMethod] ?? ret.refundMethod}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                          {formatBRL(ret.totalReturned)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {origSale && (
                            <button
                              type="button"
                              onClick={() =>
                                onPrintDocument({
                                  type: 'post_sale_voucher',
                                  format: '80mm',
                                  mode: 'return',
                                  sale: origSale,
                                  saleReturn: ret,
                                })
                              }
                              className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 hover:border-[#10B981] cursor-pointer"
                            >
                              Imprimir
                            </button>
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
        <CustomersPanel
          activeOperator={activeOperator}
          onCustomersChanged={onCustomersChanged}
          onPrintDocument={onPrintDocument}
          onNotify={onNotify}
        />
      )}

      <PostSaleModal
        isOpen={Boolean(postSaleTarget)}
        sale={postSaleTarget?.sale ?? null}
        products={products}
        initialMode={postSaleTarget?.mode ?? 'return'}
        activeOperatorName={activeOperatorName}
        onClose={() => setPostSaleTarget(null)}
        onSuccess={async () => {
          await onSalesChanged();
          await loadReturns();
        }}
        onPrintDocument={onPrintDocument}
        onNotify={onNotify}
      />
    </div>
  );
}

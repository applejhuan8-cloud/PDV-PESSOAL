import { useMemo, useState } from 'react';
import { Sale } from '../types';
import { formatBRL, formatDateTime, getLocalDateString } from '../utils/formatters';

interface SalesHistoryProps {
  sales: Sale[];
  onPrintReceipt: (sale: Sale) => void;
}

export function SalesHistory({ sales, onPrintReceipt }: SalesHistoryProps) {
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateString());
  const [showAllDates, setShowAllDates] = useState<boolean>(false);

  const filteredSales = useMemo(() => {
    const sorted = [...sales].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    if (showAllDates || !selectedDate) {
      return sorted;
    }
    return sorted.filter((sale) => getLocalDateString(sale.timestamp) === selectedDate);
  }, [sales, selectedDate, showAllDates]);

  const totalSelected = useMemo(
    () => filteredSales.reduce((sum, sale) => sum + sale.total, 0),
    [filteredSales]
  );

  const avgTicket = filteredSales.length > 0 ? totalSelected / filteredSales.length : 0;

  return (
    <div className="space-y-6">
      {/* Top Filter & Summary Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Highlight Total do Dia Card */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {showAllDates ? 'Total Geral Registrado' : 'Total do Dia'}
            </p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-[#10B981]">
              {formatBRL(totalSelected)}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredSales.length} {filteredSales.length === 1 ? 'venda' : 'vendas'}
              <span aria-hidden="true"> · </span>
              Ticket médio {formatBRL(avgTicket)}
            </p>
          </div>
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-[#10B981]">
            <i className="fa-solid fa-chart-line text-xl" aria-hidden="true" />
          </div>
        </div>

        {/* Date Picker & Controls */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Histórico de Vendas
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Filtre por data para consultar o faturamento diário e reimprimir comprovantes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative">
              <input
                type="date"
                aria-label="Filtrar vendas por data"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setShowAllDates(false);
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedDate(getLocalDateString());
                setShowAllDates(false);
              }}
              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                !showAllDates && selectedDate === getLocalDateString()
                  ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Hoje
            </button>

            <button
              type="button"
              onClick={() => setShowAllDates((prev) => !prev)}
              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showAllDates
                  ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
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
              {showAllDates
                ? 'As vendas finalizadas na Frente de Caixa aparecerão aqui.'
                : 'Não há vendas registradas para a data selecionada.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Data / Hora</th>
                  <th className="py-3 px-4">Itens</th>
                  <th className="py-3 px-4">Forma de Pagamento</th>
                  <th className="py-3 px-4 text-right">Desconto</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Comprovante</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredSales.map((sale) => {
                  const totalUnits = sale.items.reduce((sum, item) => sum + item.qty, 0);
                  const itemsSummary = sale.items
                    .map((item) => `${item.qty}x ${item.name}`)
                    .join(', ');

                  return (
                    <tr
                      key={sale.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300 text-xs font-medium">
                        {formatDateTime(sale.timestamp)}
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <div className="text-slate-900 dark:text-slate-100 font-medium truncate" title={itemsSummary}>
                          {itemsSummary}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {totalUnits} {totalUnits === 1 ? 'unidade' : 'unidades'}
                          <span aria-hidden="true"> · </span>
                          Subtotal {formatBRL(sale.subtotal)}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {sale.paymentMethod}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums text-slate-500 dark:text-slate-400">
                        {sale.discountPercent > 0 ? `${sale.discountPercent}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatBRL(sale.total)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPrintReceipt(sale)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#10B981] hover:text-[#10B981] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <i className="fa-solid fa-print" aria-hidden="true" />
                          <span>Imprimir</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

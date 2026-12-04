import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import { InventoryCount, InventoryDivergenceReport, Operator, Product } from '../types';
import { formatBRL, formatDateTime, generateId } from '../utils/formatters';
import { PrintableDocument } from './DocumentPrintView';

interface InventoryCountsPanelProps {
  products: Product[];
  activeOperatorName: string;
  activeOperator?: Operator | null;
  onInventoryUpdated: () => Promise<void>;
  onPrintDocument: (doc: PrintableDocument) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function InventoryCountsPanel({
  products,
  activeOperatorName,
  activeOperator = null,
  onInventoryUpdated,
  onPrintDocument,
  onNotify,
}: InventoryCountsPanelProps) {
  const canApproveInventory = activeOperator ? activeOperator.canApproveInventory : true;

  const [counts, setCounts] = useState<InventoryCount[]>([]);
  const [selectedCountId, setSelectedCountId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isSavingItems, setIsSavingItems] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [scanQuery, setScanQuery] = useState('');
  const [divergenceReport, setDivergenceReport] = useState<InventoryDivergenceReport | null>(null);
  const [isLoadingDivergence, setIsLoadingDivergence] = useState(false);

  const [title, setTitle] = useState('');
  const [scope, setScope] = useState<'all' | 'category' | 'selected'>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [selectedProdIds, setSelectedProdIds] = useState<string[]>([]);
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { countedStock: string; reason: string }>
  >({});

  const categories = useMemo(
    () =>
      Array.from(new Set(products.map((p) => p.category.trim()).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      ),
    [products]
  );

  const loadCounts = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await api.fetchInventoryCounts();
      setCounts(list);
      setSelectedCountId((prev) => prev ?? list[0]?.id ?? null);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao carregar inventários.');
    } finally {
      setIsLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts]);

  const activeCount = useMemo(
    () => counts.find((c) => c.id === selectedCountId) ?? null,
    [counts, selectedCountId]
  );

  useEffect(() => {
    if (!activeCount) return;
    const next: Record<string, { countedStock: string; reason: string }> = {};
    for (const item of activeCount.items) {
      next[item.productId] = {
        countedStock: item.countedStock !== null ? String(item.countedStock) : '',
        reason: item.reason || '',
      };
    }
    setDraftEdits(next);
  }, [activeCount]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    if (!title.trim()) {
      onNotify('error', 'Informe o título do inventário.');
      return;
    }
    if (scope === 'category' && !categoryFilter) {
      onNotify('error', 'Selecione a categoria.');
      return;
    }
    if (scope === 'selected' && selectedProdIds.length === 0) {
      onNotify('error', 'Selecione ao menos um produto.');
      return;
    }

    setIsCreating(true);
    try {
      const created = await api.createInventoryCount({
        title: title.trim(),
        scope,
        categoryFilter: scope === 'category' ? categoryFilter : null,
        productIds: scope === 'selected' ? selectedProdIds : undefined,
        openedBy: activeOperatorName || 'Operador Principal',
      });
      setTitle('');
      setSelectedProdIds([]);
      await loadCounts();
      setSelectedCountId(created.id);
      onNotify('success', `Inventário "${created.title}" aberto com ${created.itemsCount} item(ns).`);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao abrir inventário.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleSaveCounts = async (): Promise<boolean> => {
    if (!activeCount || activeCount.status !== 'open' || isSavingItems) return false;
    setIsSavingItems(true);
    try {
      const payload = activeCount.items.map((it) => {
        const draft = draftEdits[it.productId];
        const raw = draft?.countedStock.trim() ?? '';
        const countedStock = raw === '' ? null : Math.max(0, Math.round(Number(raw)));
        return {
          productId: it.productId,
          countedStock,
          reason: draft?.reason.trim() || null,
        };
      });
      await api.updateInventoryCountItems(
        activeCount.id,
        payload,
        activeOperatorName || 'Operador Principal'
      );
      await loadCounts();
      onNotify('success', 'Contagem salva com sucesso.');
      return true;
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao salvar contagem.');
      return false;
    } finally {
      setIsSavingItems(false);
    }
  };

  const handleScanKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!activeCount || activeCount.status !== 'open') return;
    const q = scanQuery.trim().toLowerCase();
    if (!q) return;

    const matchedProduct = products.find(
      (p) =>
        (p.barcode ?? '').trim().toLowerCase() === q ||
        (p.sku ?? '').trim().toLowerCase() === q ||
        p.name.toLowerCase().includes(q)
    );
    const matchedItem = activeCount.items.find(
      (it) =>
        (matchedProduct && it.productId === matchedProduct.id) ||
        it.productSku.trim().toLowerCase() === q ||
        it.productName.toLowerCase().includes(q)
    );
    if (!matchedItem) {
      onNotify('error', `Nenhum item encontrado nesta contagem para "${scanQuery.trim()}".`);
      return;
    }

    setDraftEdits((prev) => {
      const current = prev[matchedItem.productId] ?? {
        countedStock: matchedItem.countedStock !== null ? String(matchedItem.countedStock) : '',
        reason: matchedItem.reason || '',
      };
      const base = current.countedStock.trim() === '' ? 0 : Math.max(0, Number(current.countedStock) || 0);
      return {
        ...prev,
        [matchedItem.productId]: {
          ...current,
          countedStock: String(base + 1),
        },
      };
    });
    setScanQuery('');
    onNotify('success', `+1 contado para ${matchedItem.productName}`);
  };

  const handleOpenDivergenceReport = async () => {
    if (!activeCount) return;
    setIsLoadingDivergence(true);
    try {
      const rep = await api.fetchInventoryDivergenceReport(activeCount.id);
      setDivergenceReport(rep);
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao carregar relatório de divergências.'
      );
    } finally {
      setIsLoadingDivergence(false);
    }
  };

  const handleApprove = async () => {
    if (!activeCount || activeCount.status !== 'open' || isApproving) return;
    if (!canApproveInventory) {
      onNotify('error', 'Operador atual não possui permissão para aprovar inventário.');
      return;
    }
    const saved = await handleSaveCounts();
    if (!saved) return;

    setIsApproving(true);
    try {
      const res = await api.approveInventoryCount(activeCount.id, {
        approvedBy: activeOperatorName || 'Operador Principal',
        idempotencyKey: generateId('invapp'),
      });
      await loadCounts();
      await onInventoryUpdated();
      onNotify(
        'success',
        `Inventário aprovado! ${res.adjustmentsCount} ajuste(s) aplicados ao estoque.`
      );
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao aprovar inventário.');
    } finally {
      setIsApproving(false);
    }
  };

  const handleExportInventoryCsv = async () => {
    if (!activeCount) return;
    try {
      const { filename, csv } = await api.exportCsv('inventory', {
        inventoryCountId: activeCount.id,
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao exportar CSV.');
    }
  };

  return (
    <div className="p-5 space-y-6">
      <form
        onSubmit={handleCreate}
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Abrir Nova Contagem de Inventário Físico
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Título / Referência
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Balanço Mensal - Mercearia"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Escopo
            </label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'all' | 'category' | 'selected')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="all">Todos os produtos</option>
              <option value="category">Por categoria</option>
              <option value="selected">Produtos selecionados</option>
            </select>
          </div>
          {scope === 'category' && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Categoria
              </label>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="">Escolha...</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className={scope === 'category' ? 'sm:col-span-2' : 'sm:col-span-4 flex justify-end'}>
            <button
              type="submit"
              disabled={isCreating}
              className="w-full sm:w-auto px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer"
            >
              {isCreating ? 'Abrindo...' : 'Iniciar Contagem'}
            </button>
          </div>
        </div>

        {scope === 'selected' && (
          <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            {products
              .filter((p) => !p.isKit && p.active !== false)
              .map((p) => (
                <label key={p.id} className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedProdIds.includes(p.id)}
                    onChange={(e) =>
                      setSelectedProdIds((prev) =>
                        e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)
                      )
                    }
                    className="rounded border-slate-300 text-[#10B981]"
                  />
                  <span className="truncate">{p.name}</span>
                </label>
              ))}
          </div>
        )}
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Inventory list */}
        <div className="lg:col-span-4 space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Inventários ({counts.length})
          </h4>
          {isLoading ? (
            <p className="text-xs text-slate-500">Carregando...</p>
          ) : counts.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhum inventário registrado.</p>
          ) : (
            <div className="space-y-2">
              {counts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCountId(c.id)}
                  className={`w-full text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                    selectedCountId === c.id
                      ? 'border-[#10B981] bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {c.title}
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        c.status === 'approved' ? 'text-[#10B981]' : 'text-amber-600'
                      }`}
                    >
                      {c.status === 'approved' ? 'Aprovado' : 'Em aberto'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {c.countedItemsCount}/{c.itemsCount} contados · {c.divergentItemsCount} divergência(s)
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{formatDateTime(c.openedAt)}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Active Inventory Editor */}
        <div className="lg:col-span-8">
          {!activeCount ? (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500">
              Selecione ou abra um inventário físico para lançar as contagens.
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeCount.title}
                  </h4>
                  <p className="text-xs text-slate-500">
                    Aberto por {activeCount.openedBy} · {formatDateTime(activeCount.openedAt)}
                    {activeCount.approvedBy ? ` · Aprovado por ${activeCount.approvedBy}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoadingDivergence}
                    onClick={() => void handleOpenDivergenceReport()}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#10B981] hover:text-[#10B981] cursor-pointer"
                  >
                    {isLoadingDivergence ? 'Carregando...' : 'Divergências'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportInventoryCsv}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Exportar CSV
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onPrintDocument({
                        type: 'inventory_report',
                        format: 'a4',
                        inventoryCount: activeCount,
                      })
                    }
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Imprimir A4
                  </button>
                  {activeCount.status === 'open' && (
                    <>
                      <button
                        type="button"
                        disabled={isSavingItems}
                        onClick={handleSaveCounts}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {isSavingItems ? 'Salvando...' : 'Salvar Rascunho'}
                      </button>
                      <button
                        type="button"
                        disabled={isApproving || !canApproveInventory}
                        title={
                          !canApproveInventory
                            ? 'Operador atual não tem permissão para aprovar inventário'
                            : undefined
                        }
                        onClick={handleApprove}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white cursor-pointer"
                      >
                        {isApproving ? 'Aprovando...' : 'Aprovar e Ajustar Estoque'}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {activeCount.status === 'open' && (
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2">
                  <i className="fa-solid fa-barcode text-xs text-slate-400" aria-hidden="true" />
                  <input
                    type="text"
                    value={scanQuery}
                    onChange={(e) => setScanQuery(e.target.value)}
                    onKeyDown={handleScanKeyDown}
                    placeholder="Bipar código de barras, SKU ou nome + Enter para somar +1..."
                    className="flex-1 text-xs bg-transparent focus:outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500">
                      <th className="py-2 px-3">Produto</th>
                      <th className="py-2 px-3 text-right">Snapshot</th>
                      <th className="py-2 px-3 text-right">Mov. Conc.</th>
                      <th className="py-2 px-3 text-right">Contado</th>
                      <th className="py-2 px-3 text-right">Divergência</th>
                      <th className="py-2 px-3">Justificativa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {activeCount.items.map((it) => {
                      const draft = draftEdits[it.productId] ?? {
                        countedStock: it.countedStock !== null ? String(it.countedStock) : '',
                        reason: it.reason || '',
                      };
                      const expectedNow = it.snapshotStock + it.concurrentDelta;
                      const parsedCounted =
                        draft.countedStock.trim() === '' ? null : Number(draft.countedStock);
                      const diff =
                        activeCount.status === 'approved'
                          ? it.difference
                          : parsedCounted !== null && !Number.isNaN(parsedCounted)
                            ? parsedCounted - expectedNow
                            : null;

                      return (
                        <tr key={it.id}>
                          <td className="py-2 px-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                              <span>{it.productName}</span>
                              {it.recounts && it.recounts.length > 0 && (
                                <span
                                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                  title={it.recounts
                                    .map(
                                      (r) =>
                                        `#${r.countIndex}: ${r.countedStock} (${r.responsible || 'Op.'})`
                                    )
                                    .join('\n')}
                                >
                                  {it.recounts.length} recont.
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono">
                              {it.productSku || '—'}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">{it.snapshotStock}</td>
                          <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                            {it.concurrentDelta > 0 ? `+${it.concurrentDelta}` : it.concurrentDelta}
                          </td>
                          <td className="py-2 px-3 text-right">
                            {activeCount.status === 'open' ? (
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={draft.countedStock}
                                onChange={(e) =>
                                  setDraftEdits((prev) => ({
                                    ...prev,
                                    [it.productId]: {
                                      ...draft,
                                      countedStock: e.target.value,
                                    },
                                  }))
                                }
                                className="w-20 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right tabular-nums"
                              />
                            ) : (
                              <span className="tabular-nums font-semibold">
                                {it.countedStock ?? '—'}
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-2 px-3 text-right tabular-nums font-semibold ${
                              diff === null || diff === 0
                                ? 'text-slate-500'
                                : diff > 0
                                  ? 'text-[#10B981]'
                                  : 'text-[#EF4444]'
                            }`}
                          >
                            {diff === null ? '—' : diff > 0 ? `+${diff}` : diff}
                          </td>
                          <td className="py-2 px-3">
                            {activeCount.status === 'open' ? (
                              <input
                                type="text"
                                value={draft.reason}
                                placeholder={diff && diff !== 0 ? 'Obrigatório...' : 'Opcional'}
                                onChange={(e) =>
                                  setDraftEdits((prev) => ({
                                    ...prev,
                                    [it.productId]: {
                                      ...draft,
                                      reason: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                              />
                            ) : (
                              <span>{it.reason || '—'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {divergenceReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setDivergenceReport(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Relatório de Divergências — {divergenceReport.inventoryCount.title}
                </h3>
                <p className="text-xs text-slate-500">
                  {divergenceReport.summary.divergentItemsCount} item(ns) com divergência de{' '}
                  {divergenceReport.summary.countedItemsCount} contado(s)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPrintDocument({
                      type: 'inventory_divergence_report',
                      format: 'a4',
                      report: divergenceReport,
                    })
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#10B981] hover:text-[#10B981] cursor-pointer"
                >
                  Imprimir A4
                </button>
                <button
                  type="button"
                  onClick={() => setDivergenceReport(null)}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <i className="fa-solid fa-xmark" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">Sobras (un.)</div>
                  <div className="text-base font-bold text-[#10B981] tabular-nums mt-0.5">
                    +{divergenceReport.summary.surplusUnits}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">Faltas (un.)</div>
                  <div className="text-base font-bold text-[#EF4444] tabular-nums mt-0.5">
                    -{divergenceReport.summary.shortageUnits}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">Impacto Sobras</div>
                  <div className="text-base font-bold text-[#10B981] tabular-nums mt-0.5">
                    +{formatBRL(divergenceReport.summary.surplusCostCents / 100)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">Impacto Faltas / Líq.</div>
                  <div className="text-base font-bold tabular-nums mt-0.5">
                    {formatBRL(divergenceReport.summary.netCostImpactCents / 100)}
                  </div>
                </div>
              </div>

              {divergenceReport.items.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Nenhuma divergência identificada nos itens contados.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                        <th className="py-2 px-3">Produto</th>
                        <th className="py-2 px-3 text-right">Esperado</th>
                        <th className="py-2 px-3 text-right">Contado</th>
                        <th className="py-2 px-3 text-right">Dif.</th>
                        <th className="py-2 px-3 text-right">Impacto Custo</th>
                        <th className="py-2 px-3">Motivo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {divergenceReport.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2 px-3 font-medium">{it.productName}</td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {it.snapshotStock + it.concurrentDelta}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {it.countedStock ?? '—'}
                          </td>
                          <td
                            className={`py-2 px-3 text-right tabular-nums font-semibold ${
                              (it.difference ?? 0) > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                            }`}
                          >
                            {(it.difference ?? 0) > 0 ? `+${it.difference}` : it.difference}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {formatBRL(it.costImpactCents / 100)}
                          </td>
                          <td className="py-2 px-3">{it.reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import { BatchesSummary, BatchMovement, Operator, Product, ProductBatch } from '../types';
import { formatBRL, formatDateTime } from '../utils/formatters';

interface BatchesPanelProps {
  products: Product[];
  activeOperator?: Operator | null;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const EXPIRY_LABELS: Record<string, string> = {
  expired: 'Vencido',
  expiring_soon: 'Vencendo em breve',
  valid: 'Válido',
  empty: 'Zerado',
};

export function BatchesPanel({ products, activeOperator = null, onNotify }: BatchesPanelProps) {
  const canAdjustStock = activeOperator ? activeOperator.canAdjustStock : true;
  const [batches, setBatches] = useState<ProductBatch[]>([]);
  const [summary, setSummary] = useState<BatchesSummary | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [productId, setProductId] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [qty, setQty] = useState('10');
  const [unitCostStr, setUnitCostStr] = useState('');
  const [manufactureDate, setManufactureDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');

  // Movements modal
  const [movementsBatch, setMovementsBatch] = useState<ProductBatch | null>(null);
  const [movementsList, setMovementsList] = useState<BatchMovement[]>([]);
  const [isLoadingMovements, setIsLoadingMovements] = useState(false);

  // Adjust modal
  const [adjustBatch, setAdjustBatch] = useState<ProductBatch | null>(null);
  const [adjustType, setAdjustType] = useState<'loss' | 'adjustment' | 'expired_writeoff'>('expired_writeoff');
  const [adjustDirection, setAdjustDirection] = useState<'in' | 'out'>('out');
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustReason, setAdjustReason] = useState('');
  const [isAdjusting, setIsAdjusting] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [list, sum] = await Promise.all([
        api.fetchBatches({ status: statusFilter }),
        api.fetchBatchesSummary(),
      ]);
      setBatches(list);
      setSummary(sum);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao carregar lotes.');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!productId || !batchNumber.trim() || !expiryDate) {
      onNotify('error', 'Informe produto, número do lote e data de validade.');
      return;
    }
    const parsedQty = Math.round(Number(qty));
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      onNotify('error', 'Quantidade do lote deve ser maior que zero.');
      return;
    }

    const parsedCost = unitCostStr.trim()
      ? Math.round(Number(unitCostStr.replace(',', '.')) * 100)
      : null;

    setIsSubmitting(true);
    try {
      await api.createBatch({
        productId,
        batchNumber: batchNumber.trim(),
        qty: parsedQty,
        unitCostCents: parsedCost !== null && !Number.isNaN(parsedCost) && parsedCost >= 0 ? parsedCost : null,
        manufactureDate: manufactureDate || null,
        expiryDate,
        notes: notes.trim() || null,
      });
      setBatchNumber('');
      setUnitCostStr('');
      setNotes('');
      await loadData();
      onNotify('success', 'Lote cadastrado com sucesso.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao cadastrar lote.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (batch: ProductBatch) => {
    try {
      await api.updateBatch(batch.id, { active: !batch.active });
      await loadData();
      onNotify('info', `Lote ${batch.batchNumber} ${!batch.active ? 'reativado' : 'inativado'}.`);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao atualizar lote.');
    }
  };

  const openMovementsModal = async (batch: ProductBatch) => {
    setMovementsBatch(batch);
    setIsLoadingMovements(true);
    try {
      const list = await api.fetchBatchMovements(batch.id);
      setMovementsList(list);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao carregar movimentações do lote.');
    } finally {
      setIsLoadingMovements(false);
    }
  };

  const handleAdjustBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustBatch || isAdjusting) return;
    const parsedQty = Math.round(Number(adjustQty));
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      onNotify('error', 'Informe uma quantidade inteira positiva.');
      return;
    }
    if (adjustReason.trim().length < 3) {
      onNotify('error', 'Informe o motivo do ajuste.');
      return;
    }
    setIsAdjusting(true);
    try {
      await api.adjustBatchStock(adjustBatch.id, {
        movementType: adjustType,
        qty: parsedQty,
        direction: adjustType === 'adjustment' ? adjustDirection : 'out',
        reason: adjustReason.trim(),
      });
      setAdjustBatch(null);
      setAdjustReason('');
      await loadData();
      onNotify('success', 'Movimento do lote registrado.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao ajustar lote.');
    } finally {
      setIsAdjusting(false);
    }
  };

  return (
    <div className="p-5 space-y-6">
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-xs text-slate-500">Lotes Ativos</div>
            <div className="text-xl font-bold tabular-nums mt-1">{summary.activeBatches}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-xs text-slate-500">Unidades em Lotes</div>
            <div className="text-xl font-bold tabular-nums mt-1">{summary.totalUnitsInBatches}</div>
          </div>
          <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 p-3">
            <div className="text-xs text-amber-600 dark:text-amber-400">
              Vencendo ({summary.alertDays}d)
            </div>
            <div className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
              {summary.expiringSoonCount}
            </div>
          </div>
          <div className="rounded-lg border border-red-200 dark:border-red-900/60 p-3">
            <div className="text-xs text-[#EF4444]">Lotes Vencidos</div>
            <div className="text-xl font-bold tabular-nums text-[#EF4444] mt-1">
              {summary.expiredCount}
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
      >
        <div className="sm:col-span-4">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Produto
          </label>
          <select
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          >
            <option value="">Selecione um produto...</option>
            {products
              .filter((p) => !p.isKit && p.active !== false)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Nº do Lote
          </label>
          <input
            type="text"
            value={batchNumber}
            onChange={(e) => setBatchNumber(e.target.value)}
            placeholder="L2026-01"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Qtd
          </label>
          <input
            type="number"
            min="1"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Fabricação
          </label>
          <input
            type="date"
            value={manufactureDate}
            onChange={(e) => setManufactureDate(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Validade *
          </label>
          <input
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
          />
        </div>
        <div className="sm:col-span-3">
          <input
            type="number"
            step="0.01"
            min="0"
            value={unitCostStr}
            onChange={(e) => setUnitCostStr(e.target.value)}
            placeholder="Custo unitário R$ (opcional)"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums"
          />
        </div>
        <div className="sm:col-span-6">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observação do lote (opcional)"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-3 flex justify-end">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer"
          >
            {isSubmitting ? 'Registrando...' : 'Registrar Lote'}
          </button>
        </div>
      </form>

      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Controle de Lotes e Validade (baixa FIFO automática nas vendas)
        </h4>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="all">Todos os lotes</option>
          <option value="expired">Vencidos</option>
          <option value="expiring_soon">Vencendo em breve</option>
          <option value="valid">Válidos</option>
          <option value="empty">Zerados</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500">
              <th className="py-2.5 px-3.5">Produto</th>
              <th className="py-2.5 px-3.5">Lote</th>
              <th className="py-2.5 px-3.5 text-right">Saldo / Inicial</th>
              <th className="py-2.5 px-3.5 text-right">Custo Un.</th>
              <th className="py-2.5 px-3.5">Validade</th>
              <th className="py-2.5 px-3.5">Situação</th>
              <th className="py-2.5 px-3.5 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  Carregando lotes...
                </td>
              </tr>
            ) : batches.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  Nenhum lote encontrado para este filtro.
                </td>
              </tr>
            ) : (
              batches.map((b) => (
                <tr key={b.id} className={!b.active ? 'opacity-60' : ''}>
                  <td className="py-2.5 px-3.5 font-medium text-slate-900 dark:text-slate-100">
                    {b.productName}
                  </td>
                  <td className="py-2.5 px-3.5 font-mono text-xs">{b.batchNumber}</td>
                  <td className="py-2.5 px-3.5 text-right tabular-nums">
                    {b.qty} / {b.initialQty}
                  </td>
                  <td className="py-2.5 px-3.5 text-right tabular-nums text-xs text-slate-600 dark:text-slate-300">
                    {b.unitCost !== null && b.unitCost !== undefined ? formatBRL(b.unitCost) : '—'}
                  </td>
                  <td className="py-2.5 px-3.5 text-xs tabular-nums">
                    {b.expiryDate}{' '}
                    <span className="text-slate-400">
                      ({b.daysUntilExpiry < 0 ? `${Math.abs(b.daysUntilExpiry)}d atrás` : `em ${b.daysUntilExpiry}d`})
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-xs font-semibold">
                    <span
                      className={
                        b.expiryStatus === 'expired'
                          ? 'text-[#EF4444]'
                          : b.expiryStatus === 'expiring_soon'
                            ? 'text-amber-600 dark:text-amber-400'
                            : b.expiryStatus === 'valid'
                              ? 'text-[#10B981]'
                              : 'text-slate-400'
                      }
                    >
                      {EXPIRY_LABELS[b.expiryStatus] ?? b.expiryStatus}
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-right text-xs whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => void openMovementsModal(b)}
                      className="text-slate-600 dark:text-slate-300 hover:text-[#10B981] cursor-pointer"
                    >
                      Movimentos
                    </button>
                    {canAdjustStock && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustBatch(b);
                          setAdjustType(b.expiryStatus === 'expired' ? 'expired_writeoff' : 'loss');
                          setAdjustDirection('out');
                          setAdjustQty(String(Math.max(1, b.qty)));
                          setAdjustReason('');
                        }}
                        className="text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        Baixa / Ajuste
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleActive(b)}
                      className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                    >
                      {b.active ? 'Desativar' : 'Ativar'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Batch Movements Modal */}
      {movementsBatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setMovementsBatch(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Movimentações do Lote {movementsBatch.batchNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  {movementsBatch.productName} · Validade: {movementsBatch.expiryDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovementsBatch(null)}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {isLoadingMovements ? (
                <div className="py-10 text-center text-xs text-slate-500">Carregando...</div>
              ) : movementsList.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Nenhuma movimentação registrada neste lote.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 px-2">Data</th>
                      <th className="py-2 px-2">Tipo</th>
                      <th className="py-2 px-2 text-right">Qtd</th>
                      <th className="py-2 px-2 text-right">Saldo</th>
                      <th className="py-2 px-2">Motivo / Op.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {movementsList.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2 px-2 tabular-nums text-slate-500">
                          {formatDateTime(m.createdAt)}
                        </td>
                        <td className="py-2 px-2 font-medium">{m.movementType}</td>
                        <td
                          className={`py-2 px-2 text-right tabular-nums font-semibold ${
                            m.qtyDelta > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }`}
                        >
                          {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">
                          {m.previousQty} → {m.newQty}
                        </td>
                        <td className="py-2 px-2">
                          <div>{m.reason || '—'}</div>
                          {m.operatorName && (
                            <div className="text-[11px] text-slate-400">{m.operatorName}</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Batch Stock Adjustment / Write-off Modal */}
      {adjustBatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setAdjustBatch(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Baixa / Ajuste de Lote — {adjustBatch.batchNumber}
              </h3>
              <p className="text-xs text-slate-500">
                {adjustBatch.productName} · Saldo atual: {adjustBatch.qty}
              </p>
            </div>
            <form onSubmit={handleAdjustBatch} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Tipo de Movimento</label>
                <select
                  value={adjustType}
                  onChange={(e) =>
                    setAdjustType(e.target.value as 'loss' | 'adjustment' | 'expired_writeoff')
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="expired_writeoff">Baixa por Vencimento</option>
                  <option value="loss">Perda / Avaria</option>
                  <option value="adjustment">Ajuste de Inventário</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {adjustType === 'adjustment' && (
                  <div>
                    <label className="block text-slate-500 mb-1">Direção</label>
                    <select
                      value={adjustDirection}
                      onChange={(e) => setAdjustDirection(e.target.value as 'in' | 'out')}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      <option value="out">Saída (-)</option>
                      <option value="in">Entrada (+)</option>
                    </select>
                  </div>
                )}
                <div className={adjustType === 'adjustment' ? '' : 'col-span-2'}>
                  <label className="block text-slate-500 mb-1">Quantidade</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Motivo *</label>
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Ex: Produto vencido descartado"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustBatch(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isAdjusting}
                  className="px-4 py-2 rounded-lg bg-[#10B981] text-white font-semibold cursor-pointer"
                >
                  {isAdjusting ? 'Registrando...' : 'Confirmar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

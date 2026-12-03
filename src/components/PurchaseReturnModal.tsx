import React, { useEffect, useMemo, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import type { Purchase } from '../types';
import { formatBRL, generateId } from '../utils/formatters';

interface PurchaseReturnModalProps {
  isOpen: boolean;
  purchase: Purchase | null;
  receivedPurchases?: Purchase[];
  onClose: () => void;
  onSuccess: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function PurchaseReturnModal({
  isOpen,
  purchase,
  receivedPurchases = [],
  onClose,
  onSuccess,
  onNotify,
}: PurchaseReturnModalProps) {
  const [selectedPurchaseId, setSelectedPurchaseId] = useState('');
  const [qtyByItem, setQtyByItem] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [financialSettlement, setFinancialSettlement] = useState<
    'payable_deduction' | 'supplier_credit' | 'refund_received'
  >('payable_deduction');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activePurchase = useMemo(() => {
    if (purchase) return purchase;
    return receivedPurchases.find((p) => p.id === selectedPurchaseId) ?? null;
  }, [purchase, receivedPurchases, selectedPurchaseId]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setReason('');
    setFinancialSettlement('payable_deduction');
    setIdempotencyKey(generateId('ret_idem'));
    if (purchase) {
      setSelectedPurchaseId(purchase.id);
    } else {
      const firstReturnable =
        receivedPurchases.find((p) =>
          p.items.some((it) => it.availableToReturnQty > 0)
        ) ?? receivedPurchases[0];
      setSelectedPurchaseId(firstReturnable?.id ?? '');
    }
  }, [isOpen, purchase, receivedPurchases]);

  useEffect(() => {
    if (!activePurchase) {
      setQtyByItem({});
      return;
    }
    const init: Record<string, number> = {};
    for (const item of activePurchase.items) {
      init[item.id] = 0;
    }
    setQtyByItem(init);
  }, [activePurchase]);

  const totalReturnCents = useMemo(() => {
    if (!activePurchase) return 0;
    let sum = 0;
    for (const it of activePurchase.items) {
      const qty = qtyByItem[it.id] ?? 0;
      if (qty > 0) {
        const lineCents =
          qty === it.availableToReturnQty && it.returnedQty === 0
            ? it.lineTotalCents
            : Math.round((it.lineTotalCents * qty) / it.qty);
        sum += lineCents;
      }
    }
    return sum;
  }, [activePurchase, qtyByItem]);

  if (!isOpen) return null;

  const handleReturnAll = () => {
    if (!activePurchase) return;
    const next: Record<string, number> = {};
    for (const it of activePurchase.items) {
      next[it.id] = it.availableToReturnQty;
    }
    setQtyByItem(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePurchase) return;
    setError(null);

    const items = activePurchase.items
      .map((it) => ({
        purchaseItemId: it.id,
        qty: qtyByItem[it.id] ?? 0,
      }))
      .filter((it) => it.qty > 0);

    if (items.length === 0) {
      setError('Selecione ao menos um item e quantidade para devolução.');
      return;
    }

    if (reason.trim().length < 3) {
      setError('Informe o motivo da devolução (mínimo 3 caracteres).');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await api.createPurchaseReturn(activePurchase.id, {
        reason: reason.trim(),
        items,
        financialSettlement,
        idempotencyKey,
      });

      onNotify(
        'success',
        `Devolução ${res.purchaseReturn.returnType === 'total' ? 'total' : 'parcial'} registrada (${formatBRL(res.purchaseReturn.total)}). Estoque e financeiro atualizados.`
      );
      await onSuccess();
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao registrar devolução.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="return-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="return-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Devolução ao Fornecedor
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Baixa automática de estoque e ajuste proporcional nas contas a pagar
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de devolução"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-4 py-2.5 text-xs text-[#EF4444]">
              {error}
            </div>
          )}

          {!purchase && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Compra Recebida *
              </label>
              <select
                value={selectedPurchaseId}
                onChange={(e) => setSelectedPurchaseId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                <option value="">Selecione uma compra recebida...</option>
                {receivedPurchases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.supplierName} · {p.documentNumber || p.id} ({formatBRL(p.total)})
                  </option>
                ))}
              </select>
            </div>
          )}

          {activePurchase && (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {activePurchase.supplierName}
                  </span>
                  {' · '}
                  Doc: {activePurchase.documentNumber || activePurchase.id}
                </div>
                <button
                  type="button"
                  onClick={handleReturnAll}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#10B981] hover:text-[#10B981] cursor-pointer"
                >
                  Selecionar Saldo Total
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3.5">Produto</th>
                      <th className="py-2.5 px-3.5 text-right">Comprado</th>
                      <th className="py-2.5 px-3.5 text-right">Já Devolvido</th>
                      <th className="py-2.5 px-3.5 text-right">Disponível</th>
                      <th className="py-2.5 px-3.5 w-28 text-right">Devolver</th>
                      <th className="py-2.5 px-3.5 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
                    {activePurchase.items.map((it) => {
                      const q = qtyByItem[it.id] ?? 0;
                      const lineVal =
                        q <= 0
                          ? 0
                          : q === it.availableToReturnQty && it.returnedQty === 0
                            ? it.lineTotalCents
                            : Math.round((it.lineTotalCents * q) / it.qty);

                      return (
                        <tr key={it.id}>
                          <td className="py-2.5 px-3.5 font-medium text-slate-900 dark:text-slate-100">
                            {it.productName}
                          </td>
                          <td className="py-2.5 px-3.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                            {it.qty} {it.unit}
                          </td>
                          <td className="py-2.5 px-3.5 text-right tabular-nums text-slate-500 dark:text-slate-400">
                            {it.returnedQty}
                          </td>
                          <td className="py-2.5 px-3.5 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {it.availableToReturnQty}
                          </td>
                          <td className="py-2.5 px-3.5">
                            <input
                              type="number"
                              min="0"
                              max={it.availableToReturnQty}
                              step="1"
                              disabled={it.availableToReturnQty <= 0}
                              value={q}
                              onChange={(e) => {
                                const parsed = Math.max(
                                  0,
                                  Math.min(
                                    it.availableToReturnQty,
                                    parseInt(e.target.value, 10) || 0
                                  )
                                );
                                setQtyByItem((prev) => ({ ...prev, [it.id]: parsed }));
                              }}
                              className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 disabled:opacity-40 focus:border-[#10B981] focus:outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3.5 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {formatBRL(lineVal / 100)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Compensação Financeira
                  </label>
                  <select
                    value={financialSettlement}
                    onChange={(e) =>
                      setFinancialSettlement(
                        e.target.value as
                          | 'payable_deduction'
                          | 'supplier_credit'
                          | 'refund_received'
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  >
                    <option value="payable_deduction">
                      Abater das contas a pagar em aberto
                    </option>
                    <option value="supplier_credit">
                      Manter como crédito com fornecedor
                    </option>
                    <option value="refund_received">
                      Reembolso recebido do fornecedor
                    </option>
                  </select>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-4 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Total da Devolução
                  </span>
                  <span className="text-lg font-bold tabular-nums text-[#EF4444]">
                    {formatBRL(totalReturnCents / 100)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Motivo da Devolução *
                </label>
                <textarea
                  rows={2}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ex.: Mercadoria avariada no transporte, lote divergente ou produto vencido..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>
            </>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !activePurchase || totalReturnCents <= 0}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#EF4444] hover:bg-red-600 disabled:opacity-50 text-white cursor-pointer"
            >
              {isSubmitting ? 'Registrando...' : 'Confirmar Devolução'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

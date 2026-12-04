import React, { useEffect, useState } from 'react';
import { api, ApiClientError, ReceivePurchaseBatchInput } from '../services/api';
import type { PayablePaymentMethod, Product, Purchase } from '../types';
import { formatBRL, generateId, getLocalDateString } from '../utils/formatters';

interface ReceivePurchaseModalProps {
  isOpen: boolean;
  purchase: Purchase | null;
  products?: Product[];
  onClose: () => void;
  onReceived: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const CASH_METHODS: PayablePaymentMethod[] = [
  'Pix',
  'Dinheiro',
  'Transferência',
  'Boleto',
  'Cartão Débito',
  'Cartão Crédito',
];

function splitCents(totalCents: number, count: number): number[] {
  if (count <= 1) return [totalCents];
  const base = Math.floor(totalCents / count);
  const rem = totalCents - base * count;
  return Array.from({ length: count }, (_, idx) => (idx < rem ? base + 1 : base));
}

function addMonthsIso(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const totalM = m - 1 + months;
  const targetY = y + Math.floor(totalM / 12);
  const targetM = ((totalM % 12) + 12) % 12;
  const maxD = new Date(Date.UTC(targetY, targetM + 1, 0)).getUTCDate();
  return `${targetY}-${String(targetM + 1).padStart(2, '0')}-${String(Math.min(d, maxD)).padStart(2, '0')}`;
}

interface BatchDraftRow {
  productId: string;
  batchNumber: string;
  qty: string;
  manufactureDate: string;
  expiryDate: string;
}

export function ReceivePurchaseModal({
  isOpen,
  purchase,
  products = [],
  onClose,
  onReceived,
  onNotify,
}: ReceivePurchaseModalProps) {
  const [receivedDate, setReceivedDate] = useState(getLocalDateString());
  const [paymentMode, setPaymentMode] = useState<'cash' | 'installments'>('cash');
  const [installmentsCount, setInstallmentsCount] = useState(1);
  const [firstDueDate, setFirstDueDate] = useState(getLocalDateString());
  const [payCashNow, setPayCashNow] = useState(false);
  const [cashPaymentMethod, setCashPaymentMethod] = useState<PayablePaymentMethod>('Pix');
  const [batchDrafts, setBatchDrafts] = useState<BatchDraftRow[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !purchase) return;
    const today = getLocalDateString();
    setReceivedDate(today);
    setPaymentMode(purchase.paymentMode === 'installments' ? 'installments' : 'cash');
    setInstallmentsCount(Math.max(1, purchase.installmentsCount || 1));
    setFirstDueDate(purchase.firstDueDate || today);
    setPayCashNow(false);
    setCashPaymentMethod('Pix');
    const initialBatches: BatchDraftRow[] = [];
    for (const item of purchase.items) {
      const prod = products.find((p) => p.id === item.productId);
      if (prod?.trackBatches) {
        initialBatches.push({
          productId: item.productId,
          batchNumber: '',
          qty: String(item.qty),
          manufactureDate: '',
          expiryDate: '',
        });
      }
    }
    setBatchDrafts(initialBatches);
    setIdempotencyKey(generateId('rec_idem'));
    setError(null);
  }, [isOpen, purchase, products]);

  if (!isOpen || !purchase) return null;

  const previewCount = paymentMode === 'cash' ? 1 : Math.max(1, Math.min(60, installmentsCount));
  const previewAmounts = splitCents(purchase.totalCents, previewCount);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const batchesPayload: ReceivePurchaseBatchInput[] = [];
    for (const draft of batchDrafts) {
      if (!draft.batchNumber.trim() && !draft.expiryDate) continue;
      if (!draft.batchNumber.trim() || !draft.expiryDate) {
        setError('Preencha número do lote e data de validade para os lotes informados.');
        return;
      }
      const purchaseItem = purchase.items.find((it) => it.productId === draft.productId);
      const netUnitCents = purchaseItem ? Math.round(purchaseItem.lineTotalCents / purchaseItem.qty) : null;
      batchesPayload.push({
        productId: draft.productId,
        batchNumber: draft.batchNumber.trim(),
        qty: Math.max(1, Math.round(Number(draft.qty) || 1)),
        unitCostCents: netUnitCents,
        manufactureDate: draft.manufactureDate || null,
        expiryDate: draft.expiryDate,
      });
    }

    setIsSubmitting(true);

    try {
      const res = await api.receivePurchase(purchase.id, {
        receivedAt: new Date(`${receivedDate}T12:00:00`).toISOString(),
        paymentMode,
        installmentsCount: previewCount,
        firstDueDate,
        payCashNow: paymentMode === 'cash' ? payCashNow : false,
        cashPaymentMethod: paymentMode === 'cash' && payCashNow ? cashPaymentMethod : undefined,
        batches: batchesPayload.length > 0 ? batchesPayload : undefined,
        idempotencyKey,
      });

      onNotify(
        'success',
        res.deduplicated
          ? 'Recebimento já havia sido confirmado anteriormente.'
          : 'Recebimento confirmado! Estoque, custos e contas a pagar atualizados.'
      );
      await onReceived();
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao confirmar recebimento.';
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
      aria-labelledby="receive-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="receive-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Confirmar Recebimento de Compra
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {purchase.supplierName} · {purchase.documentNumber || purchase.id} ·{' '}
              <span className="font-semibold tabular-nums">{formatBRL(purchase.total)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de recebimento"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-4 py-2.5 text-xs text-[#EF4444]">
              {error}
            </div>
          )}

          {/* Stock Entry Summary */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Itens que entrarão no estoque ({purchase.items.length})
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
              {purchase.items.map((it) => {
                const netUnit = Math.round(it.lineTotalCents / it.qty) / 100;
                const itemBatches = batchDrafts
                  .map((b, idx) => ({ b, idx }))
                  .filter((x) => x.b.productId === it.productId);
                return (
                  <div key={it.id} className="px-4 py-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {it.productName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          Custo líquido de aquisição: {formatBRL(netUnit)}/{it.unit}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-semibold tabular-nums text-[#10B981] whitespace-nowrap">
                          +{it.qty} {it.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setBatchDrafts((prev) => [
                              ...prev,
                              {
                                productId: it.productId,
                                batchNumber: '',
                                qty: String(it.qty),
                                manufactureDate: '',
                                expiryDate: '',
                              },
                            ])
                          }
                          className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 hover:border-[#10B981] cursor-pointer"
                        >
                          + Lote
                        </button>
                      </div>
                    </div>
                    {itemBatches.map(({ b, idx }) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-center bg-slate-50 dark:bg-slate-950/50 rounded-lg p-2 text-xs"
                      >
                        <input
                          type="text"
                          value={b.batchNumber}
                          onChange={(e) =>
                            setBatchDrafts((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, batchNumber: e.target.value } : row
                              )
                            )
                          }
                          placeholder="Nº Lote *"
                          className="col-span-4 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono"
                        />
                        <input
                          type="number"
                          min="1"
                          value={b.qty}
                          onChange={(e) =>
                            setBatchDrafts((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, qty: e.target.value } : row
                              )
                            )
                          }
                          className="col-span-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right tabular-nums"
                          title="Quantidade do lote"
                        />
                        <input
                          type="date"
                          value={b.expiryDate}
                          onChange={(e) =>
                            setBatchDrafts((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, expiryDate: e.target.value } : row
                              )
                            )
                          }
                          className="col-span-5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                          title="Validade *"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setBatchDrafts((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="col-span-1 text-[#EF4444] text-center cursor-pointer"
                          title="Remover lote"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Data do Recebimento
              </label>
              <input
                type="date"
                required
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Condição Financeira
              </label>
              <select
                value={paymentMode}
                onChange={(e) =>
                  setPaymentMode(e.target.value as 'cash' | 'installments')
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                <option value="cash">À vista (1 título)</option>
                <option value="installments">A prazo (Parcelado)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Número de Parcelas
              </label>
              <input
                type="number"
                min="1"
                max="60"
                disabled={paymentMode === 'cash'}
                value={previewCount}
                onChange={(e) =>
                  setInstallmentsCount(Math.max(1, Math.min(60, parseInt(e.target.value, 10) || 1)))
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                1º Vencimento
              </label>
              <input
                type="date"
                required
                value={firstDueDate}
                onChange={(e) => setFirstDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>

          {paymentMode === 'cash' && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3.5 space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={payCashNow}
                  onChange={(e) => setPayCashNow(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#10B981] focus:ring-[#10B981]"
                />
                <span>Registrar pagamento integral à vista no ato do recebimento</span>
              </label>
              {payCashNow && (
                <select
                  value={cashPaymentMethod}
                  onChange={(e) =>
                    setCashPaymentMethod(e.target.value as PayablePaymentMethod)
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {CASH_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {purchase.totalCents > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Prévia de Títulos a Pagar ({previewCount})
              </p>
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {previewAmounts.map((cents, idx) => (
                  <div key={idx} className="py-1.5 flex items-center justify-between tabular-nums">
                    <span className="text-slate-600 dark:text-slate-400">
                      Parcela {idx + 1}/{previewCount} · Venc.{' '}
                      {addMonthsIso(firstDueDate, idx).split('-').reverse().join('/')}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatBRL(cents / 100)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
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
              disabled={isSubmitting}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white cursor-pointer inline-flex items-center gap-2"
            >
              <i className="fa-solid fa-check-double text-xs" aria-hidden="true" />
              <span>{isSubmitting ? 'Confirmando...' : 'Confirmar Recebimento'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

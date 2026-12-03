import React, { useEffect, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import type { AccountPayable, PayablePaymentMethod, Supplier } from '../types';
import { formatBRL, formatDateTime, generateId, getLocalDateString } from '../utils/formatters';

interface PayableSettlementModalProps {
  isOpen: boolean;
  payable: AccountPayable | null;
  onClose: () => void;
  onSuccess: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const PAYMENT_METHODS: PayablePaymentMethod[] = [
  'Pix',
  'Dinheiro',
  'Transferência',
  'Boleto',
  'Cartão Débito',
  'Cartão Crédito',
];

export function PayableSettlementModal({
  isOpen,
  payable,
  onClose,
  onSuccess,
  onNotify,
}: PayableSettlementModalProps) {
  const [amountReais, setAmountReais] = useState('');
  const [method, setMethod] = useState<PayablePaymentMethod>('Pix');
  const [paymentDate, setPaymentDate] = useState(getLocalDateString());
  const [note, setNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !payable) return;
    setAmountReais((payable.remainingAmountCents / 100).toFixed(2));
    setMethod('Pix');
    setPaymentDate(getLocalDateString());
    setNote('');
    setIdempotencyKey(generateId('pay_idem'));
    setError(null);
  }, [isOpen, payable]);

  if (!isOpen || !payable) return null;

  const canPay =
    payable.remainingAmountCents > 0 &&
    payable.effectiveStatus !== 'paid' &&
    payable.effectiveStatus !== 'cancelled';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPay) return;
    setError(null);

    const parsed = Number(amountReais.replace(',', '.'));
    if (Number.isNaN(parsed) || parsed <= 0) {
      setError('Informe um valor de pagamento maior que zero.');
      return;
    }

    const amountCents = Math.round(parsed * 100);
    if (amountCents > payable.remainingAmountCents) {
      setError(
        `O valor informado excede o saldo em aberto (${formatBRL(payable.remainingAmount)}).`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await api.payPayable(payable.id, {
        amountCents,
        method,
        paymentDate: new Date(`${paymentDate}T12:00:00`).toISOString(),
        note: note.trim() || null,
        idempotencyKey,
      });
      onNotify(
        'success',
        amountCents === payable.remainingAmountCents
          ? 'Título quitado integralmente.'
          : `Pagamento parcial de ${formatBRL(amountCents / 100)} registrado.`
      );
      await onSuccess();
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao registrar pagamento.';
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
      aria-labelledby="payable-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2
              id="payable-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {canPay ? 'Registrar Pagamento de Conta' : 'Detalhes e Histórico do Título'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {payable.supplierName} · {payable.description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de pagamento"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Balances Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-slate-500 dark:text-slate-400">Valor Original</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatBRL(payable.originalAmount)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-slate-500 dark:text-slate-400">Já Pago</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-[#10B981]">
                {formatBRL(payable.paidAmount)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-slate-500 dark:text-slate-400">Abatimentos</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-slate-700 dark:text-slate-300">
                {formatBRL(payable.creditedAmount)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-slate-500 dark:text-slate-400">Saldo em Aberto</p>
              <p
                className={`mt-1 text-sm font-bold tabular-nums ${
                  payable.isOverdue
                    ? 'text-[#EF4444]'
                    : payable.remainingAmountCents > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-[#10B981]'
                }`}
              >
                {formatBRL(payable.remainingAmount)}
              </p>
            </div>
          </div>

          {canPay && (
            <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              {error && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-3.5 py-2 text-xs text-[#EF4444]">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Valor a Pagar (R$)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setAmountReais((payable.remainingAmountCents / 100).toFixed(2))
                      }
                      className="text-[11px] font-semibold text-[#10B981] hover:underline cursor-pointer"
                    >
                      Quitar saldo
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    max={(payable.remainingAmountCents / 100).toFixed(2)}
                    required
                    value={amountReais}
                    onChange={(e) => setAmountReais(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-right text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Forma de Pagamento
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as PayablePaymentMethod)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Data do Pagamento
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Observação / Comprovante
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ex.: Comprovante Pix banco X..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white cursor-pointer"
                >
                  {isSubmitting ? 'Registrando...' : 'Confirmar Pagamento'}
                </button>
              </div>
            </form>
          )}

          {/* Payment History */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Histórico de Baixas e Abatimentos ({payable.payments.length})
            </h3>
            {payable.payments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                Nenhum pagamento ou abatimento registrado até o momento.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-3">Data</th>
                      <th className="py-2 px-3">Tipo / Meio</th>
                      <th className="py-2 px-3">Observação</th>
                      <th className="py-2 px-3 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {payable.payments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="py-2 px-3 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">
                          {formatDateTime(pay.paymentDate)}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">
                          {pay.entryType === 'return_credit'
                            ? 'Abatimento por Devolução'
                            : pay.method}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                          {pay.note || '—'}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#10B981]">
                          {formatBRL(pay.amount)}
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
    </div>
  );
}

interface CreatePayableModalProps {
  isOpen: boolean;
  suppliers: Supplier[];
  onClose: () => void;
  onCreated: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function CreatePayableModal({
  isOpen,
  suppliers,
  onClose,
  onCreated,
  onNotify,
}: CreatePayableModalProps) {
  const [supplierId, setSupplierId] = useState('');
  const [description, setDescription] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [dueDate, setDueDate] = useState(getLocalDateString());
  const [amountReais, setAmountReais] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSupplierId(suppliers.find((s) => s.active)?.id ?? suppliers[0]?.id ?? '');
    setDescription('');
    setDocumentNumber('');
    setDueDate(getLocalDateString());
    setAmountReais('');
    setNotes('');
    setError(null);
  }, [isOpen, suppliers]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!supplierId) {
      setError('Selecione um fornecedor.');
      return;
    }
    if (!description.trim()) {
      setError('Informe a descrição da conta.');
      return;
    }
    const val = Number(amountReais.replace(',', '.'));
    if (Number.isNaN(val) || val <= 0) {
      setError('Informe um valor maior que zero.');
      return;
    }

    setIsSaving(true);
    try {
      await api.createPayable({
        supplierId,
        description: description.trim(),
        documentNumber: documentNumber.trim() || null,
        dueDate,
        originalAmountCents: Math.round(val * 100),
        notes: notes.trim() || null,
      });
      onNotify('success', 'Conta a pagar cadastrada.');
      await onCreated();
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao criar conta a pagar.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-payable-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="create-payable-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Nova Conta a Pagar Avulsa
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-3.5 py-2 text-xs text-[#EF4444]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Fornecedor *
            </label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            >
              <option value="">Selecione...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Descrição *
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Frete transportadora ou boleto avulso"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Documento
              </label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="Boleto 123"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Vencimento *
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Valor (R$) *
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={amountReais}
                onChange={(e) => setAmountReais(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Observações
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white cursor-pointer"
            >
              {isSaving ? 'Salvando...' : 'Salvar Título'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

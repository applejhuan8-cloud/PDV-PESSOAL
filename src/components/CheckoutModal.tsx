import React, { useEffect, useRef, useState } from 'react';
import { CartItem, PaymentMethod } from '../types';
import { formatBRL } from '../utils/formatters';

interface CheckoutModalProps {
  isOpen: boolean;
  items: CartItem[];
  subtotal: number;
  discountPercent: number;
  total: number;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirmSale: (
    paymentMethod: PaymentMethod,
    amountReceived?: number,
    change?: number
  ) => Promise<void> | void;
}

const PAYMENT_OPTIONS: { method: PaymentMethod; icon: string }[] = [
  { method: 'Dinheiro', icon: 'fa-money-bill-wave' },
  { method: 'Pix', icon: 'fa-qrcode' },
  { method: 'Cartão Débito', icon: 'fa-credit-card' },
  { method: 'Cartão Crédito', icon: 'fa-credit-card' },
];

export function CheckoutModal({
  isOpen,
  items,
  subtotal,
  discountPercent,
  total,
  isSubmitting = false,
  onClose,
  onConfirmSale,
}: CheckoutModalProps) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Dinheiro');
  const [amountReceivedStr, setAmountReceivedStr] = useState('');
  const cashInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setPaymentMethod('Dinheiro');
      setAmountReceivedStr(total > 0 ? total.toFixed(2) : '');
      setTimeout(() => {
        cashInputRef.current?.select();
      }, 50);
    }
  }, [isOpen, total]);

  if (!isOpen) return null;

  const totalItems = items.reduce((sum, item) => sum + item.qty, 0);
  const parsedReceived = Number(amountReceivedStr.replace(',', '.'));
  const isValidCashNumber = amountReceivedStr.trim() !== '' && !Number.isNaN(parsedReceived);
  const change = paymentMethod === 'Dinheiro' && isValidCashNumber ? parsedReceived - total : 0;
  const isCashInsufficient =
    paymentMethod === 'Dinheiro' && (!isValidCashNumber || parsedReceived < total - 0.001);

  const quickCashValues = Array.from(
    new Set([
      Math.ceil(total),
      Math.ceil(total / 10) * 10,
      Math.ceil(total / 20) * 20,
      50,
      100,
    ])
  )
    .filter((val) => val >= total)
    .sort((a, b) => a - b)
    .slice(0, 4);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCashInsufficient || isSubmitting) return;

    if (paymentMethod === 'Dinheiro') {
      const safeReceived = Math.round(parsedReceived * 100) / 100;
      const safeChange = Math.max(0, Math.round((safeReceived - total) * 100) / 100);
      await onConfirmSale(paymentMethod, safeReceived, safeChange);
    } else {
      await onConfirmSale(paymentMethod);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[#10B981]">
              <i className="fa-solid fa-cash-register text-base" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="checkout-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Finalizar Venda
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {totalItems} {totalItems === 1 ? 'item' : 'itens'} no carrinho
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar finalização de venda"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Totals Breakdown */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 space-y-2">
            <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
              <span>Subtotal</span>
              <span className="tabular-nums font-medium text-slate-900 dark:text-slate-200">
                {formatBRL(subtotal)}
              </span>
            </div>
            {discountPercent > 0 && (
              <div className="flex items-center justify-between text-sm text-emerald-700 dark:text-emerald-400">
                <span>Desconto ({discountPercent}%)</span>
                <span className="tabular-nums font-medium">
                  -{formatBRL(subtotal - total)}
                </span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Total a Pagar
              </span>
              <span className="text-2xl font-bold tabular-nums text-[#10B981]">
                {formatBRL(total)}
              </span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Forma de Pagamento
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {PAYMENT_OPTIONS.map(({ method, icon }) => {
                const active = paymentMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(method);
                      if (method === 'Dinheiro') {
                        setTimeout(() => cashInputRef.current?.focus(), 30);
                      }
                    }}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-[#10B981] bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <i
                      className={`fa-solid ${icon} text-sm ${
                        active ? 'text-[#10B981]' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{method}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cash Input & Change Display */}
          {paymentMethod === 'Dinheiro' && (
            <div className="space-y-3 pt-1">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="amount-received"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Valor Recebido (R$)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {quickCashValues.map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAmountReceivedStr(val.toFixed(2))}
                        className="px-2 py-0.5 text-xs font-medium tabular-nums rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-[#10B981] hover:text-[#10B981] transition-colors cursor-pointer"
                      >
                        {formatBRL(val)}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  ref={cashInputRef}
                  id="amount-received"
                  type="number"
                  step="0.01"
                  min="0"
                  value={amountReceivedStr}
                  onChange={(e) => setAmountReceivedStr(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                />
              </div>

              <div
                className={`rounded-lg border px-4 py-3 flex items-center justify-between ${
                  isCashInsufficient
                    ? 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30'
                    : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30'
                }`}
              >
                <span
                  className={`text-sm font-medium ${
                    isCashInsufficient
                      ? 'text-[#EF4444]'
                      : 'text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  {isCashInsufficient ? 'Valor recebido insuficiente' : 'Troco'}
                </span>
                <span
                  className={`text-xl font-bold tabular-nums ${
                    isCashInsufficient
                      ? 'text-[#EF4444]'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {isCashInsufficient
                    ? `Falta ${formatBRL(Math.max(0, total - (isValidCashNumber ? parsedReceived : 0)))}`
                    : formatBRL(Math.max(0, change))}
                </span>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isCashInsufficient || isSubmitting}
              className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              <i className="fa-solid fa-check text-xs" aria-hidden="true" />
              <span>{isSubmitting ? 'Confirmando...' : 'Confirmar Venda'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

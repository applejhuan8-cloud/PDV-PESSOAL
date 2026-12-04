import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiClientError, SalePaymentSplitInput } from '../services/api';
import {
  CartItem,
  CartPromotionsEvaluation,
  Customer,
  Operator,
  PaymentMethod,
} from '../types';
import { formatBRL, getLocalDateString } from '../utils/formatters';

interface SplitRowState {
  id: string;
  method: 'Dinheiro' | 'Pix' | 'Cartão Débito' | 'Cartão Crédito' | 'Crédito Cliente';
  amountStr: string;
  amountReceivedStr: string;
}

interface CustomInstallmentRow {
  dueDate: string;
  amountStr: string;
}

export interface CheckoutConfirmExtra {
  customerId?: string | null;
  payments?: SalePaymentSplitInput[];
  creditInstallmentsCount?: number;
  creditFirstDueDate?: string | null;
  creditIntervalDays?: number;
  downPaymentCents?: number;
  downPaymentMethod?:
    | 'Dinheiro'
    | 'Pix'
    | 'Cartão Débito'
    | 'Cartão Crédito'
    | 'Crédito Cliente'
    | null;
  creditInstallments?: { dueDate: string; amountCents: number }[];
  allowCreditLimitOverride?: boolean;
  creditOverrideReason?: string | null;
  allowExpiredBatchOverride?: boolean;
  expiredBatchReason?: string | null;
}

interface CheckoutModalProps {
  isOpen: boolean;
  items: CartItem[];
  subtotal: number;
  discountPercent: number;
  total: number;
  isSubmitting?: boolean;
  customers?: Customer[];
  selectedCustomerId?: string | null;
  onSelectCustomerId?: (customerId: string | null) => void;
  onCustomerCreated?: (customer: Customer) => void;
  promotionEvaluation?: CartPromotionsEvaluation | null;
  activeOperator?: Operator | null;
  expiredBatchError?: string | null;
  onClearExpiredBatchError?: () => void;
  onClose: () => void;
  onConfirmSale: (
    paymentMethod: PaymentMethod,
    amountReceived?: number,
    change?: number,
    extra?: CheckoutConfirmExtra
  ) => Promise<void> | void;
}

const PAYMENT_OPTIONS: { method: PaymentMethod; icon: string }[] = [
  { method: 'Dinheiro', icon: 'fa-money-bill-wave' },
  { method: 'Pix', icon: 'fa-qrcode' },
  { method: 'Cartão Débito', icon: 'fa-credit-card' },
  { method: 'Cartão Crédito', icon: 'fa-credit-card' },
  { method: 'Crediário', icon: 'fa-file-invoice-dollar' },
  { method: 'Crédito Cliente', icon: 'fa-wallet' },
];

const NON_CREDIARIO_METHODS: SplitRowState['method'][] = [
  'Dinheiro',
  'Pix',
  'Cartão Débito',
  'Cartão Crédito',
  'Crédito Cliente',
];

function defaultFirstDueDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return getLocalDateString(d);
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function parseCents(val: string): number {
  const n = Number(val.replace(',', '.').trim());
  if (Number.isNaN(n) || n < 0) return 0;
  return Math.round(n * 100);
}

export function CheckoutModal({
  isOpen,
  items,
  subtotal,
  discountPercent,
  total,
  isSubmitting = false,
  customers = [],
  selectedCustomerId = null,
  onSelectCustomerId,
  onCustomerCreated,
  promotionEvaluation = null,
  activeOperator = null,
  expiredBatchError = null,
  onClearExpiredBatchError,
  onClose,
  onConfirmSale,
}: CheckoutModalProps) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Dinheiro');
  const [amountReceivedStr, setAmountReceivedStr] = useState('');

  // Split / Mixed payments state
  const [isSplitMode, setIsSplitMode] = useState(false);
  const [splitRows, setSplitRows] = useState<SplitRowState[]>([]);

  // Crediário advanced state
  const [creditInstallmentsCount, setCreditInstallmentsCount] = useState(1);
  const [creditFirstDueDate, setCreditFirstDueDate] = useState(defaultFirstDueDate);
  const [creditIntervalDays, setCreditIntervalDays] = useState(30);
  const [downPaymentStr, setDownPaymentStr] = useState('0.00');
  const [downPaymentMethod, setDownPaymentMethod] =
    useState<SplitRowState['method']>('Dinheiro');
  const [useCustomInstallments, setUseCustomInstallments] = useState(false);
  const [customInstallments, setCustomInstallments] = useState<CustomInstallmentRow[]>([]);
  const [allowCreditOverride, setAllowCreditOverride] = useState(false);
  const [creditOverrideReason, setCreditOverrideReason] = useState('');

  // Expired batch override
  const [allowExpiredOverride, setAllowExpiredOverride] = useState(false);
  const [expiredBatchReason, setExpiredBatchReason] = useState('');

  // Quick inline customer creation
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [qcPersonType, setQcPersonType] = useState<'pf' | 'pj'>('pf');
  const [qcName, setQcName] = useState('');
  const [qcDocument, setQcDocument] = useState('');
  const [qcPhone, setQcPhone] = useState('');
  const [qcLimitStr, setQcLimitStr] = useState('500.00');
  const [qcError, setQcError] = useState<string | null>(null);
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);

  const cashInputRef = useRef<HTMLInputElement>(null);

  const totalCents = Math.round(total * 100);

  useEffect(() => {
    if (isOpen) {
      setPaymentMethod('Dinheiro');
      setAmountReceivedStr(total > 0 ? total.toFixed(2) : '');
      setIsSplitMode(false);
      const halfCents = Math.floor(Math.round(total * 100) / 2);
      const restCents = Math.round(total * 100) - halfCents;
      setSplitRows([
        {
          id: 'sp_1',
          method: 'Pix',
          amountStr: (halfCents / 100).toFixed(2),
          amountReceivedStr: '',
        },
        {
          id: 'sp_2',
          method: 'Dinheiro',
          amountStr: (restCents / 100).toFixed(2),
          amountReceivedStr: (restCents / 100).toFixed(2),
        },
      ]);
      setCreditInstallmentsCount(1);
      setCreditFirstDueDate(defaultFirstDueDate());
      setCreditIntervalDays(30);
      setDownPaymentStr('0.00');
      setDownPaymentMethod('Dinheiro');
      setUseCustomInstallments(false);
      setCustomInstallments([]);
      setAllowCreditOverride(false);
      setCreditOverrideReason('');
      setAllowExpiredOverride(false);
      setExpiredBatchReason('');
      setShowQuickCustomer(false);
      setQcError(null);
      setTimeout(() => {
        cashInputRef.current?.select();
      }, 50);
    }
  }, [isOpen, total]);

  const downPaymentCents =
    paymentMethod === 'Crediário' && !isSplitMode
      ? Math.min(totalCents, parseCents(downPaymentStr))
      : 0;
  const financedCents = Math.max(0, totalCents - downPaymentCents);

  // Sync custom installments whenever count/firstDueDate/interval/financedCents changes and custom mode toggled
  useEffect(() => {
    if (!useCustomInstallments || paymentMethod !== 'Crediário') return;
    const count = Math.max(1, Math.min(24, creditInstallmentsCount));
    const base = Math.floor(financedCents / count);
    const rem = financedCents - base * count;
    const interval = Math.max(1, creditIntervalDays || 30);
    setCustomInstallments(
      Array.from({ length: count }, (_, idx) => {
        const cents = idx === 0 ? base + rem : base;
        return {
          dueDate: addDaysIso(creditFirstDueDate || defaultFirstDueDate(), idx * interval),
          amountStr: (cents / 100).toFixed(2),
        };
      })
    );
  }, [
    useCustomInstallments,
    creditInstallmentsCount,
    creditFirstDueDate,
    creditIntervalDays,
    financedCents,
    paymentMethod,
  ]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  );

  if (!isOpen) return null;

  const totalItems = items.reduce((sum, item) => sum + item.qty, 0);
  const promoDiscount = promotionEvaluation
    ? promotionEvaluation.promotionDiscountCents / 100
    : 0;
  const manualDiscount = promotionEvaluation
    ? promotionEvaluation.manualDiscountCents / 100
    : Math.max(0, subtotal - promoDiscount - total);

  const parsedReceived = Number(amountReceivedStr.replace(',', '.'));
  const isValidCashNumber = amountReceivedStr.trim() !== '' && !Number.isNaN(parsedReceived);
  const change =
    !isSplitMode && paymentMethod === 'Dinheiro' && isValidCashNumber
      ? parsedReceived - total
      : 0;
  const isCashInsufficient =
    !isSplitMode &&
    paymentMethod === 'Dinheiro' &&
    (!isValidCashNumber || parsedReceived < total - 0.001);

  const splitSumCents = splitRows.reduce((s, r) => s + parseCents(r.amountStr), 0);
  const splitRemainingCents = totalCents - splitSumCents;
  const splitUsesStoreCredit =
    isSplitMode && splitRows.some((r) => r.method === 'Crédito Cliente' && parseCents(r.amountStr) > 0);
  const splitStoreCreditCents = isSplitMode
    ? splitRows
        .filter((r) => r.method === 'Crédito Cliente')
        .reduce((s, r) => s + parseCents(r.amountStr), 0)
    : 0;
  const splitCashInsufficient =
    isSplitMode &&
    splitRows.some((r) => {
      if (r.method !== 'Dinheiro') return false;
      const amtCents = parseCents(r.amountStr);
      if (amtCents <= 0) return false;
      const recStr = r.amountReceivedStr.trim();
      if (!recStr) return false;
      return parseCents(recStr) < amtCents;
    });

  const requiresCustomer =
    (!isSplitMode &&
      (paymentMethod === 'Crediário' || paymentMethod === 'Crédito Cliente')) ||
    splitUsesStoreCredit;
  const missingCustomer = requiresCustomer && !selectedCustomer;

  const availableCreditLimitCents = selectedCustomer
    ? Math.max(
        0,
        Math.round((selectedCustomer.creditLimit - selectedCustomer.openReceivables) * 100)
      )
    : 0;
  const exceedsCreditLimit =
    !isSplitMode &&
    paymentMethod === 'Crediário' &&
    Boolean(selectedCustomer) &&
    financedCents > availableCreditLimitCents;

  const canAuthorizeCredit = activeOperator ? activeOperator.canAuthorizeCredit : true;
  const creditOverrideInvalid =
    exceedsCreditLimit &&
    (!canAuthorizeCredit || !allowCreditOverride || creditOverrideReason.trim().length < 3);

  const storeCreditRequiredCents = isSplitMode
    ? splitStoreCreditCents
    : paymentMethod === 'Crédito Cliente'
      ? totalCents
      : 0;
  const insufficientStoreCredit =
    storeCreditRequiredCents > 0 &&
    Boolean(selectedCustomer) &&
    storeCreditRequiredCents > Math.round(selectedCustomer!.storeCredit * 100);

  const customInstallmentsSumCents = customInstallments.reduce(
    (s, r) => s + parseCents(r.amountStr),
    0
  );
  const customInstallmentsInvalid =
    !isSplitMode &&
    paymentMethod === 'Crediário' &&
    useCustomInstallments &&
    financedCents > 0 &&
    (customInstallments.some((c) => !c.dueDate || parseCents(c.amountStr) <= 0) ||
      customInstallmentsSumCents !== financedCents);

  const splitInvalid =
    isSplitMode &&
    (splitRows.length < 2 ||
      splitRows.some((r) => parseCents(r.amountStr) <= 0) ||
      splitRemainingCents !== 0 ||
      splitCashInsufficient);

  const canSellExpiredBatch = activeOperator ? activeOperator.canSellExpiredBatch : true;
  const expiredOverrideInvalid =
    Boolean(expiredBatchError) &&
    (!canSellExpiredBatch || !allowExpiredOverride || expiredBatchReason.trim().length < 3);

  const isSubmitDisabled =
    isCashInsufficient ||
    missingCustomer ||
    creditOverrideInvalid ||
    insufficientStoreCredit ||
    customInstallmentsInvalid ||
    splitInvalid ||
    expiredOverrideInvalid ||
    isSubmitting;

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

  const handleQuickCreateCustomer = async () => {
    if (qcName.trim().length < 2) {
      setQcError('Informe o nome do cliente.');
      return;
    }
    setQcError(null);
    setIsCreatingCustomer(true);
    try {
      const limitCents = parseCents(qcLimitStr);
      const created = await api.createCustomer({
        personType: qcPersonType,
        name: qcName.trim(),
        document: qcDocument.trim() || null,
        phone: qcPhone.trim() || null,
        creditLimitCents: limitCents,
        active: true,
      });
      onCustomerCreated?.(created);
      onSelectCustomerId?.(created.id);
      setQcName('');
      setQcDocument('');
      setQcPhone('');
      setShowQuickCustomer(false);
    } catch (err) {
      setQcError(
        err instanceof ApiClientError ? err.message : 'Não foi possível cadastrar o cliente.'
      );
    } finally {
      setIsCreatingCustomer(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitDisabled) return;

    const expiredExtra =
      expiredBatchError && allowExpiredOverride
        ? {
            allowExpiredBatchOverride: true,
            expiredBatchReason: expiredBatchReason.trim(),
          }
        : {};

    if (isSplitMode) {
      const paymentsPayload: SalePaymentSplitInput[] = splitRows.map((r) => {
        const amtCents = parseCents(r.amountStr);
        const recCents =
          r.method === 'Dinheiro' && r.amountReceivedStr.trim()
            ? parseCents(r.amountReceivedStr)
            : undefined;
        return {
          method: r.method,
          amountCents: amtCents,
          amountReceivedCents: recCents,
        };
      });
      await onConfirmSale(splitRows[0].method, undefined, undefined, {
        customerId: selectedCustomerId ?? null,
        payments: paymentsPayload,
        ...expiredExtra,
      });
      return;
    }

    const extra: CheckoutConfirmExtra = {
      customerId: selectedCustomerId ?? null,
      ...(paymentMethod === 'Crediário'
        ? {
            creditInstallmentsCount: useCustomInstallments
              ? customInstallments.length
              : creditInstallmentsCount,
            creditFirstDueDate,
            creditIntervalDays,
            downPaymentCents: downPaymentCents > 0 ? downPaymentCents : undefined,
            downPaymentMethod: downPaymentCents > 0 ? downPaymentMethod : undefined,
            creditInstallments:
              useCustomInstallments && financedCents > 0
                ? customInstallments.map((c) => ({
                    dueDate: c.dueDate,
                    amountCents: parseCents(c.amountStr),
                  }))
                : undefined,
            allowCreditLimitOverride: exceedsCreditLimit ? allowCreditOverride : undefined,
            creditOverrideReason: exceedsCreditLimit ? creditOverrideReason.trim() : undefined,
          }
        : {}),
      ...expiredExtra,
    };

    if (paymentMethod === 'Dinheiro') {
      const safeReceived = Math.round(parsedReceived * 100) / 100;
      const safeChange = Math.max(0, Math.round((safeReceived - total) * 100) / 100);
      await onConfirmSale(paymentMethod, safeReceived, safeChange, extra);
    } else {
      await onConfirmSale(paymentMethod, undefined, undefined, extra);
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
        className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Totals Breakdown */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 space-y-2">
            <div className="flex items-center justify-between text-sm text-slate-600 dark:text-slate-400">
              <span>Subtotal</span>
              <span className="tabular-nums font-medium text-slate-900 dark:text-slate-200">
                {formatBRL(subtotal)}
              </span>
            </div>
            {promoDiscount > 0 && (
              <div className="flex items-center justify-between text-sm text-emerald-700 dark:text-emerald-400">
                <span>Promoções Automáticas</span>
                <span className="tabular-nums font-medium">-{formatBRL(promoDiscount)}</span>
              </div>
            )}
            {discountPercent > 0 && manualDiscount > 0 && (
              <div className="flex items-center justify-between text-sm text-emerald-700 dark:text-emerald-400">
                <span>Desconto Manual ({discountPercent}%)</span>
                <span className="tabular-nums font-medium">-{formatBRL(manualDiscount)}</span>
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

          {/* Expired Batch Override Banner */}
          {expiredBatchError && (
            <div className="rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/40 p-4 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-[#EF4444]">
                  <i className="fa-solid fa-triangle-exclamation mr-1.5" aria-hidden="true" />
                  {expiredBatchError}
                </div>
                {onClearExpiredBatchError && (
                  <button
                    type="button"
                    onClick={onClearExpiredBatchError}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Fechar
                  </button>
                )}
              </div>
              {canSellExpiredBatch ? (
                <div className="space-y-2 pt-1">
                  <label className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowExpiredOverride}
                      onChange={(e) => setAllowExpiredOverride(e.target.checked)}
                      className="accent-[#EF4444]"
                    />
                    <span>Autorizar venda de lote vencido excepcionalmente</span>
                  </label>
                  {allowExpiredOverride && (
                    <input
                      type="text"
                      value={expiredBatchReason}
                      onChange={(e) => setExpiredBatchReason(e.target.value)}
                      placeholder="Justificativa obrigatória (mín. 3 caracteres)..."
                      className="w-full rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                  )}
                </div>
              ) : (
                <p className="text-[#EF4444]">
                  Seu perfil não possui permissão para liberar venda de lotes vencidos.
                </p>
              )}
            </div>
          )}

          {/* Customer Picker + Quick Inline Create */}
          {onSelectCustomerId && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="checkout-customer"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Cliente {requiresCustomer ? '(obrigatório para esta modalidade)' : '(opcional)'}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickCustomer((p) => !p);
                    setQcError(null);
                  }}
                  className="text-xs font-semibold text-[#10B981] hover:underline cursor-pointer"
                >
                  {showQuickCustomer ? 'Cancelar novo cliente' : '+ Novo Cliente Rápido'}
                </button>
              </div>
              <select
                id="checkout-customer"
                value={selectedCustomerId ?? ''}
                onChange={(e) => onSelectCustomerId(e.target.value || null)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                <option value="">Consumidor não identificado</option>
                {customers
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.document ? ` (${c.document})` : ''}
                      {c.storeCredit > 0 ? ` · Crédito: ${formatBRL(c.storeCredit)}` : ''}
                    </option>
                  ))}
              </select>

              {showQuickCustomer && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <span>Cadastro Rápido de Cliente</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setQcPersonType('pf')}
                        className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                          qcPersonType === 'pf'
                            ? 'border-[#10B981] bg-[#10B981] text-white'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        PF
                      </button>
                      <button
                        type="button"
                        onClick={() => setQcPersonType('pj')}
                        className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                          qcPersonType === 'pj'
                            ? 'border-[#10B981] bg-[#10B981] text-white'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        PJ
                      </button>
                    </div>
                  </div>
                  {qcError && <p className="text-xs text-[#EF4444]">{qcError}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={qcName}
                      onChange={(e) => setQcName(e.target.value)}
                      placeholder={qcPersonType === 'pj' ? 'Razão Social *' : 'Nome completo *'}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={qcDocument}
                      onChange={(e) => setQcDocument(e.target.value)}
                      placeholder={qcPersonType === 'pj' ? 'CNPJ (opcional)' : 'CPF (opcional)'}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={qcPhone}
                      onChange={(e) => setQcPhone(e.target.value)}
                      placeholder="Telefone / WhatsApp"
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={qcLimitStr}
                        onChange={(e) => setQcLimitStr(e.target.value)}
                        placeholder="Limite R$"
                        className="w-28 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={isCreatingCustomer}
                        onClick={() => void handleQuickCreateCustomer()}
                        className="flex-1 rounded bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-semibold px-3 py-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isCreatingCustomer ? 'Salvando...' : 'Salvar e Selecionar'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Payment Method Header + Split Mode Toggle */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Forma de Pagamento
              </label>
              <button
                type="button"
                onClick={() => setIsSplitMode((prev) => !prev)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                  isSplitMode
                    ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/40 text-[#10B981]'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#10B981]'
                }`}
              >
                <i className="fa-solid fa-layer-group mr-1.5" aria-hidden="true" />
                {isSplitMode ? 'Pagamento Único' : 'Pagamento Misto / Dividido'}
              </button>
            </div>

            {!isSplitMode ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-[#10B981] bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <i
                        className={`fa-solid ${icon} text-xs sm:text-sm ${
                          active ? 'text-[#10B981]' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{method}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              /* Split Payment Rows */
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Dividir pagamento ({splitRows.length} formas)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSplitRows((prev) => [
                        ...prev,
                        {
                          id: `sp_${Date.now()}_${prev.length}`,
                          method: 'Pix',
                          amountStr: Math.max(0, splitRemainingCents / 100).toFixed(2),
                          amountReceivedStr: '',
                        },
                      ])
                    }
                    className="text-xs font-semibold text-[#10B981] hover:underline cursor-pointer"
                  >
                    + Adicionar Forma
                  </button>
                </div>

                <div className="space-y-2">
                  {splitRows.map((row, idx) => (
                    <div
                      key={row.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-800"
                    >
                      <select
                        value={row.method}
                        onChange={(e) =>
                          setSplitRows((prev) =>
                            prev.map((r) =>
                              r.id === row.id
                                ? { ...r, method: e.target.value as SplitRowState['method'] }
                                : r
                            )
                          )
                        }
                        className="sm:col-span-4 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                      >
                        {NON_CREDIARIO_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>

                      <div className="sm:col-span-3">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={row.amountStr}
                          onChange={(e) =>
                            setSplitRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, amountStr: e.target.value } : r
                              )
                            )
                          }
                          placeholder="Valor R$"
                          className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs tabular-nums"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        {row.method === 'Dinheiro' ? (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={row.amountReceivedStr}
                            onChange={(e) =>
                              setSplitRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, amountReceivedStr: e.target.value }
                                    : r
                                )
                              )
                            }
                            placeholder={`Recebido (mín. ${row.amountStr})`}
                            className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs tabular-nums"
                          />
                        ) : (
                          <span className="text-[11px] text-slate-400 px-1">
                            {idx === splitRows.length - 1 && splitRemainingCents !== 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextCents = Math.max(
                                    0,
                                    parseCents(row.amountStr) + splitRemainingCents
                                  );
                                  setSplitRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id
                                        ? { ...r, amountStr: (nextCents / 100).toFixed(2) }
                                        : r
                                    )
                                  );
                                }}
                                className="text-[#10B981] font-medium hover:underline cursor-pointer"
                              >
                                Completar restante
                              </button>
                            )}
                          </span>
                        )}
                      </div>

                      <div className="sm:col-span-1 text-right">
                        {splitRows.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSplitRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                            className="text-xs text-[#EF4444] hover:underline cursor-pointer"
                            aria-label="Remover forma de pagamento"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-500">
                    Alocado: <strong>{formatBRL(splitSumCents / 100)}</strong> de{' '}
                    <strong>{formatBRL(total)}</strong>
                  </span>
                  <span
                    className={`font-semibold tabular-nums ${
                      splitRemainingCents === 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                  >
                    {splitRemainingCents === 0
                      ? 'Soma conferida'
                      : splitRemainingCents > 0
                        ? `Faltam ${formatBRL(splitRemainingCents / 100)}`
                        : `Excedente ${formatBRL(Math.abs(splitRemainingCents) / 100)}`}
                  </span>
                </div>
                {splitUsesStoreCredit && !selectedCustomer && (
                  <p className="text-xs text-[#EF4444]">
                    Selecione um cliente acima para usar Crédito em Loja.
                  </p>
                )}
                {splitUsesStoreCredit && insufficientStoreCredit && (
                  <p className="text-xs text-[#EF4444]">
                    Saldo de crédito em loja insuficiente ({formatBRL(selectedCustomer?.storeCredit ?? 0)}).
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Crediário Details */}
          {!isSplitMode && paymentMethod === 'Crediário' && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
              {!selectedCustomer ? (
                <p className="text-xs font-medium text-[#EF4444]">
                  Selecione um cliente cadastrado acima para lançar no Crediário.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500">
                      Limite disponível:{' '}
                      <strong
                        className={`tabular-nums ${
                          exceedsCreditLimit ? 'text-[#EF4444]' : 'text-[#10B981]'
                        }`}
                      >
                        {formatBRL(availableCreditLimitCents / 100)}
                      </strong>{' '}
                      (de {formatBRL(selectedCustomer.creditLimit)})
                    </span>
                    <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                      Financiado: <strong>{formatBRL(financedCents / 100)}</strong>
                    </span>
                  </div>

                  {exceedsCreditLimit && (
                    <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3 space-y-2 text-xs">
                      <p className="font-semibold text-[#EF4444]">
                        Valor financiado excede o limite disponível do cliente.
                      </p>
                      {canAuthorizeCredit ? (
                        <div className="space-y-1.5">
                          <label className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowCreditOverride}
                              onChange={(e) => setAllowCreditOverride(e.target.checked)}
                              className="accent-[#10B981]"
                            />
                            <span>Autorizar venda acima do limite de crédito</span>
                          </label>
                          {allowCreditOverride && (
                            <input
                              type="text"
                              value={creditOverrideReason}
                              onChange={(e) => setCreditOverrideReason(e.target.value)}
                              placeholder="Motivo da autorização excepcional (mín. 3 caracteres)..."
                              className="w-full rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                            />
                          )}
                        </div>
                      ) : (
                        <p className="text-slate-600 dark:text-slate-300">
                          Seu perfil não tem permissão para autorizar limite excedido.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Entrada (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={total.toFixed(2)}
                        value={downPaymentStr}
                        onChange={(e) => setDownPaymentStr(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Forma da Entrada
                      </label>
                      <select
                        disabled={downPaymentCents <= 0}
                        value={downPaymentMethod}
                        onChange={(e) =>
                          setDownPaymentMethod(e.target.value as SplitRowState['method'])
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs disabled:opacity-50"
                      >
                        {NON_CREDIARIO_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Parcelas</label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={creditInstallmentsCount}
                        onChange={(e) =>
                          setCreditInstallmentsCount(
                            Math.max(1, Math.min(24, Number(e.target.value) || 1))
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Intervalo (dias)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={creditIntervalDays}
                        onChange={(e) =>
                          setCreditIntervalDays(
                            Math.max(1, Math.min(365, Number(e.target.value) || 30))
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-slate-500">1º Vencimento:</label>
                      <input
                        type="date"
                        required
                        value={creditFirstDueDate}
                        onChange={(e) => setCreditFirstDueDate(e.target.value)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
                      />
                    </div>
                    {financedCents > 0 && (
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useCustomInstallments}
                          onChange={(e) => setUseCustomInstallments(e.target.checked)}
                          className="accent-[#10B981]"
                        />
                        <span>Personalizar datas e valores das parcelas</span>
                      </label>
                    )}
                  </div>

                  {useCustomInstallments && financedCents > 0 && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-1.5 max-h-40 overflow-y-auto">
                      {customInstallments.map((inst, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-xs">
                          <span className="w-16 text-slate-500 tabular-nums">
                            {idx + 1}/{customInstallments.length}
                          </span>
                          <input
                            type="date"
                            value={inst.dueDate}
                            onChange={(e) =>
                              setCustomInstallments((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, dueDate: e.target.value } : row
                                )
                              )
                            }
                            className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-xs"
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={inst.amountStr}
                            onChange={(e) =>
                              setCustomInstallments((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, amountStr: e.target.value } : row
                                )
                              )
                            }
                            className="w-28 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-xs text-right tabular-nums"
                          />
                        </div>
                      ))}
                      {customInstallmentsInvalid && (
                        <p className="text-[11px] text-[#EF4444]">
                          A soma das parcelas ({formatBRL(customInstallmentsSumCents / 100)}) deve
                          ser igual ao valor financiado ({formatBRL(financedCents / 100)}).
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Crédito Cliente Details */}
          {!isSplitMode && paymentMethod === 'Crédito Cliente' && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 text-xs space-y-1">
              {!selectedCustomer ? (
                <p className="font-medium text-[#EF4444]">
                  Selecione um cliente acima para utilizar o saldo de Crédito em Loja.
                </p>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Saldo disponível do cliente:</span>
                    <span
                      className={`font-bold text-sm tabular-nums ${
                        insufficientStoreCredit ? 'text-[#EF4444]' : 'text-[#10B981]'
                      }`}
                    >
                      {formatBRL(selectedCustomer.storeCredit)}
                    </span>
                  </div>
                  {insufficientStoreCredit && (
                    <p className="text-[#EF4444] font-medium">
                      Saldo insuficiente para cobrir o total da venda.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* Cash Input & Change Display */}
          {!isSplitMode && paymentMethod === 'Dinheiro' && (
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
                    ? `Falta ${formatBRL(
                        Math.max(0, total - (isValidCashNumber ? parsedReceived : 0))
                      )}`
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
              disabled={isSubmitDisabled}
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

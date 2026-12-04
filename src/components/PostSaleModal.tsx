import React, { useEffect, useMemo, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import { PaymentMethod, Product, RefundMethod, ReturnItemDestination, Sale } from '../types';
import { formatBRL, generateId } from '../utils/formatters';
import { PrintableDocument } from './DocumentPrintView';

interface PostSaleModalProps {
  isOpen: boolean;
  sale: Sale | null;
  products: Product[];
  initialMode: 'return' | 'cancel';
  activeOperatorName: string;
  onClose: () => void;
  onSuccess: () => Promise<void>;
  onPrintDocument: (doc: PrintableDocument) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const REFUND_METHOD_LABELS: { value: RefundMethod; label: string }[] = [
  { value: 'cash', label: 'Dinheiro (Caixa)' },
  { value: 'pix', label: 'Pix' },
  { value: 'debit', label: 'Estorno Cartão Débito' },
  { value: 'credit_reversal', label: 'Estorno Cartão Crédito' },
  { value: 'store_credit', label: 'Crédito para o Cliente' },
  { value: 'none', label: 'Sem reembolso financeiro (ex.: troca equivalente)' },
];

export function PostSaleModal({
  isOpen,
  sale,
  products,
  initialMode,
  activeOperatorName,
  onClose,
  onSuccess,
  onPrintDocument,
  onNotify,
}: PostSaleModalProps) {
  const [mode, setMode] = useState<'return' | 'cancel'>(initialMode);
  const [returnType, setReturnType] = useState<'partial' | 'total' | 'exchange'>('partial');
  const [reason, setReason] = useState('');
  const [responsible, setResponsible] = useState(activeOperatorName);
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('cash');
  const [globalRestock, setGlobalRestock] = useState(true);
  const [printVoucher, setPrintVoucher] = useState(true);
  const [selectedReturnQtys, setSelectedReturnQtys] = useState<
    Record<string, { selected: boolean; qty: number; restock: boolean; destination: ReturnItemDestination }>
  >({});

  // Exchange replacement items
  const [exchangeSearch, setExchangeSearch] = useState('');
  const [exchangeItems, setExchangeItems] = useState<{ product: Product; qty: number }[]>([]);
  const [exchangePaymentMethod, setExchangePaymentMethod] = useState<PaymentMethod>('Dinheiro');
  const [exchangeAmountReceivedStr, setExchangeAmountReceivedStr] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !sale) return;
    setMode(initialMode);
    setReturnType('partial');
    setReason('');
    setResponsible(activeOperatorName);
    setGlobalRestock(true);
    setPrintVoucher(true);
    setExchangeItems([]);
    setExchangeSearch('');
    setExchangePaymentMethod('Dinheiro');
    setExchangeAmountReceivedStr('');

    const defaultRefund: RefundMethod =
      sale.paymentMethod === 'Pix'
        ? 'pix'
        : sale.paymentMethod === 'Cartão Débito'
          ? 'debit'
          : sale.paymentMethod === 'Cartão Crédito'
            ? 'credit_reversal'
            : sale.paymentMethod === 'Crédito Cliente' && sale.customerId
              ? 'store_credit'
              : 'cash';
    setRefundMethod(defaultRefund);

    const map: Record<string, { selected: boolean; qty: number; restock: boolean; destination: ReturnItemDestination }> = {};
    for (const item of sale.items) {
      if (!item.id) continue;
      const avail = item.availableReturnQty ?? Math.max(0, item.qty - (item.returnedQty ?? 0));
      map[item.id] = {
        selected: avail > 0 && sale.items.length === 1,
        qty: Math.max(1, avail),
        restock: true,
        destination: 'restock',
      };
    }
    setSelectedReturnQtys(map);
  }, [isOpen, sale, initialMode, activeOperatorName]);

  const handleReturnTypeChange = (next: 'partial' | 'total' | 'exchange') => {
    setReturnType(next);
    if (!sale) return;
    if (next === 'total') {
      const nextMap: Record<string, { selected: boolean; qty: number; restock: boolean; destination: ReturnItemDestination }> = {};
      for (const item of sale.items) {
        if (!item.id) continue;
        const avail = item.availableReturnQty ?? Math.max(0, item.qty - (item.returnedQty ?? 0));
        nextMap[item.id] = {
          selected: avail > 0,
          qty: avail,
          restock: globalRestock,
          destination: globalRestock ? 'restock' : 'other',
        };
      }
      setSelectedReturnQtys(nextMap);
    }
  };

  const activeReplacementProducts = useMemo(() => {
    const q = exchangeSearch.trim().toLowerCase();
    return products
      .filter((p) => p.active !== false && p.stock > 0)
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.sku ?? '').toLowerCase().includes(q) ||
          (p.barcode ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [products, exchangeSearch]);

  const returnedPreviewValue = useMemo(() => {
    if (!sale) return 0;
    let total = 0;
    for (const item of sale.items) {
      if (!item.id) continue;
      const entry = selectedReturnQtys[item.id];
      if (entry?.selected && entry.qty > 0) {
        total += item.unitPrice * entry.qty;
      }
    }
    return Math.round(total * 100) / 100;
  }, [sale, selectedReturnQtys]);

  const exchangeNewValue = useMemo(
    () =>
      Math.round(
        exchangeItems.reduce((sum, ex) => sum + ex.product.price * ex.qty, 0) * 100
      ) / 100,
    [exchangeItems]
  );

  const exchangeDifference = Math.round((exchangeNewValue - returnedPreviewValue) * 100) / 100;

  if (!isOpen || !sale) return null;

  const isAlreadyCancelled = sale.status === 'cancelled';
  const hasReturnableItems = sale.items.some(
    (item) => (item.availableReturnQty ?? Math.max(0, item.qty - (item.returnedQty ?? 0))) > 0
  );

  const addExchangeProduct = (prod: Product) => {
    setExchangeItems((prev) => {
      const existing = prev.find((e) => e.product.id === prod.id);
      if (existing) {
        if (existing.qty >= prod.stock) return prev;
        return prev.map((e) => (e.product.id === prod.id ? { ...e, qty: e.qty + 1 } : e));
      }
      return [...prev, { product: prod, qty: 1 }];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      onNotify('error', 'Informe o motivo com ao menos 3 caracteres.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'cancel') {
        const res = await api.cancelSale(sale.id, {
          reason: reason.trim(),
          operatorName: responsible.trim() || activeOperatorName,
          refundMethod,
          restock: globalRestock,
          idempotencyKey: generateId('cancel'),
        });
        await onSuccess();
        onNotify(
          'success',
          `Venda #${sale.saleNumber ?? sale.id.slice(-6)} cancelada com sucesso.`
        );
        if (printVoucher) {
          onPrintDocument({
            type: 'post_sale_voucher',
            format: '80mm',
            mode: 'cancellation',
            sale: res.sale,
            cancellation: res.cancellation,
          });
        }
        onClose();
        return;
      }

      const itemsPayload = sale.items
        .filter((item) => item.id && selectedReturnQtys[item.id]?.selected)
        .map((item) => {
          const entry = selectedReturnQtys[item.id!]!;
          return {
            saleItemId: item.id!,
            qty: entry.qty,
            restock: entry.destination === 'restock',
            destination: entry.destination,
          };
        })
        .filter((x) => x.qty > 0);

      if (itemsPayload.length === 0) {
        onNotify('error', 'Selecione ao menos um item e quantidade para devolver.');
        setIsSubmitting(false);
        return;
      }

      if (returnType === 'exchange' && exchangeItems.length === 0) {
        onNotify('error', 'Adicione ao menos um produto novo para realizar a troca.');
        setIsSubmitting(false);
        return;
      }

      const exchangeReceivedNum = Number(exchangeAmountReceivedStr.replace(',', '.'));
      const res = await api.createSaleReturn(sale.id, {
        returnType,
        reason: reason.trim(),
        responsible: responsible.trim() || activeOperatorName,
        refundMethod,
        restock: globalRestock,
        items: itemsPayload,
        exchangeItems:
          returnType === 'exchange'
            ? exchangeItems.map((ex) => ({ productId: ex.product.id, qty: ex.qty }))
            : undefined,
        exchangePaymentMethod:
          returnType === 'exchange' && exchangeDifference > 0 ? exchangePaymentMethod : undefined,
        exchangeAmountReceivedCents:
          returnType === 'exchange' &&
          exchangeDifference > 0 &&
          exchangePaymentMethod === 'Dinheiro' &&
          !Number.isNaN(exchangeReceivedNum) &&
          exchangeReceivedNum > 0
            ? Math.round(exchangeReceivedNum * 100)
            : undefined,
        idempotencyKey: generateId('ret'),
      });

      await onSuccess();
      onNotify(
        'success',
        returnType === 'exchange'
          ? 'Troca registrada com sucesso.'
          : 'Devolução registrada com sucesso.'
      );
      if (printVoucher) {
        onPrintDocument({
          type: 'post_sale_voucher',
          format: '80mm',
          mode: 'return',
          sale: res.sale,
          saleReturn: res.saleReturn,
        });
      }
      onClose();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao processar pós-venda.';
      onNotify('error', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pós-Venda · Venda #{sale.saleNumber ?? sale.id.slice(-6)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total original: {formatBRL(sale.total)} · Pagamento: {sale.paymentMethod}
              {sale.customerName ? ` · Cliente: ${sale.customerName}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar pós-venda"
            className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-6 shrink-0">
          <button
            type="button"
            onClick={() => setMode('return')}
            className={`pb-2.5 text-sm font-medium border-b-2 cursor-pointer ${
              mode === 'return'
                ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Devolução / Troca
          </button>
          <button
            type="button"
            onClick={() => setMode('cancel')}
            className={`pb-2.5 text-sm font-medium border-b-2 cursor-pointer ${
              mode === 'cancel'
                ? 'border-[#EF4444] text-[#EF4444]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Cancelar Venda
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {isAlreadyCancelled ? (
            <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-[#EF4444]">
              Esta venda já foi cancelada em {sale.cancelledAt}. O histórico permanece imutável.
            </div>
          ) : (
            <>
              {mode === 'return' ? (
                <>
                  {!hasReturnableItems ? (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-700 dark:text-amber-300">
                      Todos os itens desta venda já foram devolvidos integralmente.
                    </div>
                  ) : (
                    <>
                      {/* Return Type */}
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'partial', label: 'Devolução Parcial' },
                            { id: 'total', label: 'Devolução Total' },
                            { id: 'exchange', label: 'Troca de Produtos' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleReturnTypeChange(opt.id)}
                            className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border cursor-pointer ${
                              returnType === opt.id
                                ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {/* Items selection */}
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                          <thead>
                            <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                              <th className="py-2 px-3">Devolver</th>
                              <th className="py-2 px-3">Produto</th>
                              <th className="py-2 px-3 text-right">Disp.</th>
                              <th className="py-2 px-3 text-right">Qtd</th>
                              <th className="py-2 px-3">Destino</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {sale.items.map((item) => {
                              if (!item.id) return null;
                              const avail =
                                item.availableReturnQty ??
                                Math.max(0, item.qty - (item.returnedQty ?? 0));
                              const state = selectedReturnQtys[item.id] ?? {
                                selected: false,
                                qty: avail,
                                restock: true,
                                destination: 'restock' as ReturnItemDestination,
                              };
                              return (
                                <tr key={item.id}>
                                  <td className="py-2 px-3">
                                    <input
                                      type="checkbox"
                                      disabled={avail <= 0 || returnType === 'total'}
                                      checked={state.selected}
                                      onChange={(e) =>
                                        setSelectedReturnQtys((prev) => ({
                                          ...prev,
                                          [item.id!]: { ...state, selected: e.target.checked },
                                        }))
                                      }
                                      className="accent-[#10B981]"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <div className="font-medium text-slate-900 dark:text-slate-100">
                                      {item.name}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {formatBRL(item.unitPrice)} un.
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-right tabular-nums">{avail}</td>
                                  <td className="py-2 px-3 text-right">
                                    <input
                                      type="number"
                                      min={1}
                                      max={Math.max(1, avail)}
                                      disabled={!state.selected || returnType === 'total'}
                                      value={state.qty}
                                      onChange={(e) => {
                                        const val = Math.max(
                                          1,
                                          Math.min(avail, Math.floor(Number(e.target.value) || 1))
                                        );
                                        setSelectedReturnQtys((prev) => ({
                                          ...prev,
                                          [item.id!]: { ...state, qty: val },
                                        }));
                                      }}
                                      className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right text-xs tabular-nums"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <select
                                      disabled={!state.selected}
                                      value={state.destination}
                                      onChange={(e) => {
                                        const dest = e.target.value as ReturnItemDestination;
                                        setSelectedReturnQtys((prev) => ({
                                          ...prev,
                                          [item.id!]: {
                                            ...state,
                                            destination: dest,
                                            restock: dest === 'restock',
                                          },
                                        }));
                                      }}
                                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                                    >
                                      <option value="restock">Repor Estoque</option>
                                      <option value="damage">Avaria</option>
                                      <option value="loss">Perda / Descarte</option>
                                      <option value="other">Outro (sem repor)</option>
                                    </select>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Exchange New Products Section */}
                      {returnType === 'exchange' && (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                            Produtos Levados na Troca
                          </div>
                          <input
                            type="text"
                            value={exchangeSearch}
                            onChange={(e) => setExchangeSearch(e.target.value)}
                            placeholder="Buscar produto substituto por nome, SKU ou código..."
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                          />
                          {exchangeSearch.trim() !== '' && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                              {activeReplacementProducts.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => addExchangeProduct(p)}
                                  className="text-left px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#10B981] text-xs flex justify-between items-center cursor-pointer"
                                >
                                  <span className="truncate font-medium">{p.name}</span>
                                  <span className="tabular-nums text-[#10B981] ml-2 shrink-0">
                                    {formatBRL(p.price)}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}

                          {exchangeItems.length > 0 && (
                            <div className="space-y-1.5">
                              {exchangeItems.map((ex) => (
                                <div
                                  key={ex.product.id}
                                  className="flex items-center justify-between text-xs bg-white dark:bg-slate-900 rounded px-3 py-1.5 border border-slate-200 dark:border-slate-800"
                                >
                                  <span className="truncate flex-1 font-medium">
                                    {ex.product.name} ({formatBRL(ex.product.price)})
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min={1}
                                      max={ex.product.stock}
                                      value={ex.qty}
                                      onChange={(e) => {
                                        const q = Math.max(
                                          1,
                                          Math.min(ex.product.stock, Number(e.target.value) || 1)
                                        );
                                        setExchangeItems((prev) =>
                                          prev.map((i) =>
                                            i.product.id === ex.product.id ? { ...i, qty: q } : i
                                          )
                                        );
                                      }}
                                      className="w-14 rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-right tabular-nums"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExchangeItems((prev) =>
                                          prev.filter((i) => i.product.id !== ex.product.id)
                                        )
                                      }
                                      className="text-[#EF4444] cursor-pointer"
                                    >
                                      Remover
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span>
                              Devolvido: <strong>{formatBRL(returnedPreviewValue)}</strong> · Novo:{' '}
                              <strong>{formatBRL(exchangeNewValue)}</strong>
                            </span>
                            <span className="font-bold text-sm">
                              {exchangeDifference > 0
                                ? `Cliente paga diferença: ${formatBRL(exchangeDifference)}`
                                : exchangeDifference < 0
                                  ? `Saldo a devolver/creditar: ${formatBRL(Math.abs(exchangeDifference))}`
                                  : 'Troca sem diferença financeira'}
                            </span>
                          </div>

                          {exchangeDifference > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              <div>
                                <label className="block text-[11px] text-slate-500 mb-1">
                                  Pagamento da Diferença
                                </label>
                                <select
                                  value={exchangePaymentMethod}
                                  onChange={(e) =>
                                    setExchangePaymentMethod(e.target.value as PaymentMethod)
                                  }
                                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                                >
                                  <option value="Dinheiro">Dinheiro</option>
                                  <option value="Pix">Pix</option>
                                  <option value="Cartão Débito">Cartão Débito</option>
                                  <option value="Cartão Crédito">Cartão Crédito</option>
                                </select>
                              </div>
                              {exchangePaymentMethod === 'Dinheiro' && (
                                <div>
                                  <label className="block text-[11px] text-slate-500 mb-1">
                                    Valor Recebido (R$)
                                  </label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={exchangeAmountReceivedStr}
                                    onChange={(e) => setExchangeAmountReceivedStr(e.target.value)}
                                    placeholder={exchangeDifference.toFixed(2)}
                                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300 space-y-2">
                  <p>
                    O cancelamento preserva o registro histórico da venda (auditoria imutável),
                    registra estorno financeiro conforme a modalidade e opcionalmente retorna os itens ao estoque.
                  </p>
                  {sale.paymentMethod === 'Crediário' && (
                    <p className="font-semibold text-amber-900 dark:text-amber-200">
                      Venda no Crediário: as parcelas em aberto serão canceladas e o eventual reembolso financeiro fica limitado aos valores já recebidos (entrada/parcelas pagas).
                    </p>
                  )}
                  <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={globalRestock}
                      onChange={(e) => setGlobalRestock(e.target.checked)}
                      className="accent-[#10B981]"
                    />
                    <span>Retornar itens desta venda ao estoque</span>
                  </label>
                </div>
              )}

              {/* Common Reason, Responsible & Refund Method */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Modalidade de Reembolso / Crédito
                  </label>
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as RefundMethod)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {REFUND_METHOD_LABELS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        disabled={opt.value === 'store_credit' && !sale.customerId}
                      >
                        {opt.label}
                        {opt.value === 'store_credit' && !sale.customerId
                          ? ' (requer cliente vinculado)'
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Responsável *
                  </label>
                  <input
                    type="text"
                    required
                    value={responsible}
                    onChange={(e) => setResponsible(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Motivo obrigatório *
                </label>
                <textarea
                  rows={2}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ex.: Produto com defeito, desistência do cliente, erro de lançamento..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printVoucher}
                  onChange={(e) => setPrintVoucher(e.target.checked)}
                  className="accent-[#10B981]"
                />
                <span>Imprimir comprovante térmico ao concluir</span>
              </label>
            </>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Fechar
            </button>
            {!isAlreadyCancelled && (mode === 'cancel' || hasReturnableItems) && (
              <button
                type="submit"
                disabled={isSubmitting}
                className={`px-5 py-2 text-xs sm:text-sm font-semibold rounded-lg text-white cursor-pointer disabled:opacity-50 ${
                  mode === 'cancel'
                    ? 'bg-[#EF4444] hover:bg-red-600'
                    : 'bg-[#10B981] hover:bg-emerald-600'
                }`}
              >
                {isSubmitting
                  ? 'Processando...'
                  : mode === 'cancel'
                    ? 'Confirmar Cancelamento'
                    : returnType === 'exchange'
                      ? 'Confirmar Troca'
                      : 'Confirmar Devolução'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

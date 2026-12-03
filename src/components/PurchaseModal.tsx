import React, { useEffect, useMemo, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import type { PayablePaymentMethod, Product, Purchase, Supplier } from '../types';
import { formatBRL, generateId, getLocalDateString } from '../utils/formatters';

interface PurchaseModalProps {
  isOpen: boolean;
  initialPurchase: Purchase | null;
  suppliers: Supplier[];
  products: Product[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface DraftLine {
  key: string;
  productId: string;
  qty: string;
  unit: string;
  unitCost: string;
  discount: string;
}

const CASH_METHODS: PayablePaymentMethod[] = [
  'Pix',
  'Dinheiro',
  'Transferência',
  'Boleto',
  'Cartão Débito',
  'Cartão Crédito',
];

function parseMoneyToCents(raw: string): number {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized) return 0;
  const num = Number(normalized);
  if (Number.isNaN(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function PurchaseModal({
  isOpen,
  initialPurchase,
  suppliers,
  products,
  onClose,
  onSaved,
  onNotify,
}: PurchaseModalProps) {
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.active || s.id === initialPurchase?.supplierId),
    [suppliers, initialPurchase]
  );

  const [supplierId, setSupplierId] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getLocalDateString());
  const [paymentMode, setPaymentMode] = useState<'cash' | 'installments'>('cash');
  const [installmentsCount, setInstallmentsCount] = useState('1');
  const [firstDueDate, setFirstDueDate] = useState(getLocalDateString());
  const [discountReais, setDiscountReais] = useState('0.00');
  const [freightReais, setFreightReais] = useState('0.00');
  const [otherExpensesReais, setOtherExpensesReais] = useState('0.00');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [payCashNow, setPayCashNow] = useState(false);
  const [cashPaymentMethod, setCashPaymentMethod] = useState<PayablePaymentMethod>('Pix');

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setIdempotencyKey(generateId('pur_rec'));

    if (initialPurchase) {
      setSupplierId(initialPurchase.supplierId);
      setDocumentNumber(initialPurchase.documentNumber);
      setPurchaseDate(getLocalDateString(initialPurchase.purchaseDate));
      setPaymentMode(
        initialPurchase.paymentMode === 'installments' ? 'installments' : 'cash'
      );
      setInstallmentsCount(String(initialPurchase.installmentsCount || 1));
      setFirstDueDate(
        initialPurchase.firstDueDate || getLocalDateString(initialPurchase.purchaseDate)
      );
      setDiscountReais((initialPurchase.discountCents / 100).toFixed(2));
      setFreightReais((initialPurchase.freightCents / 100).toFixed(2));
      setOtherExpensesReais((initialPurchase.otherExpensesCents / 100).toFixed(2));
      setNotes(initialPurchase.notes);
      setPayCashNow(false);
      setLines(
        initialPurchase.items.map((it) => ({
          key: it.id,
          productId: it.productId,
          qty: String(it.qty),
          unit: it.unit,
          unitCost: (it.unitCostCents / 100).toFixed(2),
          discount: (it.discountCents / 100).toFixed(2),
        }))
      );
    } else {
      const firstSup = suppliers.find((s) => s.active)?.id ?? '';
      const firstProd = products.find((p) => p.active !== false) ?? products[0];
      const today = getLocalDateString();
      setSupplierId(firstSup);
      setDocumentNumber('');
      setPurchaseDate(today);
      setPaymentMode('cash');
      setInstallmentsCount('1');
      setFirstDueDate(today);
      setDiscountReais('0.00');
      setFreightReais('0.00');
      setOtherExpensesReais('0.00');
      setNotes('');
      setPayCashNow(false);
      setCashPaymentMethod('Pix');
      setLines(
        firstProd
          ? [
              {
                key: generateId('line'),
                productId: firstProd.id,
                qty: '1',
                unit: firstProd.unit || 'un',
                unitCost:
                  firstProd.costPriceCents !== null && firstProd.costPriceCents !== undefined
                    ? (firstProd.costPriceCents / 100).toFixed(2)
                    : '0.00',
                discount: '0.00',
              },
            ]
          : []
      );
    }
  }, [isOpen, initialPurchase, suppliers, products]);

  const totals = useMemo(() => {
    let subtotalCents = 0;
    for (const line of lines) {
      const qty = Math.max(0, parseInt(line.qty, 10) || 0);
      const unitCostCents = parseMoneyToCents(line.unitCost);
      const discCents = parseMoneyToCents(line.discount);
      subtotalCents += Math.max(0, qty * unitCostCents - discCents);
    }
    const discountCents = parseMoneyToCents(discountReais);
    const freightCents = parseMoneyToCents(freightReais);
    const otherExpensesCents = parseMoneyToCents(otherExpensesReais);
    const totalCents = Math.max(
      0,
      subtotalCents - discountCents + freightCents + otherExpensesCents
    );
    return { subtotalCents, discountCents, freightCents, otherExpensesCents, totalCents };
  }, [lines, discountReais, freightReais, otherExpensesReais]);

  if (!isOpen) return null;

  const handleAddLine = () => {
    const firstProd = products.find((p) => p.active !== false) ?? products[0];
    setLines((prev) => [
      ...prev,
      {
        key: generateId('line'),
        productId: firstProd?.id ?? '',
        qty: '1',
        unit: firstProd?.unit || 'un',
        unitCost:
          firstProd?.costPriceCents !== null && firstProd?.costPriceCents !== undefined
            ? (firstProd.costPriceCents / 100).toFixed(2)
            : '0.00',
        discount: '0.00',
      },
    ]);
  };

  const handleProductChange = (lineKey: string, nextProductId: string) => {
    const prod = products.find((p) => p.id === nextProductId);
    setLines((prev) =>
      prev.map((l) =>
        l.key === lineKey
          ? {
              ...l,
              productId: nextProductId,
              unit: prod?.unit || 'un',
              unitCost:
                prod?.costPriceCents !== null && prod?.costPriceCents !== undefined
                  ? (prod.costPriceCents / 100).toFixed(2)
                  : l.unitCost,
            }
          : l
      )
    );
  };

  const handleSave = async (receiveNow: boolean) => {
    setError(null);

    if (!supplierId) {
      setError('Selecione um fornecedor.');
      return;
    }
    if (lines.length === 0) {
      setError('Adicione ao menos um item à compra.');
      return;
    }

    const preparedItems = [];
    for (const line of lines) {
      if (!line.productId) {
        setError('Todos os itens devem ter um produto selecionado.');
        return;
      }
      const qty = parseInt(line.qty, 10);
      if (!Number.isInteger(qty) || qty <= 0) {
        setError('Todas as quantidades devem ser números inteiros maiores que zero.');
        return;
      }
      const unitCostCents = parseMoneyToCents(line.unitCost);
      const discountCents = parseMoneyToCents(line.discount);
      if (discountCents > qty * unitCostCents) {
        setError('O desconto do item não pode ser maior que o valor bruto do item.');
        return;
      }
      preparedItems.push({
        productId: line.productId,
        qty,
        unit: line.unit.trim() || 'un',
        unitCostCents,
        discountCents,
      });
    }

    if (totals.discountCents > totals.subtotalCents) {
      setError('O desconto geral não pode exceder o subtotal dos itens.');
      return;
    }

    const parsedInst =
      paymentMode === 'cash'
        ? 1
        : Math.max(1, Math.min(60, parseInt(installmentsCount, 10) || 1));

    setIsSaving(true);
    try {
      const payload = {
        supplierId,
        documentNumber: documentNumber.trim() || null,
        purchaseDate: new Date(`${purchaseDate}T12:00:00`).toISOString(),
        paymentMode,
        installmentsCount: parsedInst,
        firstDueDate: firstDueDate || purchaseDate,
        discountCents: totals.discountCents,
        freightCents: totals.freightCents,
        otherExpensesCents: totals.otherExpensesCents,
        notes: notes.trim() || null,
        items: preparedItems,
      };

      if (initialPurchase) {
        await api.updatePurchase(initialPurchase.id, payload);
        onNotify('success', 'Rascunho de compra atualizado.');
      } else {
        await api.createPurchase({
          ...payload,
          receiveNow,
          payCashNow: receiveNow && paymentMode === 'cash' ? payCashNow : false,
          cashPaymentMethod: receiveNow && paymentMode === 'cash' && payCashNow ? cashPaymentMethod : undefined,
          idempotencyKey: receiveNow ? idempotencyKey : undefined,
        });
        onNotify(
          'success',
          receiveNow
            ? 'Compra registrada, estoque atualizado e conta a pagar gerada.'
            : 'Compra salva como rascunho.'
        );
      }
      await onSaved();
      onClose();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao salvar compra.';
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
      aria-labelledby="purchase-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="purchase-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {initialPurchase ? 'Editar Rascunho de Compra' : 'Nova Compra de Mercadorias'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Registre como rascunho para conferência futura ou confirme o recebimento imediato no estoque
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de compra"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-4 py-2.5 text-xs text-[#EF4444]">
              {error}
            </div>
          )}

          {/* Header Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Fornecedor *
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                <option value="">Selecione...</option>
                {activeSuppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                    {sup.document ? ` (${sup.document})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Número da Nota / Documento
              </label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="Ex.: NF-e 004128"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Data da Compra
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>

          {/* Items Table */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Itens da Compra ({lines.length})
              </h3>
              <button
                type="button"
                onClick={handleAddLine}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#10B981] hover:text-[#10B981] transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <i className="fa-solid fa-plus" aria-hidden="true" />
                <span>Adicionar Produto</span>
              </button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3">Produto</th>
                    <th className="py-2.5 px-3 w-20 text-right">Qtd</th>
                    <th className="py-2.5 px-3 w-20">Unid.</th>
                    <th className="py-2.5 px-3 w-28 text-right">Custo Unit. (R$)</th>
                    <th className="py-2.5 px-3 w-28 text-right">Desc. Item (R$)</th>
                    <th className="py-2.5 px-3 w-28 text-right">Subtotal</th>
                    <th className="py-2.5 px-2 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {lines.map((line) => {
                    const qty = Math.max(0, parseInt(line.qty, 10) || 0);
                    const lineTotalCents = Math.max(
                      0,
                      qty * parseMoneyToCents(line.unitCost) - parseMoneyToCents(line.discount)
                    );
                    return (
                      <tr key={line.key}>
                        <td className="py-2 px-3">
                          <select
                            value={line.productId}
                            onChange={(e) => handleProductChange(line.key, e.target.value)}
                            className="w-full min-w-[200px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                          >
                            <option value="">Selecione um produto...</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.sku ? ` (${p.sku})` : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={line.qty}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key ? { ...l, qty: e.target.value } : l
                                )
                              )
                            }
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={line.unit}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key ? { ...l, unit: e.target.value } : l
                                )
                              )
                            }
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.unitCost}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key ? { ...l, unitCost: e.target.value } : l
                                )
                              )
                            }
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.discount}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key ? { ...l, discount: e.target.value } : l
                                )
                              )
                            }
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                          />
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatBRL(lineTotalCents / 100)}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            disabled={lines.length <= 1}
                            onClick={() =>
                              setLines((prev) => prev.filter((l) => l.key !== line.key))
                            }
                            aria-label="Remover item"
                            className="h-7 w-7 inline-flex items-center justify-center rounded text-slate-400 hover:text-[#EF4444] disabled:opacity-30 cursor-pointer"
                          >
                            <i className="fa-solid fa-trash text-xs" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Discounts, Freight, Payment Terms */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Despesas, Desconto e Condição Financeira
              </h3>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Desc. Geral (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={discountReais}
                    onChange={(e) => setDiscountReais(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Frete (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={freightReais}
                    onChange={(e) => setFreightReais(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Outras Desp. (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={otherExpensesReais}
                    onChange={(e) => setOtherExpensesReais(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Pagamento
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) =>
                      setPaymentMode(e.target.value as 'cash' | 'installments')
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  >
                    <option value="cash">À vista</option>
                    <option value="installments">A prazo (Parcelado)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Parcelas
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    disabled={paymentMode === 'cash'}
                    value={paymentMode === 'cash' ? '1' : installmentsCount}
                    onChange={(e) => setInstallmentsCount(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-right text-sm tabular-nums text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:border-[#10B981] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    1º Vencimento
                  </label>
                  <input
                    type="date"
                    value={firstDueDate}
                    onChange={(e) => setFirstDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              {!initialPurchase && paymentMode === 'cash' && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3 space-y-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={payCashNow}
                      onChange={(e) => setPayCashNow(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#10B981] focus:ring-[#10B981]"
                    />
                    <span>Se receber agora, marcar conta como paga imediatamente</span>
                  </label>
                  {payCashNow && (
                    <select
                      value={cashPaymentMethod}
                      onChange={(e) =>
                        setCashPaymentMethod(e.target.value as PayablePaymentMethod)
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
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
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Informações sobre entrega, conferência ou negociação..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Subtotal dos itens</span>
                  <span className="tabular-nums font-medium text-slate-900 dark:text-slate-200">
                    {formatBRL(totals.subtotalCents / 100)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Desconto geral</span>
                  <span className="tabular-nums text-[#10B981]">
                    -{formatBRL(totals.discountCents / 100)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Frete + Outras despesas</span>
                  <span className="tabular-nums">
                    +{formatBRL((totals.freightCents + totals.otherExpensesCents) / 100)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Total da Compra
                  </span>
                  <span className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatBRL(totals.totalCents / 100)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Cancelar
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave(false)}
            className="px-4 py-2 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isSaving ? 'Salvando...' : initialPurchase ? 'Salvar Rascunho' : 'Salvar como Rascunho'}
          </button>

          {!initialPurchase && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave(true)}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white transition-colors cursor-pointer inline-flex items-center gap-2"
            >
              <i className="fa-solid fa-truck-ramp-box text-xs" aria-hidden="true" />
              <span>{isSaving ? 'Processando...' : 'Salvar e Receber Agora'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

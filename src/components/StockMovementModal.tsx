import React, { useEffect, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import type { ManualStockMovementType, Product, StockMovement } from '../types';
import { formatBRL } from '../utils/formatters';

interface StockMovementModalProps {
  isOpen: boolean;
  products: Product[];
  initialProductId?: string | null;
  initialMovementType?: ManualStockMovementType;
  referenceMovement?: StockMovement | null;
  onClose: () => void;
  onSuccess: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const MOVEMENT_TYPE_OPTIONS: {
  type: ManualStockMovementType;
  label: string;
  description: string;
}[] = [
  { type: 'entry', label: 'Entrada Manual', description: 'Compra ou reposição de estoque' },
  { type: 'exit', label: 'Saída Manual', description: 'Retirada ou uso interno' },
  { type: 'adjustment_in', label: 'Ajuste Positivo', description: 'Acréscimo de saldo' },
  { type: 'adjustment_out', label: 'Ajuste Negativo', description: 'Redução de saldo' },
  { type: 'loss', label: 'Registro de Perda', description: 'Extravio, vencimento ou quebra' },
  { type: 'damage', label: 'Registro de Avaria', description: 'Produto danificado' },
  { type: 'inventory', label: 'Inventário Físico', description: 'Contagem física total do item' },
  { type: 'correction', label: 'Correção de Divergência', description: 'Lançamento compensatório' },
];

export function StockMovementModal({
  isOpen,
  products,
  initialProductId,
  initialMovementType = 'entry',
  referenceMovement = null,
  onClose,
  onSuccess,
  onNotify,
}: StockMovementModalProps) {
  const [productId, setProductId] = useState<string>('');
  const [movementType, setMovementType] = useState<ManualStockMovementType>('entry');
  const [quantityStr, setQuantityStr] = useState<string>('1');
  const [countedStockStr, setCountedStockStr] = useState<string>('0');
  const [correctionDirection, setCorrectionDirection] = useState<'in' | 'out'>('in');
  const [unitCostStr, setUnitCostStr] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [referenceId, setReferenceId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;

    const targetId =
      referenceMovement?.productId ??
      initialProductId ??
      products[0]?.id ??
      '';
    setProductId(targetId);

    if (referenceMovement) {
      setMovementType('correction');
      setCorrectionDirection(referenceMovement.qtyDelta < 0 ? 'in' : 'out');
      setQuantityStr(String(Math.max(1, Math.abs(referenceMovement.qtyDelta))));
      setReferenceId(referenceMovement.id);
      setNote(`Correção compensatória referente ao lançamento ${referenceMovement.id}`);
    } else {
      setMovementType(initialMovementType);
      setQuantityStr('1');
      setCorrectionDirection('in');
      setReferenceId('');
      setNote('');
    }

    const selected = products.find((p) => p.id === targetId);
    setCountedStockStr(selected ? String(selected.stock) : '0');
    setUnitCostStr(
      selected && selected.costPrice !== undefined && selected.costPrice !== null
        ? selected.costPrice.toFixed(2)
        : ''
    );
  }, [isOpen, initialProductId, initialMovementType, referenceMovement, products]);

  if (!isOpen) return null;

  const selectedProduct = products.find((p) => p.id === productId);
  const currentStock = selectedProduct?.stock ?? 0;

  const parsedQty = Number(quantityStr);
  const parsedCounted = Number(countedStockStr);

  let predictedStock = currentStock;
  let predictedDelta = 0;

  if (movementType === 'inventory') {
    if (!Number.isNaN(parsedCounted) && countedStockStr.trim() !== '') {
      predictedStock = parsedCounted;
      predictedDelta = parsedCounted - currentStock;
    }
  } else if (!Number.isNaN(parsedQty) && parsedQty > 0) {
    const isInbound =
      movementType === 'entry' ||
      movementType === 'adjustment_in' ||
      (movementType === 'correction' && correctionDirection === 'in');
    predictedDelta = isInbound ? parsedQty : -parsedQty;
    predictedStock = currentStock + predictedDelta;
  }

  const isNegativeBlocked = predictedStock < 0;

  const handleProductChange = (nextId: string) => {
    setProductId(nextId);
    const nextProd = products.find((p) => p.id === nextId);
    if (nextProd) {
      setCountedStockStr(String(nextProd.stock));
      setUnitCostStr(
        nextProd.costPrice !== undefined && nextProd.costPrice !== null
          ? nextProd.costPrice.toFixed(2)
          : ''
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !selectedProduct) return;

    if (note.trim().length < 3) {
      onNotify('error', 'Informe uma justificativa com ao menos 3 caracteres.');
      return;
    }

    if (movementType === 'inventory') {
      if (
        countedStockStr.trim() === '' ||
        Number.isNaN(parsedCounted) ||
        !Number.isInteger(parsedCounted) ||
        parsedCounted < 0
      ) {
        onNotify('error', 'Informe um saldo contado inteiro igual ou maior que zero.');
        return;
      }
    } else {
      if (
        Number.isNaN(parsedQty) ||
        !Number.isInteger(parsedQty) ||
        parsedQty <= 0
      ) {
        onNotify('error', 'Informe uma quantidade inteira maior que zero.');
        return;
      }
    }

    if (isNegativeBlocked) {
      onNotify('error', 'Operação bloqueada: o estoque resultante não pode ficar negativo.');
      return;
    }

    let unitCostCents: number | null | undefined = undefined;
    if (movementType === 'entry' && unitCostStr.trim() !== '') {
      const parsedCost = Number(unitCostStr.replace(',', '.'));
      if (Number.isNaN(parsedCost) || parsedCost < 0) {
        onNotify('error', 'Informe um custo unitário válido.');
        return;
      }
      unitCostCents = Math.round(parsedCost * 100);
    }

    setIsSubmitting(true);
    try {
      await api.createStockMovement({
        productId: selectedProduct.id,
        movementType,
        ...(movementType === 'inventory'
          ? { countedStock: parsedCounted }
          : { quantity: parsedQty }),
        ...(movementType === 'correction' ? { correctionDirection } : {}),
        ...(unitCostCents !== undefined ? { unitCostCents } : {}),
        note: note.trim(),
        referenceId: referenceId.trim() || null,
      });

      await onSuccess();
      onNotify('success', `Movimentação registrada para "${selectedProduct.name}".`);
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao registrar movimentação.';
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
      aria-labelledby="stock-movement-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[#10B981]">
              <i className="fa-solid fa-arrows-up-down text-base" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="stock-movement-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Movimentação de Estoque
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Registro transacional auditável com bloqueio de saldo negativo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar movimentação de estoque"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Produto */}
          <div>
            <label
              htmlFor="mov-product"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Produto <span className="text-[#EF4444]">*</span>
            </label>
            <select
              id="mov-product"
              value={productId}
              onChange={(e) => handleProductChange(e.target.value)}
              disabled={Boolean(referenceMovement)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none disabled:opacity-60"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.sku ? `(${p.sku})` : ''} — Saldo: {p.stock} {p.unit || 'un'}
                  {!p.active ? ' [Inativo]' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Tipo de Movimentação */}
          <div>
            <label
              htmlFor="mov-type"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Tipo de Operação <span className="text-[#EF4444]">*</span>
            </label>
            <select
              id="mov-type"
              value={movementType}
              onChange={(e) => setMovementType(e.target.value as ManualStockMovementType)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            >
              {MOVEMENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.type} value={opt.type}>
                  {opt.label} — {opt.description}
                </option>
              ))}
            </select>
          </div>

          {/* Campos condicionais */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {movementType === 'inventory' ? (
              <div>
                <label
                  htmlFor="mov-counted"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Saldo Contado no Físico <span className="text-[#EF4444]">*</span>
                </label>
                <input
                  id="mov-counted"
                  type="number"
                  min="0"
                  step="1"
                  value={countedStockStr}
                  onChange={(e) => setCountedStockStr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="mov-qty"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Quantidade ({selectedProduct?.unit || 'un'}) <span className="text-[#EF4444]">*</span>
                </label>
                <input
                  id="mov-qty"
                  type="number"
                  min="1"
                  step="1"
                  value={quantityStr}
                  onChange={(e) => setQuantityStr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>
            )}

            {movementType === 'entry' && (
              <div>
                <label
                  htmlFor="mov-cost"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Custo Unitário (R$ · opcional)
                </label>
                <input
                  id="mov-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  value={unitCostStr}
                  onChange={(e) => setUnitCostStr(e.target.value)}
                  placeholder="Manter atual"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>
            )}

            {movementType === 'correction' && (
              <div>
                <label
                  htmlFor="mov-corr-dir"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Direção da Correção
                </label>
                <select
                  id="mov-corr-dir"
                  value={correctionDirection}
                  onChange={(e) => setCorrectionDirection(e.target.value as 'in' | 'out')}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="in">Entrada compensatória (+)</option>
                  <option value="out">Saída compensatória (-)</option>
                </select>
              </div>
            )}
          </div>

          {movementType === 'correction' && (
            <div>
              <label
                htmlFor="mov-ref-id"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                ID da Movimentação de Referência (opcional)
              </label>
              <input
                id="mov-ref-id"
                type="text"
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                placeholder="Ex: mov_abc123"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              />
            </div>
          )}

          {/* Justificativa */}
          <div>
            <label
              htmlFor="mov-note"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Justificativa / Observação <span className="text-[#EF4444]">*</span>
            </label>
            <textarea
              id="mov-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Descreva o motivo desta movimentação..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          {/* Previsão de Saldo */}
          {selectedProduct && (
            <div
              className={`rounded-lg border p-3.5 flex items-center justify-between gap-4 ${
                isNegativeBlocked
                  ? 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50'
              }`}
            >
              <div className="text-xs space-y-0.5">
                <p className="text-slate-500 dark:text-slate-400">Previsão de Saldo</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                  {currentStock} {selectedProduct.unit || 'un'}
                  <span aria-hidden="true"> → </span>
                  <span className={isNegativeBlocked ? 'text-[#EF4444] font-bold' : 'text-[#10B981] font-bold'}>
                    {predictedStock} {selectedProduct.unit || 'un'}
                  </span>
                  <span className="ml-2 text-slate-500 dark:text-slate-400">
                    ({predictedDelta >= 0 ? `+${predictedDelta}` : predictedDelta})
                  </span>
                </p>
                {selectedProduct.costPrice !== null &&
                  selectedProduct.costPrice !== undefined &&
                  movementType === 'entry' &&
                  unitCostStr.trim() === '' && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Custo atual mantido: {formatBRL(selectedProduct.costPrice)}
                    </p>
                  )}
              </div>

              {isNegativeBlocked && (
                <span className="text-xs font-semibold text-[#EF4444] whitespace-nowrap">
                  Saldo negativo bloqueado
                </span>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isNegativeBlocked || !selectedProduct}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-45 disabled:cursor-not-allowed text-white transition-colors cursor-pointer inline-flex items-center gap-2"
            >
              <i className="fa-solid fa-check text-xs" aria-hidden="true" />
              <span>{isSubmitting ? 'Registrando...' : 'Confirmar Movimentação'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

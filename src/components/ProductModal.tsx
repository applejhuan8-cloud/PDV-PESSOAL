import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Product } from '../types';
import { formatBRL, generateId } from '../utils/formatters';

interface ProductModalProps {
  isOpen: boolean;
  products: Product[];
  initialEditProduct?: Product | null;
  onClose: () => void;
  onSaveProduct: (
    product: Product,
    isEdit: boolean,
    meta?: { priceReason?: string }
  ) => Promise<boolean>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface FormState {
  name: string;
  barcode: string;
  sku: string;
  description: string;
  price: string;
  costPrice: string;
  category: string;
  stock: string;
  minStock: string;
  unit: string;
  active: boolean;
  priceReason: string;
}

const EMPTY_FORM: FormState = {
  name: '',
  barcode: '',
  sku: '',
  description: '',
  price: '',
  costPrice: '',
  category: '',
  stock: '0',
  minStock: '0',
  unit: 'un',
  active: true,
  priceReason: '',
};

function computeLiveFinancials(priceStr: string, costStr: string) {
  const normalizedPrice = priceStr.replace(',', '.').trim();
  const parsedPrice = Number(normalizedPrice);
  const normalizedCost = costStr.replace(',', '.').trim();
  const parsedCost = normalizedCost === '' ? null : Number(normalizedCost);

  if (
    !normalizedPrice ||
    Number.isNaN(parsedPrice) ||
    parsedPrice <= 0 ||
    parsedCost === null ||
    Number.isNaN(parsedCost) ||
    parsedCost < 0
  ) {
    return {
      grossProfitPerUnit: null as number | null,
      marginPercent: null as number | null,
    };
  }

  const saleCents = Math.round(parsedPrice * 100);
  const costCents = Math.round(parsedCost * 100);
  const profitCents = saleCents - costCents;
  const marginPercent =
    saleCents > 0 ? Math.round((profitCents * 10000) / saleCents) / 100 : null;

  return {
    grossProfitPerUnit: profitCents / 100,
    marginPercent,
  };
}

export function ProductModal({
  isOpen,
  products,
  initialEditProduct = null,
  onClose,
  onSaveProduct,
  onDeleteProduct,
  onNotify,
}: ProductModalProps) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOriginal, setEditingOriginal] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; price?: string; stock?: string }>({});
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    setConfirmDeleteId(null);
    setErrors({});
    setFilterQuery('');

    if (initialEditProduct) {
      setEditingId(initialEditProduct.id);
      setEditingOriginal(initialEditProduct);
      setForm({
        name: initialEditProduct.name,
        barcode: initialEditProduct.barcode || '',
        sku: initialEditProduct.sku || '',
        description: initialEditProduct.description || '',
        price: initialEditProduct.price.toFixed(2),
        costPrice:
          initialEditProduct.costPrice !== undefined &&
          initialEditProduct.costPrice !== null
            ? initialEditProduct.costPrice.toFixed(2)
            : '',
        category: initialEditProduct.category,
        stock: String(initialEditProduct.stock),
        minStock: String(initialEditProduct.minStock ?? 0),
        unit: initialEditProduct.unit || 'un',
        active: initialEditProduct.active !== false,
        priceReason: '',
      });
    } else {
      setForm(EMPTY_FORM);
      setEditingId(null);
      setEditingOriginal(null);
    }

    setTimeout(() => {
      nameInputRef.current?.focus();
    }, 40);
  }, [isOpen, initialEditProduct]);

  const liveFinancials = useMemo(
    () => computeLiveFinancials(form.price, form.costPrice),
    [form.price, form.costPrice]
  );

  const hasPriceOrCostChanged = useMemo(() => {
    if (!editingOriginal) return false;
    const normPrice = Number(form.price.replace(',', '.').trim());
    const saleCents = !Number.isNaN(normPrice) ? Math.round(normPrice * 100) : null;
    const origSaleCents =
      editingOriginal.salePriceCents ?? Math.round(editingOriginal.price * 100);

    const normCostStr = form.costPrice.replace(',', '.').trim();
    const costCents =
      normCostStr === ''
        ? null
        : !Number.isNaN(Number(normCostStr))
          ? Math.round(Number(normCostStr) * 100)
          : null;
    const origCostCents =
      editingOriginal.costPriceCents !== undefined
        ? editingOriginal.costPriceCents
        : editingOriginal.costPrice !== undefined && editingOriginal.costPrice !== null
          ? Math.round(editingOriginal.costPrice * 100)
          : null;

    return saleCents !== origSaleCents || costCents !== origCostCents;
  }, [editingOriginal, form.price, form.costPrice]);

  if (!isOpen) return null;

  const handleEdit = (product: Product) => {
    setEditingId(product.id);
    setEditingOriginal(product);
    setConfirmDeleteId(null);
    setErrors({});
    setForm({
      name: product.name,
      barcode: product.barcode || '',
      sku: product.sku || '',
      description: product.description || '',
      price: product.price.toFixed(2),
      costPrice:
        product.costPrice !== undefined && product.costPrice !== null
          ? product.costPrice.toFixed(2)
          : '',
      category: product.category,
      stock: String(product.stock),
      minStock: String(product.minStock ?? 0),
      unit: product.unit || 'un',
      active: product.active !== false,
      priceReason: '',
    });
    nameInputRef.current?.focus();
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingOriginal(null);
    setErrors({});
    setForm(EMPTY_FORM);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const trimmedName = form.name.trim();
    const normalizedPrice = form.price.replace(',', '.').trim();
    const parsedPrice = Number(normalizedPrice);
    const normalizedCost = form.costPrice.replace(',', '.').trim();
    const parsedCost = normalizedCost === '' ? null : Number(normalizedCost);
    const parsedStock = form.stock.trim() === '' ? 0 : Number(form.stock);
    const parsedMinStock = form.minStock.trim() === '' ? 0 : Number(form.minStock);

    const nextErrors: { name?: string; price?: string; stock?: string } = {};

    if (!trimmedName) {
      nextErrors.name = 'Informe o nome do produto.';
    }

    if (!normalizedPrice || Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      nextErrors.price = 'Informe um preço válido maior que zero.';
    }

    if (
      parsedCost !== null &&
      (Number.isNaN(parsedCost) || parsedCost < 0)
    ) {
      onNotify('error', 'Informe um preço de custo válido ou deixe em branco.');
      return;
    }

    if (Number.isNaN(parsedStock) || parsedStock < 0 || !Number.isInteger(parsedStock)) {
      nextErrors.stock = 'Informe um estoque inteiro igual ou maior que zero.';
    }

    if (Number.isNaN(parsedMinStock) || parsedMinStock < 0 || !Number.isInteger(parsedMinStock)) {
      onNotify('error', 'Informe um estoque mínimo inteiro igual ou maior que zero.');
      return;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      onNotify('error', 'Verifique os campos obrigatórios do produto.');
      return;
    }

    const trimmedBarcode = form.barcode.trim();
    if (trimmedBarcode) {
      const duplicate = products.find(
        (p) => p.barcode.trim() === trimmedBarcode && p.id !== editingId
      );
      if (duplicate) {
        onNotify('error', `Código de barras já cadastrado para "${duplicate.name}".`);
        return;
      }
    }

    const trimmedSku = form.sku.trim();
    if (trimmedSku) {
      const duplicateSku = products.find(
        (p) => (p.sku ?? '').trim().toLowerCase() === trimmedSku.toLowerCase() && p.id !== editingId
      );
      if (duplicateSku) {
        onNotify('error', `SKU "${trimmedSku}" já cadastrado para "${duplicateSku.name}".`);
        return;
      }
    }

    const salePriceCents = Math.round(parsedPrice * 100);
    const costPriceCents = parsedCost !== null ? Math.round(parsedCost * 100) : null;

    const productPayload: Product = {
      id: editingId ?? generateId('prod'),
      name: trimmedName,
      barcode: trimmedBarcode,
      sku: trimmedSku,
      description: form.description.trim(),
      price: salePriceCents / 100,
      salePriceCents,
      costPrice: costPriceCents !== null ? costPriceCents / 100 : null,
      costPriceCents,
      category: form.category.trim() || 'Geral',
      stock: parsedStock,
      minStock: parsedMinStock,
      unit: form.unit.trim() || 'un',
      active: form.active,
    };

    setIsSaving(true);
    try {
      const ok = await onSaveProduct(productPayload, Boolean(editingId), {
        priceReason: form.priceReason.trim() || undefined,
      });
      if (ok) {
        setForm(EMPTY_FORM);
        setEditingId(null);
        setEditingOriginal(null);
        setErrors({});
        nameInputRef.current?.focus();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const filteredProducts = products.filter((p) => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.barcode.toLowerCase().includes(q) ||
      (p.sku ?? '').toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[#10B981] shrink-0">
              <i className="fa-solid fa-boxes-stacked text-base" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="product-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                Cadastro de Produtos
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {products.length} {products.length === 1 ? 'produto cadastrado' : 'produtos cadastrados'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de produtos"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Product Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingId ? 'Editar Produto' : 'Novo Produto'}
              </h3>
              <div className="flex items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-[#10B981] focus:ring-[#10B981]"
                  />
                  <span>Produto ativo para venda</span>
                </label>
                {editingId && (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Cancelar edição
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5">
                <label
                  htmlFor="prod-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Nome <span className="text-[#EF4444]">*</span>
                </label>
                <input
                  ref={nameInputRef}
                  id="prod-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, name: e.target.value }));
                    if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                  }}
                  placeholder="Ex: Café Torrado 500g"
                  className={`w-full rounded-lg border px-3 py-2 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 ${
                    errors.name
                      ? 'border-[#EF4444] focus:border-[#EF4444]'
                      : 'border-slate-200 dark:border-slate-700 focus:border-[#10B981]'
                  }`}
                />
                {errors.name && (
                  <p className="mt-1 text-xs text-[#EF4444]">{errors.name}</p>
                )}
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="prod-barcode"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Código de Barras
                </label>
                <input
                  id="prod-barcode"
                  type="text"
                  value={form.barcode}
                  onChange={(e) => setForm((prev) => ({ ...prev, barcode: e.target.value }))}
                  placeholder="Ex: 7891000100101"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="prod-sku"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Código Interno / SKU
                </label>
                <input
                  id="prod-sku"
                  type="text"
                  value={form.sku}
                  onChange={(e) => setForm((prev) => ({ ...prev, sku: e.target.value }))}
                  placeholder="Ex: CAF-500"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="prod-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Categoria
                </label>
                <input
                  id="prod-category"
                  type="text"
                  value={form.category}
                  onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                  placeholder="Ex: Bebidas, Mercearia"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="prod-unit"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Unidade
                </label>
                <input
                  id="prod-unit"
                  type="text"
                  value={form.unit}
                  onChange={(e) => setForm((prev) => ({ ...prev, unit: e.target.value }))}
                  placeholder="un, kg, pct"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="prod-cost-price"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Custo (R$)
                </label>
                <input
                  id="prod-cost-price"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.costPrice}
                  onChange={(e) => setForm((prev) => ({ ...prev, costPrice: e.target.value }))}
                  placeholder="Opcional"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="prod-price"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Preço Venda (R$) <span className="text-[#EF4444]">*</span>
                </label>
                <input
                  id="prod-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.price}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, price: e.target.value }));
                    if (errors.price) setErrors((prev) => ({ ...prev, price: undefined }));
                  }}
                  placeholder="0,00"
                  className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 ${
                    errors.price
                      ? 'border-[#EF4444] focus:border-[#EF4444]'
                      : 'border-slate-200 dark:border-slate-700 focus:border-[#10B981]'
                  }`}
                />
                {errors.price && (
                  <p className="mt-1 text-xs text-[#EF4444]">{errors.price}</p>
                )}
              </div>

              <div className="sm:col-span-3 grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="prod-stock"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {editingId ? 'Estoque' : 'Est. Inicial'}
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    min="0"
                    step="1"
                    value={form.stock}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, stock: e.target.value }));
                      if (errors.stock) setErrors((prev) => ({ ...prev, stock: undefined }));
                    }}
                    className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 ${
                      errors.stock
                        ? 'border-[#EF4444] focus:border-[#EF4444]'
                        : 'border-slate-200 dark:border-slate-700 focus:border-[#10B981]'
                    }`}
                  />
                  {errors.stock && (
                    <p className="mt-1 text-xs text-[#EF4444]">{errors.stock}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="prod-min-stock"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Est. Mínimo
                  </label>
                  <input
                    id="prod-min-stock"
                    type="number"
                    min="0"
                    step="1"
                    value={form.minStock}
                    onChange={(e) => setForm((prev) => ({ ...prev, minStock: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                  />
                </div>
              </div>

              <div className="sm:col-span-8">
                <label
                  htmlFor="prod-description"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Descrição (opcional)
                </label>
                <input
                  id="prod-description"
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Detalhes do produto, fornecedor ou observação interna..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                />
              </div>

              <div className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Margem / Lucro Bruto
                  </p>
                  {liveFinancials.marginPercent !== null &&
                  liveFinancials.grossProfitPerUnit !== null ? (
                    <p
                      className={`text-sm font-semibold tabular-nums ${
                        liveFinancials.grossProfitPerUnit < 0
                          ? 'text-[#EF4444]'
                          : 'text-[#10B981]'
                      }`}
                    >
                      {liveFinancials.marginPercent.toFixed(2)}% ({formatBRL(liveFinancials.grossProfitPerUnit)}/un.)
                    </p>
                  ) : (
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      Informe custo e preço para calcular
                    </p>
                  )}
                </div>
              </div>

              {editingId && hasPriceOrCostChanged && (
                <div className="sm:col-span-12">
                  <label
                    htmlFor="prod-price-reason"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Motivo da alteração de preço/custo (registrado no histórico)
                  </label>
                  <input
                    id="prod-price-reason"
                    type="text"
                    value={form.priceReason}
                    onChange={(e) => setForm((prev) => ({ ...prev, priceReason: e.target.value }))}
                    placeholder="Ex: Reajuste de fornecedor ou campanha promocional"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              )}

              <div className="sm:col-span-12 flex items-center justify-end gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full sm:w-auto px-5 py-2 text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-2"
                >
                  <i
                    className={`fa-solid ${editingId ? 'fa-check' : 'fa-plus'} text-xs`}
                    aria-hidden="true"
                  />
                  <span>
                    {isSaving
                      ? 'Salvando...'
                      : editingId
                        ? 'Salvar Alterações'
                        : 'Cadastrar Produto'}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* Product List */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Lista de Produtos
              </h3>
              <div className="relative w-full sm:w-72">
                <i
                  className="fa-solid fa-magnifying-glass text-xs text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Filtrar por nome, SKU ou barras..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none"
                />
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhum produto encontrado.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3.5">Produto</th>
                      <th className="py-2.5 px-3.5">SKU / Barras</th>
                      <th className="py-2.5 px-3.5">Categoria</th>
                      <th className="py-2.5 px-3.5 text-right">Custo</th>
                      <th className="py-2.5 px-3.5 text-right">Venda</th>
                      <th className="py-2.5 px-3.5 text-right">Margem</th>
                      <th className="py-2.5 px-3.5 text-right">Estoque</th>
                      <th className="py-2.5 px-3.5">Status</th>
                      <th className="py-2.5 px-3.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredProducts.map((product) => {
                      const isInactive = product.active === false;
                      const isLow =
                        product.stock > 0 &&
                        (product.minStock ?? 0) > 0 &&
                        product.stock <= (product.minStock ?? 0);

                      return (
                        <tr
                          key={product.id}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                            editingId === product.id ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : ''
                          } ${isInactive ? 'opacity-65' : ''}`}
                        >
                          <td className="py-2.5 px-3.5 font-medium text-slate-900 dark:text-slate-100">
                            {product.name}
                          </td>
                          <td className="py-2.5 px-3.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                            <div>{product.sku || '—'}</div>
                            {product.barcode && (
                              <div className="text-[11px] text-slate-400">{product.barcode}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-600 dark:text-slate-300">
                            {product.category}
                          </td>
                          <td className="py-2.5 px-3.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                            {product.costPrice !== null && product.costPrice !== undefined
                              ? formatBRL(product.costPrice)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3.5 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                            {formatBRL(product.price)}
                          </td>
                          <td className="py-2.5 px-3.5 text-right tabular-nums text-xs text-slate-600 dark:text-slate-300">
                            {product.profitMarginPercent !== null &&
                            product.profitMarginPercent !== undefined
                              ? `${product.profitMarginPercent.toFixed(1)}%`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3.5 text-right tabular-nums">
                            <span
                              className={
                                product.stock === 0
                                  ? 'text-[#EF4444] font-semibold'
                                  : isLow
                                    ? 'text-amber-600 dark:text-amber-400 font-medium'
                                    : 'text-slate-700 dark:text-slate-300'
                              }
                            >
                              {product.stock === 0
                                ? 'Esgotado (0)'
                                : `${product.stock} ${product.unit || 'un'}`}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 text-xs">
                            <span
                              className={
                                isInactive
                                  ? 'text-slate-500 dark:text-slate-400 font-medium'
                                  : 'text-[#10B981] font-medium'
                              }
                            >
                              {isInactive ? 'Inativo' : 'Ativo'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                            {confirmDeleteId === product.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteProduct(product.id);
                                    setConfirmDeleteId(null);
                                    if (editingId === product.id) {
                                      handleCancelEdit();
                                    }
                                  }}
                                  className="px-2 py-1 text-xs font-semibold rounded bg-[#EF4444] text-white hover:bg-red-600 transition-colors cursor-pointer"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleEdit(product)}
                                  title="Editar produto"
                                  aria-label={`Editar ${product.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <i className="fa-solid fa-pen-to-square text-xs" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(product.id)}
                                  title="Inativar ou remover produto"
                                  aria-label={`Remover ${product.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-[#EF4444] dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                                >
                                  <i className="fa-solid fa-ban text-xs" aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import { Operator, Product } from '../types';
import { formatBRL, generateId } from '../utils/formatters';

interface ProductModalProps {
  isOpen: boolean;
  products: Product[];
  initialEditProduct?: Product | null;
  activeOperator?: Operator | null;
  onClose: () => void;
  onSaveProduct: (
    product: Product,
    isEdit: boolean,
    meta?: {
      priceReason?: string;
      kitComponents?: { componentProductId: string; qty: number }[];
    }
  ) => Promise<boolean>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface KitComponentRow {
  componentProductId: string;
  qty: string;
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
  isKit: boolean;
  trackBatches: boolean;
  imageDataUrl: string | null;
  comboValidFrom: string;
  comboValidTo: string;
  kitComponents: KitComponentRow[];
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
  isKit: false,
  trackBatches: false,
  imageDataUrl: null,
  comboValidFrom: '',
  comboValidTo: '',
  kitComponents: [],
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
  activeOperator = null,
  onClose,
  onSaveProduct,
  onDeleteProduct,
  onNotify,
}: ProductModalProps) {
  const canViewCostsMargins = activeOperator ? activeOperator.canViewCostsMargins : true;
  const canChangePrices = activeOperator ? activeOperator.canChangePrices : true;
  const canManageProducts = activeOperator ? activeOperator.canManageProducts : true;

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOriginal, setEditingOriginal] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isGeneratingCode, setIsGeneratingCode] = useState(false);
  const [newKitCompId, setNewKitCompId] = useState('');
  const [newKitCompQty, setNewKitCompQty] = useState('1');
  const [errors, setErrors] = useState<{ name?: string; price?: string; stock?: string }>({});
  const nameInputRef = useRef<HTMLInputElement>(null);

  const populateFormFromProduct = (prod: Product) => {
    setEditingId(prod.id);
    setEditingOriginal(prod);
    setConfirmDeleteId(null);
    setErrors({});
    setForm({
      name: prod.name,
      barcode: prod.barcode || '',
      sku: prod.sku || '',
      description: prod.description || '',
      price: prod.price.toFixed(2),
      costPrice:
        prod.costPrice !== undefined && prod.costPrice !== null
          ? prod.costPrice.toFixed(2)
          : '',
      category: prod.category,
      stock: String(prod.stock),
      minStock: String(prod.minStock ?? 0),
      unit: prod.unit || 'un',
      active: prod.active !== false,
      isKit: Boolean(prod.isKit),
      trackBatches: Boolean(prod.trackBatches),
      imageDataUrl: prod.imageDataUrl ?? null,
      comboValidFrom: prod.comboValidFrom ? prod.comboValidFrom.slice(0, 10) : '',
      comboValidTo: prod.comboValidTo ? prod.comboValidTo.slice(0, 10) : '',
      kitComponents: (prod.kitComponents ?? []).map((kc) => ({
        componentProductId: kc.componentProductId,
        qty: String(kc.qty),
      })),
      priceReason: '',
    });
  };

  useEffect(() => {
    if (!isOpen) return;

    setConfirmDeleteId(null);
    setErrors({});
    setFilterQuery('');
    setNewKitCompId('');
    setNewKitCompQty('1');

    if (initialEditProduct) {
      populateFormFromProduct(initialEditProduct);
    } else {
      setForm(EMPTY_FORM);
      setEditingId(null);
      setEditingOriginal(null);
    }

    setTimeout(() => {
      nameInputRef.current?.focus();
    }, 40);
  }, [isOpen, initialEditProduct]);

  const simpleAvailableProducts = useMemo(
    () =>
      products.filter(
        (p) => !p.isKit && p.active !== false && p.id !== editingId
      ),
    [products, editingId]
  );

  const kitStats = useMemo(() => {
    if (!form.isKit || form.kitComponents.length === 0) {
      return { virtualStock: 0, totalCost: null as number | null, totalSeparatePrice: 0 };
    }
    let minUnits = Infinity;
    let costSum = 0;
    let allCosted = true;
    let sepPriceSum = 0;

    for (const row of form.kitComponents) {
      const comp = products.find((p) => p.id === row.componentProductId);
      const q = Math.max(1, Math.floor(Number(row.qty) || 1));
      if (!comp) continue;
      minUnits = Math.min(minUnits, Math.floor(comp.stock / q));
      sepPriceSum += comp.price * q;
      if (comp.costPrice !== null && comp.costPrice !== undefined) {
        costSum += comp.costPrice * q;
      } else {
        allCosted = false;
      }
    }

    return {
      virtualStock: minUnits === Infinity ? 0 : Math.max(0, minUnits),
      totalCost: allCosted ? Math.round(costSum * 100) / 100 : null,
      totalSeparatePrice: Math.round(sepPriceSum * 100) / 100,
    };
  }, [form.isKit, form.kitComponents, products]);

  const effectiveCostStr =
    form.isKit && kitStats.totalCost !== null ? kitStats.totalCost.toFixed(2) : form.costPrice;

  const liveFinancials = useMemo(
    () => computeLiveFinancials(form.price, effectiveCostStr),
    [form.price, effectiveCostStr]
  );

  const hasPriceOrCostChanged = useMemo(() => {
    if (!editingOriginal) return false;
    const normPrice = Number(form.price.replace(',', '.').trim());
    const saleCents = !Number.isNaN(normPrice) ? Math.round(normPrice * 100) : null;
    const origSaleCents =
      editingOriginal.salePriceCents ?? Math.round(editingOriginal.price * 100);

    const normCostStr = effectiveCostStr.replace(',', '.').trim();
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
  }, [editingOriginal, form.price, effectiveCostStr]);

  if (!isOpen) return null;

  const handleEdit = (product: Product) => {
    populateFormFromProduct(product);
    nameInputRef.current?.focus();
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingOriginal(null);
    setErrors({});
    setForm(EMPTY_FORM);
  };

  const handleGenerateBarcode = async () => {
    if (isGeneratingCode) return;
    setIsGeneratingCode(true);
    try {
      const res = await api.generateBarcode();
      setForm((prev) => ({
        ...prev,
        barcode: res.barcode,
        sku: prev.sku.trim() ? prev.sku : res.suggestedSku,
      }));
      onNotify('success', `Código EAN-13 interno gerado: ${res.barcode}`);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao gerar código de barras.';
      onNotify('error', msg);
    } finally {
      setIsGeneratingCode(false);
    }
  };

  const handleAddKitComponent = () => {
    if (!newKitCompId) {
      onNotify('error', 'Selecione um produto componente.');
      return;
    }
    const q = Number(newKitCompQty);
    if (!Number.isInteger(q) || q <= 0) {
      onNotify('error', 'Quantidade do componente deve ser inteira maior que zero.');
      return;
    }
    if (form.kitComponents.some((k) => k.componentProductId === newKitCompId)) {
      setForm((prev) => ({
        ...prev,
        kitComponents: prev.kitComponents.map((k) =>
          k.componentProductId === newKitCompId
            ? { ...k, qty: String(Number(k.qty) + q) }
            : k
        ),
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        kitComponents: [...prev.kitComponents, { componentProductId: newKitCompId, qty: String(q) }],
      }));
    }
    setNewKitCompId('');
    setNewKitCompQty('1');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const trimmedName = form.name.trim();
    const normalizedPrice = form.price.replace(',', '.').trim();
    const parsedPrice = Number(normalizedPrice);
    const normalizedCost = effectiveCostStr.replace(',', '.').trim();
    const parsedCost = normalizedCost === '' ? null : Number(normalizedCost);
    const parsedStock = form.isKit
      ? kitStats.virtualStock
      : form.stock.trim() === ''
        ? 0
        : Number(form.stock);
    const parsedMinStock = form.minStock.trim() === '' ? 0 : Number(form.minStock);

    const nextErrors: { name?: string; price?: string; stock?: string } = {};

    if (!trimmedName) {
      nextErrors.name = 'Informe o nome do produto.';
    }

    if (!normalizedPrice || Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      nextErrors.price = 'Informe um preço válido maior que zero.';
    }

    if (parsedCost !== null && (Number.isNaN(parsedCost) || parsedCost < 0)) {
      onNotify('error', 'Informe um preço de custo válido ou deixe em branco.');
      return;
    }

    if (
      !form.isKit &&
      (Number.isNaN(parsedStock) || parsedStock < 0 || !Number.isInteger(parsedStock))
    ) {
      nextErrors.stock = 'Informe um estoque inteiro igual ou maior que zero.';
    }

    if (Number.isNaN(parsedMinStock) || parsedMinStock < 0 || !Number.isInteger(parsedMinStock)) {
      onNotify('error', 'Informe um estoque mínimo inteiro igual ou maior que zero.');
      return;
    }

    if (form.isKit && form.kitComponents.length === 0) {
      onNotify('error', 'Adicione ao menos um produto componente para o Kit/Combo.');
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
    const normalizedKitComponents = form.isKit
      ? form.kitComponents.map((k) => ({
          componentProductId: k.componentProductId,
          qty: Math.max(1, Math.floor(Number(k.qty) || 1)),
        }))
      : [];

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
      isKit: form.isKit,
      trackBatches: form.isKit ? false : form.trackBatches,
      imageDataUrl: form.imageDataUrl || null,
      comboValidFrom: form.isKit && form.comboValidFrom ? form.comboValidFrom : null,
      comboValidTo: form.isKit && form.comboValidTo ? form.comboValidTo : null,
    };

    setIsSaving(true);
    try {
      const ok = await onSaveProduct(productPayload, Boolean(editingId), {
        priceReason: form.priceReason.trim() || undefined,
        kitComponents: normalizedKitComponents,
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
                Cadastro de Produtos e Kits
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {products.length}{' '}
                {products.length === 1 ? 'produto cadastrado' : 'produtos cadastrados'}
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
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingId ? 'Editar Produto' : 'Novo Produto'}
              </h3>
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.isKit}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        isKit: e.target.checked,
                        trackBatches: e.target.checked ? false : prev.trackBatches,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-[#10B981] focus:ring-[#10B981]"
                  />
                  <span>Kit / Combo</span>
                </label>

                {!form.isKit && (
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.trackBatches}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, trackBatches: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-[#10B981] focus:ring-[#10B981]"
                    />
                    <span>Controlar Lotes/Validade</span>
                  </label>
                )}

                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-[#10B981] focus:ring-[#10B981]"
                  />
                  <span>Ativo para venda</span>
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
                  placeholder={form.isKit ? 'Ex: Combo Café + Biscoito' : 'Ex: Café Torrado 500g'}
                  className={`w-full rounded-lg border px-3 py-2 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 ${
                    errors.name
                      ? 'border-[#EF4444] focus:border-[#EF4444]'
                      : 'border-slate-200 dark:border-slate-700 focus:border-[#10B981]'
                  }`}
                />
                {errors.name && <p className="mt-1 text-xs text-[#EF4444]">{errors.name}</p>}
              </div>

              <div className="sm:col-span-4">
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="prod-barcode"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Código de Barras
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateBarcode}
                    disabled={isGeneratingCode}
                    className="text-[11px] font-semibold text-[#10B981] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {isGeneratingCode ? 'Gerando...' : 'Gerar EAN-13'}
                  </button>
                </div>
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
                  placeholder="Ex: Bebidas, Combos"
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
                  placeholder="un, kit, pct"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/30"
                />
              </div>

              {canViewCostsMargins && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="prod-cost-price"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {form.isKit ? 'Custo (Calc.)' : 'Custo (R$)'}
                  </label>
                  <input
                    id="prod-cost-price"
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={(form.isKit && kitStats.totalCost !== null) || !canChangePrices}
                    value={effectiveCostStr}
                    onChange={(e) => setForm((prev) => ({ ...prev, costPrice: e.target.value }))}
                    placeholder="Opcional"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none disabled:opacity-60"
                  />
                </div>
              )}

              <div className={canViewCostsMargins ? 'sm:col-span-2' : 'sm:col-span-4'}>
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
                  disabled={!canChangePrices}
                  value={form.price}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, price: e.target.value }));
                    if (errors.price) setErrors((prev) => ({ ...prev, price: undefined }));
                  }}
                  placeholder="0,00"
                  className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#10B981]/30 disabled:opacity-60 ${
                    errors.price
                      ? 'border-[#EF4444] focus:border-[#EF4444]'
                      : 'border-slate-200 dark:border-slate-700 focus:border-[#10B981]'
                  }`}
                />
                {errors.price && <p className="mt-1 text-xs text-[#EF4444]">{errors.price}</p>}
              </div>

              <div className="sm:col-span-3 grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="prod-stock"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {form.isKit ? 'Est. Virtual' : editingId ? 'Estoque' : 'Est. Inicial'}
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    min="0"
                    step="1"
                    disabled={form.isKit}
                    value={form.isKit ? String(kitStats.virtualStock) : form.stock}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, stock: e.target.value }));
                      if (errors.stock) setErrors((prev) => ({ ...prev, stock: undefined }));
                    }}
                    className={`w-full rounded-lg border px-3 py-2 text-sm tabular-nums bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none disabled:opacity-60 ${
                      errors.stock
                        ? 'border-[#EF4444] focus:border-[#EF4444]'
                        : 'border-slate-200 dark:border-slate-700 focus:border-[#10B981]'
                    }`}
                  />
                  {errors.stock && <p className="mt-1 text-xs text-[#EF4444]">{errors.stock}</p>}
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
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>

              {/* Kit Component Builder */}
              {form.isKit && (
                <div className="sm:col-span-12 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Composição do Kit / Combo
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        O estoque do kit é calculado automaticamente pelos componentes e baixado de cada item na venda.
                      </p>
                    </div>
                    {kitStats.totalSeparatePrice > 0 && (
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                        Soma avulsa: {formatBRL(kitStats.totalSeparatePrice)} · Disponível: {kitStats.virtualStock} kit(s)
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={newKitCompId}
                      onChange={(e) => setNewKitCompId(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Selecionar produto componente...</option>
                      {simpleAvailableProducts.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.name} (Est: {sp.stock} · {formatBRL(sp.price)})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={newKitCompQty}
                      onChange={(e) => setNewKitCompQty(e.target.value)}
                      className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
                      placeholder="Qtd"
                    />
                    <button
                      type="button"
                      onClick={handleAddKitComponent}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 cursor-pointer whitespace-nowrap"
                    >
                      + Adicionar Item
                    </button>
                  </div>

                  {form.kitComponents.length > 0 && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                      {form.kitComponents.map((row) => {
                        const comp = products.find((p) => p.id === row.componentProductId);
                        return (
                          <div
                            key={row.componentProductId}
                            className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-medium text-slate-900 dark:text-slate-100">
                                {comp?.name ?? row.componentProductId}
                              </span>
                              {comp && (
                                <span className="text-slate-500 dark:text-slate-400 ml-2">
                                  (Estoque: {comp.stock} {comp.unit || 'un'})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-slate-500">Qtd por kit:</span>
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={row.qty}
                                onChange={(e) =>
                                  setForm((prev) => ({
                                    ...prev,
                                    kitComponents: prev.kitComponents.map((k) =>
                                      k.componentProductId === row.componentProductId
                                        ? { ...k, qty: e.target.value }
                                        : k
                                    ),
                                  }))
                                }
                                className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-center tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    kitComponents: prev.kitComponents.filter(
                                      (k) => k.componentProductId !== row.componentProductId
                                    ),
                                  }))
                                }
                                className="text-[#EF4444] hover:underline cursor-pointer px-1"
                              >
                                Remover
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Combo válido a partir de (opcional)
                      </label>
                      <input
                        type="date"
                        value={form.comboValidFrom}
                        onChange={(e) => setForm((prev) => ({ ...prev, comboValidFrom: e.target.value }))}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Combo válido até (opcional)
                      </label>
                      <input
                        type="date"
                        value={form.comboValidTo}
                        onChange={(e) => setForm((prev) => ({ ...prev, comboValidTo: e.target.value }))}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  {editingOriginal?.comboExpired && (
                    <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-[#EF4444]">
                      Este combo encontra-se com vigência expirada e está bloqueado para novas vendas no PDV.
                    </div>
                  )}
                </div>
              )}

              <div className={canViewCostsMargins ? 'sm:col-span-8' : 'sm:col-span-12'}>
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
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              {canViewCostsMargins && (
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
                        {liveFinancials.marginPercent.toFixed(2)}% (
                        {formatBRL(liveFinancials.grossProfitPerUnit)}/un.)
                      </p>
                    ) : (
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        Informe custo e preço para calcular
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="sm:col-span-12 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {form.imageDataUrl ? (
                    <img
                      src={form.imageDataUrl}
                      alt={form.name || 'Prévia do produto'}
                      className="h-12 w-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-400">
                      <i className="fa-regular fa-image" aria-hidden="true" />
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Foto do Produto (PNG, JPG ou WEBP até 300KB)
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Exibida na grade do PDV e no catálogo.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#10B981] cursor-pointer">
                    <span>{form.imageDataUrl ? 'Alterar Imagem' : 'Selecionar Imagem'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 300 * 1024) {
                          onNotify('error', 'Imagem excede o limite de 300KB.');
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') {
                            setForm((prev) => ({ ...prev, imageDataUrl: reader.result as string }));
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  {form.imageDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, imageDataUrl: null }))}
                      className="px-2.5 py-1.5 text-xs text-[#EF4444] rounded-lg border border-red-200 dark:border-red-900/50 cursor-pointer"
                    >
                      Remover
                    </button>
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
                  disabled={isSaving || !canManageProducts}
                  title={!canManageProducts ? 'Sem permissão para gerenciar produtos' : undefined}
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
                      {canViewCostsMargins && <th className="py-2.5 px-3.5 text-right">Custo</th>}
                      <th className="py-2.5 px-3.5 text-right">Venda</th>
                      {canViewCostsMargins && <th className="py-2.5 px-3.5 text-right">Margem</th>}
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
                            <div className="flex items-center gap-2.5">
                              {product.imageDataUrl && (
                                <img
                                  src={product.imageDataUrl}
                                  alt={product.name}
                                  className="h-8 w-8 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                />
                              )}
                              <div>
                                <div>{product.name}</div>
                                {(product.isKit || product.trackBatches || product.comboExpired) && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {product.isKit ? 'Kit / Combo' : ''}
                                    {product.comboExpired ? ' · Expirado' : ''}
                                    {product.trackBatches ? 'Lotes e Validade' : ''}
                                  </div>
                                )}
                              </div>
                            </div>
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
                          {canViewCostsMargins && (
                            <td className="py-2.5 px-3.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                              {product.costPrice !== null && product.costPrice !== undefined
                                ? formatBRL(product.costPrice)
                                : '—'}
                            </td>
                          )}
                          <td className="py-2.5 px-3.5 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                            {formatBRL(product.price)}
                          </td>
                          {canViewCostsMargins && (
                            <td className="py-2.5 px-3.5 text-right tabular-nums text-xs text-slate-600 dark:text-slate-300">
                              {product.profitMarginPercent !== null &&
                              product.profitMarginPercent !== undefined
                                ? `${product.profitMarginPercent.toFixed(1)}%`
                                : '—'}
                            </td>
                          )}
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
                                  disabled={!canManageProducts}
                                  onClick={() => setConfirmDeleteId(product.id)}
                                  title="Inativar produto"
                                  aria-label={`Remover ${product.name}`}
                                  className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-[#EF4444] dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer disabled:opacity-40"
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

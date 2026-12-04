import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import { Operator, Product, ProgressiveTier, Promotion, PromoType } from '../types';
import { formatBRL } from '../utils/formatters';

interface PromotionsPanelProps {
  products: Product[];
  activeOperator?: Operator | null;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const PROMO_TYPE_LABELS: Record<string, string> = {
  percent: 'Desconto Percentual (%)',
  fixed: 'Desconto Fixo (R$)',
  promotional_price: 'Preço Promocional (R$)',
  buy_x_get_y: 'Leve X Pague Y',
  progressive_qty: 'Desconto Progressivo por Quantidade',
};

const WEEKDAYS = [
  { day: 1, label: 'Seg' },
  { day: 2, label: 'Ter' },
  { day: 3, label: 'Qua' },
  { day: 4, label: 'Qui' },
  { day: 5, label: 'Sex' },
  { day: 6, label: 'Sáb' },
  { day: 0, label: 'Dom' },
];

export function PromotionsPanel({ products, activeOperator = null, onNotify }: PromotionsPanelProps) {
  const canManagePromotions = activeOperator ? activeOperator.canManagePromotions : true;
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [promoType, setPromoType] = useState<PromoType>('percent');
  const [scope, setScope] = useState<'product' | 'category' | 'all'>('product');
  const [productId, setProductId] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [discountPercent, setDiscountPercent] = useState('10');
  const [discountReais, setDiscountReais] = useState('5.00');
  const [promoPriceReais, setPromoPriceReais] = useState('9.90');
  const [buyQty, setBuyQty] = useState('3');
  const [getQty, setGetQty] = useState('2');
  const [tiers, setTiers] = useState<ProgressiveTier[]>([
    { minQty: 3, discountPercent: 5 },
    { minQty: 6, discountPercent: 10 },
  ]);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [priority, setPriority] = useState('10');
  const [combinable, setCombinable] = useState(false);
  const [incompatibleGroup, setIncompatibleGroup] = useState('');
  const [validDays, setValidDays] = useState<number[]>([]);
  const [validStartTime, setValidStartTime] = useState('');
  const [validEndTime, setValidEndTime] = useState('');
  const [minQty, setMinQty] = useState('');
  const [minOrderReais, setMinOrderReais] = useState('');
  const [limitPerCustomer, setLimitPerCustomer] = useState('');
  const [allowManualCombine, setAllowManualCombine] = useState(true);
  const [status, setStatus] = useState<'active' | 'paused' | 'ended'>('active');
  const [active, setActive] = useState(true);

  const categories = useMemo(
    () =>
      Array.from(new Set(products.map((p) => p.category.trim()).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      ),
    [products]
  );

  const loadPromotions = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await api.fetchPromotions(false);
      setPromotions(list);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao carregar promoções.');
    } finally {
      setIsLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadPromotions();
  }, [loadPromotions]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setPromoType('percent');
    setScope('product');
    setProductId('');
    setCategoryName('');
    setDiscountPercent('10');
    setDiscountReais('5.00');
    setPromoPriceReais('9.90');
    setBuyQty('3');
    setGetQty('2');
    setTiers([
      { minQty: 3, discountPercent: 5 },
      { minQty: 6, discountPercent: 10 },
    ]);
    setStartsAt('');
    setEndsAt('');
    setUsageLimit('');
    setPriority('10');
    setCombinable(false);
    setIncompatibleGroup('');
    setValidDays([]);
    setValidStartTime('');
    setValidEndTime('');
    setMinQty('');
    setMinOrderReais('');
    setLimitPerCustomer('');
    setAllowManualCombine(true);
    setStatus('active');
    setActive(true);
  };

  const handleEdit = (promo: Promotion) => {
    setEditingId(promo.id);
    setName(promo.name);
    setDescription(promo.description || '');
    setPromoType((promo.promoType as PromoType) || 'percent');
    setScope((promo.scope as 'product' | 'category' | 'all') || 'product');
    setProductId(promo.productId || '');
    setCategoryName(promo.categoryName || '');
    setDiscountPercent(promo.discountPercent !== null ? String(promo.discountPercent) : '10');
    setDiscountReais(
      promo.discountCents !== null ? (promo.discountCents / 100).toFixed(2) : '5.00'
    );
    setPromoPriceReais(
      promo.promotionalPriceCents !== null
        ? (promo.promotionalPriceCents / 100).toFixed(2)
        : '9.90'
    );
    setBuyQty(promo.buyQty !== null ? String(promo.buyQty) : '3');
    setGetQty(promo.getQty !== null ? String(promo.getQty) : '2');
    setTiers(
      promo.progressiveTiers.length > 0
        ? promo.progressiveTiers
        : [{ minQty: 3, discountPercent: 5 }]
    );
    setStartsAt(promo.startsAt ? promo.startsAt.slice(0, 10) : '');
    setEndsAt(promo.endsAt ? promo.endsAt.slice(0, 10) : '');
    setUsageLimit(promo.usageLimit !== null ? String(promo.usageLimit) : '');
    setPriority(String(promo.priority));
    setCombinable(promo.combinable);
    setIncompatibleGroup(promo.incompatibleGroup || '');
    setValidDays(Array.isArray(promo.validDays) ? promo.validDays : []);
    setValidStartTime(promo.validStartTime || '');
    setValidEndTime(promo.validEndTime || '');
    setMinQty(promo.minQty ? String(promo.minQty) : '');
    setMinOrderReais(promo.minOrderCents ? (promo.minOrderCents / 100).toFixed(2) : '');
    setLimitPerCustomer(promo.limitPerCustomer ? String(promo.limitPerCustomer) : '');
    setAllowManualCombine(promo.allowManualCombine !== false);
    setStatus((promo.status as 'active' | 'paused' | 'ended') || (promo.active ? 'active' : 'paused'));
    setActive(promo.active);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!name.trim()) {
      onNotify('error', 'Informe o nome da promoção.');
      return;
    }
    if (scope === 'product' && !productId) {
      onNotify('error', 'Selecione o produto alvo da promoção.');
      return;
    }
    if (scope === 'category' && !categoryName.trim()) {
      onNotify('error', 'Selecione a categoria alvo da promoção.');
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      promoType,
      scope,
      productId: scope === 'product' ? productId : null,
      categoryName: scope === 'category' ? categoryName : null,
      discountPercent: promoType === 'percent' ? Number(discountPercent.replace(',', '.')) : null,
      discountCents:
        promoType === 'fixed'
          ? Math.round(Number(discountReais.replace(',', '.')) * 100)
          : null,
      promotionalPriceCents:
        promoType === 'promotional_price'
          ? Math.round(Number(promoPriceReais.replace(',', '.')) * 100)
          : null,
      buyQty: promoType === 'buy_x_get_y' ? Math.max(1, Math.round(Number(buyQty))) : null,
      getQty: promoType === 'buy_x_get_y' ? Math.max(1, Math.round(Number(getQty))) : null,
      progressiveTiers: promoType === 'progressive_qty' ? tiers : null,
      startsAt: startsAt ? `${startsAt}T00:00:00.000Z` : null,
      endsAt: endsAt ? `${endsAt}T23:59:59.999Z` : null,
      usageLimit: usageLimit.trim() ? Math.max(1, Math.round(Number(usageLimit))) : null,
      priority: Math.max(1, Math.round(Number(priority) || 10)),
      combinable,
      incompatibleGroup: incompatibleGroup.trim() || null,
      validDays: validDays.length > 0 ? validDays : null,
      validStartTime: validStartTime.trim() || null,
      validEndTime: validEndTime.trim() || null,
      minQty: minQty.trim() ? Math.max(1, Math.round(Number(minQty))) : null,
      minOrderCents: minOrderReais.trim()
        ? Math.max(1, Math.round(Number(minOrderReais.replace(',', '.')) * 100))
        : null,
      limitPerCustomer: limitPerCustomer.trim()
        ? Math.max(1, Math.round(Number(limitPerCustomer)))
        : null,
      allowManualCombine,
      status,
      active: status === 'active' ? active : false,
    };

    setIsSubmitting(true);
    try {
      if (editingId) {
        await api.updatePromotion(editingId, payload);
        onNotify('success', 'Promoção atualizada com sucesso.');
      } else {
        await api.createPromotion(payload);
        onNotify('success', 'Promoção cadastrada com sucesso.');
      }
      resetForm();
      await loadPromotions();
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao salvar promoção.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (promo: Promotion) => {
    try {
      await api.updatePromotion(promo.id, { active: !promo.active });
      await loadPromotions();
      onNotify('info', `Promoção "${promo.name}" ${!promo.active ? 'ativada' : 'pausada'}.`);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao alterar promoção.');
    }
  };

  return (
    <div className="p-5 space-y-6">
      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Editar Regra Promocional' : 'Nova Promoção ou Campanha'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aplicação automática no PDV conforme prioridade, vigência e regra de combinação.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
            >
              Cancelar edição
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nome da Campanha
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Leve 3 Pague 2 Bebidas"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Tipo de Promoção
            </label>
            <select
              value={promoType}
              onChange={(e) => setPromoType(e.target.value as PromoType)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              {Object.entries(PROMO_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Abrangência
            </label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'product' | 'category' | 'all')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="product">Produto específico</option>
              <option value="category">Categoria</option>
              <option value="all">Todo o catálogo</option>
            </select>
          </div>

          {scope === 'product' && (
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Produto
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="">Selecione um produto...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatBRL(p.price)})
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope === 'category' && (
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Categoria
              </label>
              <select
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="">Selecione uma categoria...</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          {promoType === 'percent' && (
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Desconto (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="0.1"
                max="100"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          )}

          {promoType === 'fixed' && (
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Desconto por unidade (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={discountReais}
                onChange={(e) => setDiscountReais(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          )}

          {promoType === 'promotional_price' && (
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Preço Promocional (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={promoPriceReais}
                onChange={(e) => setPromoPriceReais(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          )}

          {promoType === 'buy_x_get_y' && (
            <>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Leve (Qtd)
                </label>
                <input
                  type="number"
                  min="2"
                  value={buyQty}
                  onChange={(e) => setBuyQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pague (Qtd)
                </label>
                <input
                  type="number"
                  min="1"
                  value={getQty}
                  onChange={(e) => setGetQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </>
          )}

          {promoType === 'progressive_qty' && (
            <div className="sm:col-span-12 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Faixas de Desconto Progressivo
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setTiers((prev) => [...prev, { minQty: 10, discountPercent: 15 }])
                  }
                  className="text-xs font-semibold text-[#10B981] hover:underline cursor-pointer"
                >
                  + Adicionar Faixa
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {tiers.map((t, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs"
                  >
                    <span>A partir de</span>
                    <input
                      type="number"
                      min="1"
                      value={t.minQty}
                      onChange={(e) =>
                        setTiers((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, minQty: Number(e.target.value) || 1 } : x
                          )
                        )
                      }
                      className="w-14 rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-center tabular-nums"
                    />
                    <span>un →</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      max="100"
                      value={t.discountPercent}
                      onChange={(e) =>
                        setTiers((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, discountPercent: Number(e.target.value) || 0 }
                              : x
                          )
                        )
                      }
                      className="w-14 rounded border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-center tabular-nums"
                    />
                    <span>%</span>
                    {tiers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setTiers((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#EF4444] ml-1 cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Início
            </label>
            <input
              type="date"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Fim
            </label>
            <input
              type="date"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Limite de Usos
            </label>
            <input
              type="number"
              min="1"
              value={usageLimit}
              onChange={(e) => setUsageLimit(e.target.value)}
              placeholder="Ilimitado"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Prioridade (menor = 1º)
            </label>
            <input
              type="number"
              min="1"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm tabular-nums"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Grupo de Exclusividade (opcional)
            </label>
            <input
              type="text"
              value={incompatibleGroup}
              onChange={(e) => setIncompatibleGroup(e.target.value)}
              placeholder="Ex: campanha_natal"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Hora Início
            </label>
            <input
              type="time"
              value={validStartTime}
              onChange={(e) => setValidStartTime(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Hora Fim
            </label>
            <input
              type="time"
              value={validEndTime}
              onChange={(e) => setValidEndTime(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Qtd Mín. Item
            </label>
            <input
              type="number"
              min="1"
              value={minQty}
              onChange={(e) => setMinQty(e.target.value)}
              placeholder="Opcional"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs tabular-nums"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Valor Mín. Pedido (R$)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={minOrderReais}
              onChange={(e) => setMinOrderReais(e.target.value)}
              placeholder="Opcional"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs tabular-nums"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Limite por Cliente
            </label>
            <input
              type="number"
              min="1"
              value={limitPerCustomer}
              onChange={(e) => setLimitPerCustomer(e.target.value)}
              placeholder="Ilimitado"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs tabular-nums"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Situação
            </label>
            <select
              value={status}
              onChange={(e) => {
                const v = e.target.value as 'active' | 'paused' | 'ended';
                setStatus(v);
                setActive(v === 'active');
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            >
              <option value="active">Ativa</option>
              <option value="paused">Pausada</option>
              <option value="ended">Encerrada</option>
            </select>
          </div>

          <div className="sm:col-span-9">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Dias da semana válidos (vazio = todos)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((wd) => {
                const selected = validDays.includes(wd.day);
                return (
                  <button
                    key={wd.day}
                    type="button"
                    onClick={() =>
                      setValidDays((prev) =>
                        selected ? prev.filter((d) => d !== wd.day) : [...prev, wd.day]
                      )
                    }
                    className={`px-2.5 py-1 text-xs rounded-lg border cursor-pointer ${
                      selected
                        ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/40 text-[#10B981] font-semibold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {wd.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sm:col-span-8 flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={combinable}
                onChange={(e) => setCombinable(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#10B981]"
              />
              <span>Acumulável com outras promoções</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={allowManualCombine}
                onChange={(e) => setAllowManualCombine(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#10B981]"
              />
              <span>Permite combinar com desconto manual</span>
            </label>
          </div>

          <div className="sm:col-span-4 flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting || !canManagePromotions}
              title={!canManagePromotions ? 'Sem permissão para gerenciar promoções' : undefined}
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Salvando...' : editingId ? 'Salvar Promoção' : 'Criar Promoção'}
            </button>
          </div>
        </div>
      </form>

      {/* Promotions Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-3.5">Campanha</th>
              <th className="py-2.5 px-3.5">Regra</th>
              <th className="py-2.5 px-3.5">Alvo</th>
              <th className="py-2.5 px-3.5">Vigência / Uso</th>
              <th className="py-2.5 px-3.5">Combinação</th>
              <th className="py-2.5 px-3.5">Status</th>
              <th className="py-2.5 px-3.5 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  Carregando promoções...
                </td>
              </tr>
            ) : promotions.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  Nenhuma promoção cadastrada ainda.
                </td>
              </tr>
            ) : (
              promotions.map((p) => (
                <tr key={p.id} className={!p.active ? 'opacity-60' : ''}>
                  <td className="py-2.5 px-3.5">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{p.name}</div>
                    <div className="text-xs text-slate-500">Prioridade #{p.priority}</div>
                  </td>
                  <td className="py-2.5 px-3.5 text-xs text-slate-700 dark:text-slate-300">
                    <div className="font-medium">{PROMO_TYPE_LABELS[p.promoType] ?? p.promoType}</div>
                    <div className="text-slate-500">
                      {p.promoType === 'percent' && `${p.discountPercent}% OFF`}
                      {p.promoType === 'fixed' &&
                        `${formatBRL((p.discountCents ?? 0) / 100)} OFF/un`}
                      {p.promoType === 'promotional_price' &&
                        `Por ${formatBRL((p.promotionalPriceCents ?? 0) / 100)}`}
                      {p.promoType === 'buy_x_get_y' && `Leve ${p.buyQty} Pague ${p.getQty}`}
                      {p.promoType === 'progressive_qty' &&
                        p.progressiveTiers
                          .map((t) => `${t.minQty}+ un: ${t.discountPercent}%`)
                          .join(' | ')}
                    </div>
                  </td>
                  <td className="py-2.5 px-3.5 text-xs text-slate-600 dark:text-slate-300">
                    {p.scope === 'all'
                      ? 'Todo o catálogo'
                      : p.scope === 'category'
                        ? `Categoria: ${p.categoryName}`
                        : p.productName || p.productId}
                  </td>
                  <td className="py-2.5 px-3.5 text-xs text-slate-500 tabular-nums">
                    <div>
                      {p.startsAt ? p.startsAt.slice(0, 10) : 'Sem início'} →{' '}
                      {p.endsAt ? p.endsAt.slice(0, 10) : 'Sem fim'}
                    </div>
                    {(p.validStartTime || p.validEndTime) && (
                      <div>
                        Horário: {p.validStartTime || '00:00'}–{p.validEndTime || '23:59'}
                      </div>
                    )}
                    <div>
                      Usos: {p.usageCount}
                      {p.usageLimit ? ` / ${p.usageLimit}` : ''}
                      {p.limitPerCustomer ? ` · ${p.limitPerCustomer}/cliente` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-3.5 text-xs text-slate-600 dark:text-slate-300">
                    <div>
                      {p.combinable ? 'Acumulável' : 'Exclusiva'}
                      {p.incompatibleGroup ? ` (${p.incompatibleGroup})` : ''}
                    </div>
                    {p.allowManualCombine === false && (
                      <div className="text-[11px] text-amber-600">Bloq. desc. manual</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3.5 text-xs font-medium">
                    <span
                      className={
                        p.status === 'ended'
                          ? 'text-[#EF4444]'
                          : p.active
                            ? 'text-[#10B981]'
                            : 'text-slate-400'
                      }
                    >
                      {p.status === 'ended' ? 'Encerrada' : p.active ? 'Ativa' : 'Pausada'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3.5 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => handleEdit(p)}
                      className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#10B981] cursor-pointer"
                    >
                      Editar
                    </button>
                    {canManagePromotions && (
                      <button
                        type="button"
                        onClick={() => handleToggleActive(p)}
                        className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                      >
                        {p.active ? 'Pausar' : 'Ativar'}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

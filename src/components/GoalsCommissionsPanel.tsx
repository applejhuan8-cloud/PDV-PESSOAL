import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiClientError, api } from '../services/api';
import {
  CommissionRule,
  Operator,
  Product,
  SalesCommission,
  SalesGoal,
  SellerRanking,
  ToastType,
} from '../types';
import { formatBRL, formatDateTimeBR, reaisToCents } from '../utils/formatters';

interface GoalsCommissionsPanelProps {
  operators: Operator[];
  products: Product[];
  activeOperator: Operator | null;
  onNotify: (type: ToastType, message: string) => void;
}

type SubTab = 'goals' | 'ranking' | 'commissions' | 'rules';

const todayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const monthStartIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
};

const monthEndIso = () => {
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
};

export const GoalsCommissionsPanel: React.FC<GoalsCommissionsPanelProps> = ({
  operators,
  products,
  activeOperator,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('goals');
  const [goals, setGoals] = useState<SalesGoal[]>([]);
  const [rules, setRules] = useState<CommissionRule[]>([]);
  const [commissions, setCommissions] = useState<SalesCommission[]>([]);
  const [ranking, setRanking] = useState<SellerRanking[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Filters
  const [rankStart, setRankStart] = useState(monthStartIso());
  const [rankEnd, setRankEnd] = useState(monthEndIso());
  const [commOperatorFilter, setCommOperatorFilter] = useState('');
  const [commStatusFilter, setCommStatusFilter] = useState('all');

  // Goal Form
  const [isGoalFormOpen, setIsGoalFormOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalType, setGoalType] = useState<'store' | 'operator' | 'category'>('store');
  const [goalOperatorId, setGoalOperatorId] = useState('');
  const [goalCategoryName, setGoalCategoryName] = useState('');
  const [goalPeriodType, setGoalPeriodType] = useState<'daily' | 'weekly' | 'monthly' | 'custom'>('monthly');
  const [goalStartsAt, setGoalStartsAt] = useState(monthStartIso());
  const [goalEndsAt, setGoalEndsAt] = useState(monthEndIso());
  const [goalTargetReais, setGoalTargetReais] = useState('5000');

  // Rule Form
  const [isRuleFormOpen, setIsRuleFormOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [ruleScope, setRuleScope] = useState<'global' | 'operator' | 'category' | 'product'>('global');
  const [ruleOperatorId, setRuleOperatorId] = useState('');
  const [ruleCategoryName, setRuleCategoryName] = useState('');
  const [ruleProductId, setRuleProductId] = useState('');
  const [ruleRatePercent, setRuleRatePercent] = useState('3');
  const [rulePriority, setRulePriority] = useState('10');

  // Pay Commission Modal
  const [payingCommission, setPayingCommission] = useState<SalesCommission | null>(null);
  const [payMethod, setPayMethod] = useState<
    'Dinheiro' | 'Pix' | 'Transferência' | 'Boleto' | 'Cartão Débito' | 'Cartão Crédito'
  >('Pix');
  const [payDate, setPayDate] = useState(todayIso());
  const [payNote, setPayNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const canManageGoals = activeOperator ? activeOperator.canManageGoals : true;
  const canApproveCommissions = activeOperator ? activeOperator.canApproveCommissions : true;

  const uniqueCategories = useMemo(() => {
    return Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, 'pt-BR')
    );
  }, [products]);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [gList, rList, cList, rankList] = await Promise.all([
        api.fetchSalesGoals(),
        api.fetchCommissionRules(),
        api.fetchSalesCommissions({
          operatorId: commOperatorFilter || undefined,
          status: commStatusFilter !== 'all' ? commStatusFilter : undefined,
        }),
        api.fetchSellersRanking({
          startDate: rankStart || undefined,
          endDate: rankEnd || undefined,
        }),
      ]);
      setGoals(gList);
      setRules(rList);
      setCommissions(cList);
      setRanking(rankList);
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao carregar metas e comissões.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [commOperatorFilter, commStatusFilter, onNotify, rankEnd, rankStart]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openNewGoal = () => {
    setEditingGoalId(null);
    setGoalTitle('');
    setGoalType('store');
    setGoalOperatorId('');
    setGoalCategoryName(uniqueCategories[0] ?? '');
    setGoalPeriodType('monthly');
    setGoalStartsAt(monthStartIso());
    setGoalEndsAt(monthEndIso());
    setGoalTargetReais('5000');
    setIsGoalFormOpen(true);
  };

  const openEditGoal = (goal: SalesGoal) => {
    setEditingGoalId(goal.id);
    setGoalTitle(goal.title);
    setGoalType(goal.goalType as 'store' | 'operator' | 'category');
    setGoalOperatorId(goal.operatorId ?? '');
    setGoalCategoryName(goal.categoryName ?? '');
    setGoalPeriodType(goal.periodType as 'daily' | 'weekly' | 'monthly' | 'custom');
    setGoalStartsAt(goal.startsAt);
    setGoalEndsAt(goal.endsAt);
    setGoalTargetReais((goal.targetCents / 100).toFixed(2));
    setIsGoalFormOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCents = reaisToCents(goalTargetReais);
    if (!targetCents || targetCents <= 0) {
      onNotify('error', 'Informe um valor de meta maior que zero.');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        title: goalTitle.trim(),
        goalType,
        operatorId: goalType === 'operator' ? goalOperatorId || null : null,
        categoryName: goalType === 'category' ? goalCategoryName || null : null,
        periodType: goalPeriodType,
        startsAt: goalStartsAt,
        endsAt: goalEndsAt,
        targetCents,
        active: true,
      };
      if (editingGoalId) {
        await api.updateSalesGoal(editingGoalId, payload);
        onNotify('success', 'Meta de vendas atualizada.');
      } else {
        await api.createSalesGoal(payload);
        onNotify('success', 'Meta de vendas criada.');
      }
      setIsGoalFormOpen(false);
      await loadAll();
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao salvar meta.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleGoalActive = async (goal: SalesGoal) => {
    try {
      await api.updateSalesGoal(goal.id, { active: !goal.active });
      await loadAll();
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao alterar status da meta.');
    }
  };

  const openNewRule = () => {
    setEditingRuleId(null);
    setRuleName('');
    setRuleScope('global');
    setRuleOperatorId('');
    setRuleCategoryName(uniqueCategories[0] ?? '');
    setRuleProductId(products[0]?.id ?? '');
    setRuleRatePercent('3');
    setRulePriority('10');
    setIsRuleFormOpen(true);
  };

  const openEditRule = (rule: CommissionRule) => {
    setEditingRuleId(rule.id);
    setRuleName(rule.name);
    setRuleScope(rule.scope as 'global' | 'operator' | 'category' | 'product');
    setRuleOperatorId(rule.operatorId ?? '');
    setRuleCategoryName(rule.categoryName ?? '');
    setRuleProductId(rule.productId ?? '');
    setRuleRatePercent(String(rule.ratePercent));
    setRulePriority(String(rule.priority));
    setIsRuleFormOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const ratePercent = Number(ruleRatePercent.replace(',', '.'));
    if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100) {
      onNotify('error', 'Informe um percentual de comissão válido (0% a 100%).');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        name: ruleName.trim(),
        scope: ruleScope,
        operatorId: ruleOperatorId || null,
        categoryName: ruleScope === 'category' ? ruleCategoryName || null : null,
        productId: ruleScope === 'product' ? ruleProductId || null : null,
        ratePercent,
        priority: Number(rulePriority) || 10,
        active: true,
      };
      if (editingRuleId) {
        await api.updateCommissionRule(editingRuleId, payload);
        onNotify('success', 'Regra de comissão atualizada.');
      } else {
        await api.createCommissionRule(payload);
        onNotify('success', 'Regra de comissão criada.');
      }
      setIsRuleFormOpen(false);
      await loadAll();
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao salvar regra.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleApproveCommission = async (comm: SalesCommission) => {
    try {
      await api.approveCommission(comm.id);
      onNotify('success', `Comissão de ${comm.operatorName} aprovada.`);
      await loadAll();
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao aprovar comissão.');
    }
  };

  const handlePayCommissionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingCommission) return;
    setIsSaving(true);
    try {
      await api.payCommission(payingCommission.id, {
        paymentMethod: payMethod,
        settlementDate: payDate,
        note: payNote.trim() || null,
      });
      onNotify(
        'success',
        `Comissão de ${payingCommission.operatorName} paga e lançada no financeiro.`
      );
      setPayingCommission(null);
      setPayNote('');
      await loadAll();
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao pagar comissão.');
    } finally {
      setIsSaving(false);
    }
  };

  const commissionTotals = useMemo(() => {
    return commissions.reduce(
      (acc, c) => {
        if (c.status === 'pending') acc.pending += c.netCommissionCents;
        if (c.status === 'approved') acc.approved += c.netCommissionCents;
        if (c.status === 'paid') acc.paid += c.netCommissionCents;
        return acc;
      },
      { pending: 0, approved: 0, paid: 0 }
    );
  }, [commissions]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/70 p-1">
          {(
            [
              { id: 'goals', label: 'Metas de Venda', icon: 'fa-bullseye' },
              { id: 'ranking', label: 'Ranking Vendedores', icon: 'fa-trophy' },
              { id: 'commissions', label: 'Comissões', icon: 'fa-hand-holding-dollar' },
              { id: 'rules', label: 'Regras de Comissão', icon: 'fa-sliders' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                subTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <i className={`fa-solid ${t.icon} text-[11px]`} aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={isLoading}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1.5"
          >
            <i className={`fa-solid fa-rotate ${isLoading ? 'fa-spin' : ''}`} aria-hidden="true" />
            <span>Atualizar</span>
          </button>

          {subTab === 'goals' && canManageGoals && (
            <button
              type="button"
              onClick={openNewGoal}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer inline-flex items-center gap-1.5"
            >
              <i className="fa-solid fa-plus" aria-hidden="true" />
              <span>Nova Meta</span>
            </button>
          )}

          {subTab === 'rules' && canManageGoals && (
            <button
              type="button"
              onClick={openNewRule}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer inline-flex items-center gap-1.5"
            >
              <i className="fa-solid fa-plus" aria-hidden="true" />
              <span>Nova Regra</span>
            </button>
          )}
        </div>
      </div>

      {/* SubTab 1: Sales Goals */}
      {subTab === 'goals' && (
        <div className="space-y-4">
          {isGoalFormOpen && (
            <form
              onSubmit={handleSaveGoal}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {editingGoalId ? 'Editar Meta de Vendas' : 'Nova Meta de Vendas'}
                </h4>
                <button
                  type="button"
                  onClick={() => setIsGoalFormOpen(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Fechar
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Título *
                  </label>
                  <input
                    type="text"
                    required
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="Ex.: Meta Mensal da Loja"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Tipo de Meta
                  </label>
                  <select
                    value={goalType}
                    onChange={(e) =>
                      setGoalType(e.target.value as 'store' | 'operator' | 'category')
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="store">Meta Geral da Loja</option>
                    <option value="operator">Por Vendedor / Operador</option>
                    <option value="category">Por Categoria</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Valor Alvo (R$) *
                  </label>
                  <input
                    type="text"
                    required
                    value={goalTargetReais}
                    onChange={(e) => setGoalTargetReais(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>

                {goalType === 'operator' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Vendedor / Operador *
                    </label>
                    <select
                      required
                      value={goalOperatorId}
                      onChange={(e) => setGoalOperatorId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Selecione...</option>
                      {operators.map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {goalType === 'category' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Categoria *
                    </label>
                    <select
                      required
                      value={goalCategoryName}
                      onChange={(e) => setGoalCategoryName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {uniqueCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Periodicidade
                  </label>
                  <select
                    value={goalPeriodType}
                    onChange={(e) =>
                      setGoalPeriodType(
                        e.target.value as 'daily' | 'weekly' | 'monthly' | 'custom'
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="daily">Diária</option>
                    <option value="weekly">Semanal</option>
                    <option value="monthly">Mensal</option>
                    <option value="custom">Personalizada</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Início *
                  </label>
                  <input
                    type="date"
                    required
                    value={goalStartsAt}
                    onChange={(e) => setGoalStartsAt(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Fim *
                  </label>
                  <input
                    type="date"
                    required
                    value={goalEndsAt}
                    onChange={(e) => setGoalEndsAt(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsGoalFormOpen(false)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#10B981] text-white hover:bg-emerald-600 disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? 'Salvando...' : 'Salvar Meta'}
                </button>
              </div>
            </form>
          )}

          {goals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhuma meta de vendas cadastrada ainda.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {goals.map((g) => {
                const pct = Math.min(100, Math.max(0, g.progressPercent));
                const badge =
                  g.status === 'achieved'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : g.status === 'near'
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      : g.status === 'ended'
                        ? 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
                const statusLabel =
                  g.status === 'achieved'
                    ? 'Meta atingida'
                    : g.status === 'near'
                      ? 'Próxima da meta'
                      : g.status === 'ended'
                        ? 'Encerrada'
                        : 'Em andamento';
                return (
                  <div
                    key={g.id}
                    className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 ${
                      !g.active ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {g.title}
                          </h4>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${badge}`}>
                            {statusLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {g.goalType === 'store'
                            ? 'Loja inteira'
                            : g.goalType === 'operator'
                              ? `Vendedor: ${g.operatorName ?? '-'}`
                              : `Categoria: ${g.categoryName ?? '-'}`}{' '}
                          · {g.startsAt} até {g.endsAt}
                        </p>
                      </div>
                      {canManageGoals && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditGoal(g)}
                            className="p-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                            title="Editar meta"
                          >
                            <i className="fa-solid fa-pen" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleGoalActive(g)}
                            className="p-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                            title={g.active ? 'Desativar' : 'Ativar'}
                          >
                            <i
                              className={`fa-solid ${g.active ? 'fa-toggle-on text-[#10B981]' : 'fa-toggle-off'}`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1 tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          Atingido: {formatBRL(g.achieved)}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          Alvo: {formatBRL(g.target)} ({g.progressPercent.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            g.status === 'achieved'
                              ? 'bg-[#10B981]'
                              : g.status === 'near'
                                ? 'bg-amber-500'
                                : 'bg-sky-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      {g.remainingCents > 0 && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                          Faltam {formatBRL(g.remaining)} para atingir a meta.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SubTab 2: Sellers Ranking */}
      {subTab === 'ranking' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Data Inicial
              </label>
              <input
                type="date"
                value={rankStart}
                onChange={(e) => setRankStart(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                Data Final
              </label>
              <input
                type="date"
                value={rankEnd}
                onChange={(e) => setRankEnd(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-4">#</th>
                  <th className="py-2.5 px-4">Vendedor</th>
                  <th className="py-2.5 px-4 text-right">Vendas</th>
                  <th className="py-2.5 px-4 text-right">Total Líquido</th>
                  <th className="py-2.5 px-4 text-right">Ticket Médio</th>
                  <th className="py-2.5 px-4 text-right">Comissões</th>
                  <th className="py-2.5 px-4 text-right">A Pagar</th>
                  <th className="py-2.5 px-4 text-right">Pagas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {ranking.map((r, idx) => (
                  <tr key={r.operatorId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-bold tabular-nums text-slate-500">
                      {idx + 1}º
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      {r.operatorName}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{r.salesCount}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatBRL(r.netTotalCents / 100)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      {formatBRL(r.averageTicketCents / 100)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-medium">
                      {formatBRL(r.commissionTotalCents / 100)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-amber-600 dark:text-amber-400">
                      {formatBRL(r.commissionPendingCents / 100)}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-[#10B981]">
                      {formatBRL(r.commissionPaidCents / 100)}
                    </td>
                  </tr>
                ))}
                {ranking.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      Nenhum dado de vendas para o período selecionado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SubTab 3: Commissions */}
      {subTab === 'commissions' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Pendentes de Aprovação</p>
              <p className="text-base font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                {formatBRL(commissionTotals.pending / 100)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Aprovadas (A Pagar)</p>
              <p className="text-base font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-0.5">
                {formatBRL(commissionTotals.approved / 100)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Comissões Pagas</p>
              <p className="text-base font-bold tabular-nums text-[#10B981] mt-0.5">
                {formatBRL(commissionTotals.paid / 100)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <select
              value={commOperatorFilter}
              onChange={(e) => setCommOperatorFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="">Todos os vendedores</option>
              {operators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.name}
                </option>
              ))}
            </select>
            <select
              value={commStatusFilter}
              onChange={(e) => setCommStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="all">Todos os status</option>
              <option value="pending">Pendentes</option>
              <option value="approved">Aprovadas</option>
              <option value="paid">Pagas</option>
              <option value="cancelled">Canceladas / Estornadas</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-3">Venda</th>
                  <th className="py-2.5 px-3">Vendedor</th>
                  <th className="py-2.5 px-3 text-right">Base Líquida</th>
                  <th className="py-2.5 px-3 text-right">Taxa</th>
                  <th className="py-2.5 px-3 text-right">Comissão Líq.</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {commissions.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        #{c.saleNumber ?? c.saleId.slice(-6)}
                      </span>
                      {c.soldAt && (
                        <p className="text-[11px] text-slate-500">{formatDateTimeBR(c.soldAt)}</p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                      {c.operatorName}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatBRL(c.saleNet)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {c.ratePercent.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatBRL(c.netCommission)}
                      {c.reversedCents > 0 && (
                        <p className="text-[10px] text-red-500">
                          Estornado: {formatBRL(c.reversed)}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          c.status === 'paid'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : c.status === 'approved'
                              ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                              : c.status === 'cancelled'
                                ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {c.status === 'paid'
                          ? 'Paga'
                          : c.status === 'approved'
                            ? 'Aprovada'
                            : c.status === 'cancelled'
                              ? 'Cancelada'
                              : 'Pendente'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                      {canApproveCommissions && c.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleApproveCommission(c)}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-sky-600 hover:bg-sky-700 text-white cursor-pointer"
                        >
                          Aprovar
                        </button>
                      )}
                      {canApproveCommissions &&
                        (c.status === 'pending' || c.status === 'approved') &&
                        c.netCommissionCents > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayingCommission(c);
                              setPayDate(todayIso());
                              setPayNote('');
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer"
                          >
                            Pagar
                          </button>
                        )}
                    </td>
                  </tr>
                ))}
                {commissions.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Nenhuma comissão registrada para os filtros informados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SubTab 4: Commission Rules */}
      {subTab === 'rules' && (
        <div className="space-y-4">
          {isRuleFormOpen && (
            <form
              onSubmit={handleSaveRule}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {editingRuleId ? 'Editar Regra de Comissão' : 'Nova Regra de Comissão'}
                </h4>
                <button
                  type="button"
                  onClick={() => setIsRuleFormOpen(false)}
                  className="text-xs text-slate-500 cursor-pointer"
                >
                  Fechar
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Nome da Regra *
                  </label>
                  <input
                    type="text"
                    required
                    value={ruleName}
                    onChange={(e) => setRuleName(e.target.value)}
                    placeholder="Ex.: Comissão Padrão Vendedores"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Escopo
                  </label>
                  <select
                    value={ruleScope}
                    onChange={(e) =>
                      setRuleScope(
                        e.target.value as 'global' | 'operator' | 'category' | 'product'
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="global">Global (toda a loja)</option>
                    <option value="operator">Por Vendedor</option>
                    <option value="category">Por Categoria</option>
                    <option value="product">Por Produto</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Percentual (%) *
                  </label>
                  <input
                    type="text"
                    required
                    value={ruleRatePercent}
                    onChange={(e) => setRuleRatePercent(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>

                {(ruleScope === 'operator' ||
                  ruleScope === 'category' ||
                  ruleScope === 'product') && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Vendedor {ruleScope === 'operator' ? '*' : '(opcional)'}
                    </label>
                    <select
                      required={ruleScope === 'operator'}
                      value={ruleOperatorId}
                      onChange={(e) => setRuleOperatorId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Qualquer vendedor</option>
                      {operators.map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {ruleScope === 'category' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Categoria *
                    </label>
                    <select
                      required
                      value={ruleCategoryName}
                      onChange={(e) => setRuleCategoryName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {uniqueCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {ruleScope === 'product' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Produto *
                    </label>
                    <select
                      required
                      value={ruleProductId}
                      onChange={(e) => setRuleProductId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Prioridade (menor = maior prioridade)
                  </label>
                  <input
                    type="number"
                    value={rulePriority}
                    onChange={(e) => setRulePriority(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsRuleFormOpen(false)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#10B981] text-white cursor-pointer"
                >
                  {isSaving ? 'Salvando...' : 'Salvar Regra'}
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-4">Regra</th>
                  <th className="py-2.5 px-4">Escopo</th>
                  <th className="py-2.5 px-4">Alvo</th>
                  <th className="py-2.5 px-4 text-right">Taxa</th>
                  <th className="py-2.5 px-4 text-right">Prioridade</th>
                  <th className="py-2.5 px-4">Status</th>
                  {canManageGoals && <th className="py-2.5 px-4 text-right">Ações</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rules.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      {r.name}
                    </td>
                    <td className="py-2.5 px-4 capitalize">{r.scope}</td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {[r.operatorName, r.categoryName, r.productName].filter(Boolean).join(' · ') ||
                        'Geral'}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-bold text-[#10B981]">
                      {r.ratePercent.toFixed(2)}%
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{r.priority}</td>
                    <td className="py-2.5 px-4">{r.active ? 'Ativa' : 'Inativa'}</td>
                    {canManageGoals && (
                      <td className="py-2.5 px-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditRule(r)}
                          className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void api
                              .updateCommissionRule(r.id, { active: !r.active })
                              .then(loadAll)
                          }
                          className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                        >
                          {r.active ? 'Desativar' : 'Ativar'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {rules.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Nenhuma regra de comissão cadastrada. O sistema usa o percentual padrão do vendedor se configurado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pay Commission Modal */}
      {payingCommission && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPayingCommission(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Pagar Comissão — {payingCommission.operatorName}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Valor líquido a pagar:{' '}
              <strong className="text-[#10B981]">
                {formatBRL(payingCommission.netCommission)}
              </strong>
              . Será registrada uma despesa paga na categoria Comissões no financeiro.
            </p>
            <form onSubmit={handlePayCommissionSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Forma de Pagamento
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                >
                  <option value="Pix">Pix</option>
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Transferência">Transferência</option>
                  <option value="Boleto">Boleto</option>
                  <option value="Cartão Débito">Cartão Débito</option>
                  <option value="Cartão Crédito">Cartão Crédito</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Data da Liquidação
                </label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Observação
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Opcional"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingCommission(null)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer"
                >
                  {isSaving ? 'Pagando...' : 'Confirmar Pagamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

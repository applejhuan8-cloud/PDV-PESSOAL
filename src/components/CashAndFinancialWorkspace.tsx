import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import type {
  CashFlowReport,
  CashMovement,
  CashMovementType,
  CashSession,
  DreReport,
  IntegratedExpensesResponse,
  IntegratedRevenuesResponse,
  ManagementReports,
  Operator,
  PaymentReconciliation,
  PeriodPreset,
  Product,
} from '../types';
import { formatBRL, formatDateTime } from '../utils/formatters';
import {
  CashMovementModal,
  CashSessionDetailModal,
  CloseCashSessionModal,
  FinancialEntryModal,
  MOVEMENT_TYPE_LABELS,
  OpenCashSessionModal,
} from './CashModals';
import { GoalsCommissionsPanel } from './GoalsCommissionsPanel';

type SectionTab =
  | 'overview'
  | 'cash'
  | 'movements'
  | 'revenues'
  | 'expenses'
  | 'cashflow'
  | 'reports'
  | 'dre'
  | 'goals';

type ReportSubTab = 'sales' | 'products' | 'financial' | 'stock';

interface CashAndFinancialWorkspaceProps {
  products?: Product[];
  operators?: Operator[];
  activeOperator?: Operator | null;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onCashStatusChange?: (isOpen: boolean) => void;
}

const SECTION_TABS: { id: SectionTab; label: string; icon: string }[] = [
  { id: 'overview', label: 'Visão geral', icon: 'fa-chart-pie' },
  { id: 'cash', label: 'Caixa', icon: 'fa-cash-register' },
  { id: 'movements', label: 'Movimentações', icon: 'fa-arrows-left-right' },
  { id: 'revenues', label: 'Receitas', icon: 'fa-arrow-trend-up' },
  { id: 'expenses', label: 'Despesas', icon: 'fa-arrow-trend-down' },
  { id: 'cashflow', label: 'Fluxo de caixa', icon: 'fa-wallet' },
  { id: 'reports', label: 'Relatórios', icon: 'fa-file-lines' },
  { id: 'dre', label: 'Resultado gerencial', icon: 'fa-scale-balanced' },
  { id: 'goals', label: 'Metas & Comissões', icon: 'fa-bullseye' },
];

const PERIOD_OPTIONS: { id: PeriodPreset; label: string }[] = [
  { id: 'today', label: 'Hoje' },
  { id: 'yesterday', label: 'Ontem' },
  { id: 'last7days', label: 'Últimos 7 dias' },
  { id: 'last30days', label: 'Últimos 30 dias' },
  { id: 'thisMonth', label: 'Este mês' },
  { id: 'lastMonth', label: 'Mês passado' },
  { id: 'custom', label: 'Personalizado' },
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatIsoDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const base = isoDate.slice(0, 10);
  if (!base.includes('-')) return isoDate;
  const [y, m, d] = base.split('-');
  return `${d}/${m}/${y}`;
}

export function CashAndFinancialWorkspace({
  products = [],
  operators = [],
  activeOperator = null,
  onNotify,
  onCashStatusChange,
}: CashAndFinancialWorkspaceProps) {
  const canOpenCloseCash = activeOperator ? activeOperator.canOpenCloseCash : true;
  const [activeSection, setActiveSection] = useState<SectionTab>('overview');
  const [reportSubTab, setReportSubTab] = useState<ReportSubTab>('sales');

  const [preset, setPreset] = useState<PeriodPreset>('thisMonth');
  const [customStart, setCustomStart] = useState<string>(getTodayIso());
  const [customEnd, setCustomEnd] = useState<string>(getTodayIso());

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeSession, setActiveSession] = useState<CashSession | null>(null);
  const [sessions, setSessions] = useState<CashSession[]>([]);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [reconciliation, setReconciliation] = useState<PaymentReconciliation | null>(null);
  const [revenuesData, setRevenuesData] = useState<IntegratedRevenuesResponse | null>(null);
  const [expensesData, setExpensesData] = useState<IntegratedExpensesResponse | null>(null);
  const [cashFlow, setCashFlow] = useState<CashFlowReport | null>(null);
  const [reports, setReports] = useState<ManagementReports | null>(null);
  const [dre, setDre] = useState<DreReport | null>(null);

  // Filters
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>('all');
  const [revenueSearch, setRevenueSearch] = useState<string>('');
  const [expenseSearch, setExpenseSearch] = useState<string>('');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<string>('Todas');
  const [expenseStatusFilter, setExpenseStatusFilter] = useState<string>('all');

  // Modals
  const [isOpenCashModal, setIsOpenCashModal] = useState<boolean>(false);
  const [isCloseCashModal, setIsCloseCashModal] = useState<boolean>(false);
  const [movementModalType, setMovementModalType] = useState<CashMovementType | null>(null);
  const [detailSession, setDetailSession] = useState<CashSession | null>(null);
  const [financialModalType, setFinancialModalType] = useState<'revenue' | 'expense' | null>(null);
  const [printSessionTarget, setPrintSessionTarget] = useState<CashSession | null>(null);

  const periodQuery = useMemo(
    () =>
      preset === 'custom'
        ? { preset, startDate: customStart, endDate: customEnd }
        : { preset },
    [preset, customStart, customEnd]
  );

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [
        fetchedActive,
        fetchedSessions,
        fetchedMovements,
        fetchedRec,
        fetchedRev,
        fetchedExp,
        fetchedFlow,
        fetchedRep,
        fetchedDre,
      ] = await Promise.all([
        api.fetchActiveCashSession(),
        api.fetchCashSessions('all'),
        api.fetchCashMovements({ limit: 300 }),
        api.fetchPaymentReconciliation(periodQuery),
        api.fetchIntegratedRevenues(periodQuery),
        api.fetchIntegratedExpenses(periodQuery),
        api.fetchCashFlow(periodQuery),
        api.fetchManagementReports(periodQuery),
        api.fetchDreReport(periodQuery),
      ]);

      setActiveSession(fetchedActive);
      setSessions(fetchedSessions);
      setMovements(fetchedMovements);
      setReconciliation(fetchedRec);
      setRevenuesData(fetchedRev);
      setExpensesData(fetchedExp);
      setCashFlow(fetchedFlow);
      setReports(fetchedRep);
      setDre(fetchedDre);
      onCashStatusChange?.(Boolean(fetchedActive));
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError
          ? err.message
          : 'Erro ao carregar dados financeiros e de caixa.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [periodQuery, onCashStatusChange, onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const triggerReportPrint = useCallback((sessionToPrint: CashSession | null = null) => {
    setPrintSessionTarget(sessionToPrint);
    document.body.classList.add('print-report-mode');
    const cleanup = () => {
      document.body.classList.remove('print-report-mode');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          document.body.classList.remove('print-report-mode');
        }, 1000);
      }, 60);
    });
  }, []);

  const handleUpdateEntryStatus = async (
    id: string,
    status: 'paid' | 'pending' | 'cancelled'
  ) => {
    try {
      await api.updateFinancialEntry(id, {
        status,
        settlementDate: status === 'paid' ? getTodayIso() : null,
      });
      onNotify(
        'success',
        status === 'paid'
          ? 'Lançamento marcado como quitado.'
          : status === 'cancelled'
            ? 'Lançamento cancelado.'
            : 'Lançamento reaberto como pendente.'
      );
      await loadAll();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao atualizar lançamento.'
      );
    }
  };

  const filteredMovements = useMemo(() => {
    if (movementTypeFilter === 'all') return movements;
    return movements.filter((m) => m.movementType === movementTypeFilter);
  }, [movements, movementTypeFilter]);

  const filteredRevenues = useMemo(() => {
    if (!revenuesData) return [];
    const q = revenueSearch.trim().toLowerCase();
    if (!q) return revenuesData.items;
    return revenuesData.items.filter(
      (i) =>
        i.description.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.paymentMethod ?? '').toLowerCase().includes(q)
    );
  }, [revenuesData, revenueSearch]);

  const filteredExpenses = useMemo(() => {
    if (!expensesData) return [];
    const q = expenseSearch.trim().toLowerCase();
    return expensesData.items.filter((i) => {
      if (expenseCategoryFilter !== 'Todas' && i.category !== expenseCategoryFilter) {
        return false;
      }
      if (expenseStatusFilter !== 'all' && i.status !== expenseStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        i.description.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.supplierName ?? '').toLowerCase().includes(q)
      );
    });
  }, [expensesData, expenseSearch, expenseCategoryFilter, expenseStatusFilter]);

  const expenseCategoriesAvailable = useMemo(() => {
    const set = new Set<string>(['Todas']);
    for (const item of expensesData?.items ?? []) {
      set.add(item.category);
    }
    return Array.from(set);
  }, [expensesData]);

  // Max value for daily cash flow SVG chart
  const dailyChartMax = useMemo(() => {
    if (!cashFlow || cashFlow.dailySeries.length === 0) return 100;
    let max = 0;
    for (const d of cashFlow.dailySeries) {
      if (d.inflows > max) max = d.inflows;
      if (d.outflows > max) max = d.outflows;
    }
    return max > 0 ? max : 100;
  }, [cashFlow]);

  const renderSectionHeader = () => (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Gestão de Caixa, Financeiro e Relatórios
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                activeSession ? 'text-[#10B981]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  activeSession ? 'bg-[#10B981]' : 'bg-slate-400'
                }`}
              />
              {activeSession
                ? `Caixa aberto (${activeSession.openedBy})`
                : 'Nenhum caixa aberto'}
            </span>
          </div>
          {cashFlow && (
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              Período selecionado: {formatIsoDateBR(cashFlow.startDate)} até{' '}
              {formatIsoDateBR(cashFlow.endDate)}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!activeSession ? (
            <button
              type="button"
              disabled={!canOpenCloseCash}
              title={!canOpenCloseCash ? 'Operador sem permissão para abrir caixa' : undefined}
              onClick={() => setIsOpenCashModal(true)}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-45 text-white cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <i className="fa-solid fa-lock-open" aria-hidden="true" />
              <span>Abrir Caixa</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={!canOpenCloseCash}
                title={!canOpenCloseCash ? 'Operador sem permissão para movimentar caixa' : undefined}
                onClick={() => setMovementModalType('supply')}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <i className="fa-solid fa-plus" aria-hidden="true" />
                <span>Movimentar Caixa</span>
              </button>
              <button
                type="button"
                disabled={!canOpenCloseCash}
                title={!canOpenCloseCash ? 'Operador sem permissão para fechar caixa' : undefined}
                onClick={() => setIsCloseCashModal(true)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-45 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <i className="fa-solid fa-lock" aria-hidden="true" />
                <span>Fechar Caixa</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => triggerReportPrint(null)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <i className="fa-solid fa-print" aria-hidden="true" />
            <span>Imprimir Relatório</span>
          </button>
        </div>
      </div>

      {/* Period Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPreset(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                preset === opt.id
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              aria-label="Data inicial"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
            <span className="text-slate-400">até</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              aria-label="Data final"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        )}
      </div>

      {/* 8-Section Internal Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-2">
        {SECTION_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSection(tab.id)}
            className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              activeSection === tab.id
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-[#10B981] font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <i className={`fa-solid ${tab.icon} text-[11px]`} aria-hidden="true" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <div className="space-y-5">
        {renderSectionHeader()}

        {isLoading && !reports ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <>
            {/* 1. VISÃO GERAL */}
            {activeSection === 'overview' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeSession ? 'Dinheiro Esperado no Caixa' : 'Status do Caixa'}
                    </p>
                    <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {activeSession ? formatBRL(activeSession.expectedCash) : 'Fechado'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      {activeSession
                        ? `Inicial ${formatBRL(activeSession.openingBalance)} · ${activeSession.salesCount} vendas`
                        : 'Abra uma sessão para controlar a gaveta'}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Receita Líquida (Período)
                    </p>
                    <p className="text-2xl font-bold tabular-nums text-[#10B981] mt-1">
                      {formatBRL(dre?.netRevenue ?? 0)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      {reports?.salesReport.salesCount ?? 0} vendas · Ticket médio{' '}
                      {formatBRL(reports?.salesReport.averageTicket ?? 0)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Saldo Final (Regime de Caixa)
                    </p>
                    <p
                      className={`text-2xl font-bold tabular-nums mt-1 ${
                        (cashFlow?.cashBasis.finalBalanceCents ?? 0) >= 0
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-[#EF4444]'
                      }`}
                    >
                      {formatBRL(cashFlow?.cashBasis.finalBalance ?? 0)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      Entradas {formatBRL(cashFlow?.cashBasis.totalInflows ?? 0)} · Saídas{' '}
                      {formatBRL(cashFlow?.cashBasis.totalOutflows ?? 0)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Resultado Operacional Estimado
                    </p>
                    <p
                      className={`text-2xl font-bold tabular-nums mt-1 ${
                        (dre?.operatingResultCents ?? 0) >= 0
                          ? 'text-[#10B981]'
                          : 'text-[#EF4444]'
                      }`}
                    >
                      {formatBRL(dre?.operatingResult ?? 0)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      {dre && !dre.isCogsComplete
                        ? `Parcial (${dre.costCoveragePercent.toFixed(0)}% com custo)`
                        : `Lucro bruto ${formatBRL(dre?.grossProfit ?? 0)}`}
                    </p>
                  </div>
                </div>

                {/* Reconciliation + Daily Cash Flow Chart */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Conferência de Pagamentos (Vendido vs Recebido)
                      </h2>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {reconciliation?.salesCount ?? 0} vendas
                      </span>
                    </div>

                    <div className="space-y-3">
                      {(reconciliation?.byMethod ?? []).map((row) => {
                        const maxTotal = Math.max(reconciliation?.totalSold ?? 0, 1);
                        const pct = Math.min(100, Math.round((row.sold / maxTotal) * 100));
                        return (
                          <div key={row.method} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {row.method}{' '}
                                <span className="text-slate-400 tabular-nums">
                                  ({row.transactionsCount})
                                </span>
                              </span>
                              <div className="flex items-center gap-3 tabular-nums">
                                <span
                                  className={
                                    row.settlementStatus === 'pending_settlement'
                                      ? 'text-amber-600 dark:text-amber-400 text-[11px]'
                                      : 'text-[#10B981] text-[11px]'
                                  }
                                >
                                  {row.settlementStatus === 'pending_settlement'
                                    ? 'A liquidar'
                                    : 'Recebido imediato'}
                                </span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {formatBRL(row.sold)}
                                </span>
                              </div>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  row.settlementStatus === 'pending_settlement'
                                    ? 'bg-amber-500'
                                    : 'bg-[#10B981]'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-3 text-xs">
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Total Vendido</p>
                        <p className="font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                          {formatBRL(reconciliation?.totalSold ?? 0)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Recebido Imediato</p>
                        <p className="font-bold tabular-nums text-[#10B981] mt-0.5">
                          {formatBRL(reconciliation?.totalReceivedImmediately ?? 0)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 dark:text-slate-400">Crédito a Liquidar</p>
                        <p className="font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                          {formatBRL(reconciliation?.totalPendingSettlement ?? 0)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Daily Inflows vs Outflows SVG Chart */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Entradas vs Saídas (Regime de Caixa)
                      </h2>
                      <div className="flex items-center gap-3 text-[11px]">
                        <span className="inline-flex items-center gap-1 text-[#10B981]">
                          <span className="h-2 w-2 rounded-sm bg-[#10B981]" />
                          Entradas
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#EF4444]">
                          <span className="h-2 w-2 rounded-sm bg-[#EF4444]" />
                          Saídas
                        </span>
                      </div>
                    </div>

                    {!cashFlow || cashFlow.dailySeries.length === 0 ? (
                      <div className="h-44 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                        Sem movimentações financeiras em caixa neste período.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <div className="min-w-[360px] flex items-end gap-2 h-44 pt-4 pb-1 border-b border-slate-200 dark:border-slate-800">
                          {cashFlow.dailySeries.slice(-14).map((d) => {
                            const inH = Math.max(2, Math.round((d.inflows / dailyChartMax) * 130));
                            const outH = Math.max(2, Math.round((d.outflows / dailyChartMax) * 130));
                            return (
                              <div
                                key={d.date}
                                className="flex-1 min-w-[26px] flex flex-col items-center justify-end gap-1"
                                title={`${formatIsoDateBR(d.date)} · Entradas: ${formatBRL(d.inflows)} · Saídas: ${formatBRL(d.outflows)}`}
                              >
                                <div className="flex items-end gap-1 h-36">
                                  <div
                                    className="w-2.5 rounded-t bg-[#10B981]"
                                    style={{ height: `${d.inflows > 0 ? inH : 2}px` }}
                                  />
                                  <div
                                    className="w-2.5 rounded-t bg-[#EF4444]"
                                    style={{ height: `${d.outflows > 0 ? outH : 2}px` }}
                                  />
                                </div>
                                <span className="text-[10px] text-slate-400 tabular-nums">
                                  {d.date.slice(8, 10)}/{d.date.slice(5, 7)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 2. CAIXA */}
            {activeSection === 'cash' && (
              <div className="space-y-5">
                {activeSession ? (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-[#10B981]">
                          Sessão Ativa · {activeSession.id}
                        </span>
                        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                          Aberto por {activeSession.openedBy} em{' '}
                          {formatDateTime(activeSession.openedAt)}
                        </h2>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          disabled={!canOpenCloseCash}
                          onClick={() => setMovementModalType('supply')}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
                        >
                          + Suprimento
                        </button>
                        <button
                          type="button"
                          disabled={!canOpenCloseCash}
                          onClick={() => setMovementModalType('bleed')}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
                        >
                          - Sangria
                        </button>
                        <button
                          type="button"
                          disabled={!canOpenCloseCash}
                          onClick={() => setMovementModalType('expense')}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
                        >
                          - Despesa no Caixa
                        </button>
                        <button
                          type="button"
                          disabled={!canOpenCloseCash}
                          onClick={() => setIsCloseCashModal(true)}
                          className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-45 cursor-pointer"
                        >
                          Fechar Caixa
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Saldo Inicial</p>
                        <p className="text-sm font-bold tabular-nums mt-0.5">
                          {formatBRL(activeSession.openingBalance)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Vendas Dinheiro</p>
                        <p className="text-sm font-bold tabular-nums text-[#10B981] mt-0.5">
                          {formatBRL(activeSession.cashSales)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Pix + Débito</p>
                        <p className="text-sm font-bold tabular-nums text-[#10B981] mt-0.5">
                          {formatBRL(activeSession.pixSales + activeSession.debitSales)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Crédito (A Liquidar)
                        </p>
                        <p className="text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                          {formatBRL(activeSession.creditSales)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Saídas em Dinheiro
                        </p>
                        <p className="text-sm font-bold tabular-nums text-[#EF4444] mt-0.5">
                          -{formatBRL(
                            activeSession.bleeds +
                              activeSession.cashExpenses +
                              activeSession.withdrawals
                          )}
                        </p>
                      </div>
                      <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 p-3">
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                          Esperado Dinheiro
                        </p>
                        <p className="text-sm font-bold tabular-nums text-[#10B981] mt-0.5">
                          {formatBRL(activeSession.expectedCash)}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Nenhuma sessão de caixa aberta no momento
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      Abra o caixa com o fundo de troco inicial para vincular vendas do PDV,
                      suprimentos, sangrias e realizar o fechamento com conferência de dinheiro.
                    </p>
                    <button
                      type="button"
                      disabled={!canOpenCloseCash}
                      onClick={() => setIsOpenCashModal(true)}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-45 text-white cursor-pointer"
                    >
                      Abrir Novo Caixa
                    </button>
                  </div>
                )}

                {/* Cash Sessions History */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Histórico de Sessões de Caixa ({sessions.length})
                    </h3>
                  </div>

                  {sessions.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Nenhuma sessão de caixa registrada até o momento.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="text-left px-4 py-2.5 font-medium">Sessão</th>
                            <th className="text-left px-4 py-2.5 font-medium">Abertura</th>
                            <th className="text-left px-4 py-2.5 font-medium">Fechamento</th>
                            <th className="text-right px-4 py-2.5 font-medium">Vendas</th>
                            <th className="text-right px-4 py-2.5 font-medium">Esperado Din.</th>
                            <th className="text-right px-4 py-2.5 font-medium">Contado</th>
                            <th className="text-right px-4 py-2.5 font-medium">Diferença</th>
                            <th className="text-right px-4 py-2.5 font-medium">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {sessions.map((s) => (
                            <tr
                              key={s.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="px-4 py-2.5">
                                <span
                                  className={`font-semibold ${
                                    s.status === 'open'
                                      ? 'text-[#10B981]'
                                      : 'text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {s.status === 'open' ? 'Aberto' : 'Fechado'}
                                </span>
                                <p className="text-[11px] text-slate-400">{s.openedBy}</p>
                              </td>
                              <td className="px-4 py-2.5 tabular-nums">
                                {formatDateTime(s.openedAt)}
                              </td>
                              <td className="px-4 py-2.5 tabular-nums">
                                {s.closedAt ? formatDateTime(s.closedAt) : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                                {formatBRL(s.totalSales)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums">
                                {formatBRL(s.expectedCash)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums">
                                {s.countedCash !== null ? formatBRL(s.countedCash) : '—'}
                              </td>
                              <td
                                className={`px-4 py-2.5 text-right tabular-nums font-semibold ${
                                  s.differenceCents === null
                                    ? 'text-slate-400'
                                    : s.differenceCents === 0
                                      ? 'text-[#10B981]'
                                      : s.differenceCents > 0
                                        ? 'text-blue-600 dark:text-blue-400'
                                        : 'text-[#EF4444]'
                                }`}
                              >
                                {s.difference !== null
                                  ? `${s.difference > 0 ? '+' : ''}${formatBRL(s.difference)}`
                                  : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setDetailSession(s)}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Detalhes
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 3. MOVIMENTAÇÕES DE CAIXA */}
            {activeSection === 'movements' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Movimentações de Caixa ({filteredMovements.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Registro imutável de suprimentos, sangrias, despesas pagas pelo caixa,
                      retiradas e ajustes.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={movementTypeFilter}
                      onChange={(e) => setMovementTypeFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="all">Todos os tipos</option>
                      <option value="supply">Suprimento</option>
                      <option value="bleed">Sangria</option>
                      <option value="expense">Despesa no Caixa</option>
                      <option value="withdrawal">Retirada</option>
                      <option value="adjustment">Ajuste</option>
                    </select>
                    <button
                      type="button"
                      disabled={!activeSession}
                      onClick={() => setMovementModalType('supply')}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-45 text-white cursor-pointer"
                    >
                      + Nova Movimentação
                    </button>
                  </div>
                </div>

                {filteredMovements.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    Nenhuma movimentação de caixa encontrada para o filtro selecionado.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="text-left px-4 py-2.5 font-medium">Data/Hora</th>
                          <th className="text-left px-4 py-2.5 font-medium">Tipo</th>
                          <th className="text-left px-4 py-2.5 font-medium">Descrição</th>
                          <th className="text-left px-4 py-2.5 font-medium">Responsável</th>
                          <th className="text-left px-4 py-2.5 font-medium">Observações</th>
                          <th className="text-right px-4 py-2.5 font-medium">Valor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {filteredMovements.map((m) => {
                          const meta = MOVEMENT_TYPE_LABELS[m.movementType] ?? {
                            label: m.movementType,
                            dirLabel: m.direction,
                            cls: 'text-slate-600',
                          };
                          return (
                            <tr key={m.id}>
                              <td className="px-4 py-2.5 tabular-nums">
                                {formatDateTime(m.occurredAt)}
                              </td>
                              <td className={`px-4 py-2.5 font-semibold ${meta.cls}`}>
                                {meta.label}
                              </td>
                              <td className="px-4 py-2.5 text-slate-900 dark:text-slate-100">
                                {m.description}
                              </td>
                              <td className="px-4 py-2.5">{m.responsible}</td>
                              <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                                {m.notes || '—'}
                              </td>
                              <td
                                className={`px-4 py-2.5 text-right tabular-nums font-bold ${
                                  m.direction === 'in' ? 'text-[#10B981]' : 'text-[#EF4444]'
                                }`}
                              >
                                {m.direction === 'in' ? '+' : '-'}
                                {formatBRL(m.amount)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 4. RECEITAS */}
            {activeSection === 'revenues' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Vendas PDV</p>
                    <p className="text-xl font-bold tabular-nums text-[#10B981] mt-1">
                      {formatBRL(revenuesData?.summary.sales ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Outras Receitas Recebidas
                    </p>
                    <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {formatBRL(revenuesData?.summary.manualPaid ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Receitas Pendentes
                    </p>
                    <p className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                      {formatBRL(revenuesData?.summary.manualPending ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Crédito a Liquidar
                    </p>
                    <p className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                      {formatBRL(revenuesData?.summary.creditPendingSettlement ?? 0)}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <input
                      type="text"
                      value={revenueSearch}
                      onChange={(e) => setRevenueSearch(e.target.value)}
                      placeholder="Buscar receitas por descrição, categoria ou forma..."
                      className="w-full sm:max-w-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setFinancialModalType('revenue')}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer whitespace-nowrap"
                    >
                      + Nova Receita
                    </button>
                  </div>

                  {filteredRevenues.length === 0 ? (
                    <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                      Nenhuma receita registrada no período.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="text-left px-4 py-2.5 font-medium">Competência</th>
                            <th className="text-left px-4 py-2.5 font-medium">Origem</th>
                            <th className="text-left px-4 py-2.5 font-medium">Categoria</th>
                            <th className="text-left px-4 py-2.5 font-medium">Descrição</th>
                            <th className="text-left px-4 py-2.5 font-medium">Pagamento</th>
                            <th className="text-left px-4 py-2.5 font-medium">Situação</th>
                            <th className="text-right px-4 py-2.5 font-medium">Valor</th>
                            <th className="text-right px-4 py-2.5 font-medium">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {filteredRevenues.map((item) => (
                            <tr key={`${item.source}-${item.id}`}>
                              <td className="px-4 py-2.5 tabular-nums">
                                {formatIsoDateBR(item.competenceDate)}
                              </td>
                              <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                                {item.source === 'sale' ? 'Venda PDV' : 'Manual'}
                              </td>
                              <td className="px-4 py-2.5">{item.category}</td>
                              <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                                {item.description}
                              </td>
                              <td className="px-4 py-2.5">{item.paymentMethod ?? '—'}</td>
                              <td className="px-4 py-2.5">
                                <span
                                  className={`font-semibold ${
                                    item.status === 'paid'
                                      ? 'text-[#10B981]'
                                      : item.status === 'cancelled'
                                        ? 'text-slate-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {item.status === 'paid'
                                    ? 'Recebida'
                                    : item.status === 'pending_settlement'
                                      ? 'A liquidar (Crédito)'
                                      : item.status === 'cancelled'
                                        ? 'Cancelada'
                                        : 'Pendente'}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-bold text-[#10B981]">
                                {formatBRL(item.amount)}
                              </td>
                              <td className="px-4 py-2.5 text-right space-x-1">
                                {item.editable && item.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateEntryStatus(item.id, 'paid')}
                                    className="px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-[#10B981] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                                  >
                                    Receber
                                  </button>
                                )}
                                {item.editable && item.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateEntryStatus(item.id, 'cancelled')}
                                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#EF4444] cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 5. DESPESAS */}
            {activeSection === 'expenses' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Despesas Operacionais (Total)
                    </p>
                    <p className="text-xl font-bold tabular-nums text-[#EF4444] mt-1">
                      {formatBRL(expensesData?.summary.operationalTotal ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Operacionais Pagas
                    </p>
                    <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {formatBRL(expensesData?.summary.operationalPaid ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Operacionais Pendentes
                    </p>
                    <p className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                      {formatBRL(expensesData?.summary.operationalPending ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Fornecedores Pagos (Período)
                    </p>
                    <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {formatBRL(expensesData?.summary.suppliersPaid ?? 0)}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={expenseSearch}
                        onChange={(e) => setExpenseSearch(e.target.value)}
                        placeholder="Buscar despesas ou fornecedor..."
                        className="w-full sm:w-56 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <select
                        value={expenseCategoryFilter}
                        onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      >
                        {expenseCategoriesAvailable.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <select
                        value={expenseStatusFilter}
                        onChange={(e) => setExpenseStatusFilter(e.target.value)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="all">Todas situações</option>
                        <option value="paid">Pagas</option>
                        <option value="pending">Pendentes</option>
                        <option value="overdue">Vencidas</option>
                        <option value="partial">Parciais</option>
                        <option value="cancelled">Canceladas</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFinancialModalType('expense')}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#EF4444] hover:bg-red-600 text-white cursor-pointer whitespace-nowrap"
                    >
                      + Nova Despesa
                    </button>
                  </div>

                  {filteredExpenses.length === 0 ? (
                    <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                      Nenhuma despesa ou conta a pagar encontrada no período.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="text-left px-4 py-2.5 font-medium">Competência / Venc.</th>
                            <th className="text-left px-4 py-2.5 font-medium">Origem</th>
                            <th className="text-left px-4 py-2.5 font-medium">Categoria</th>
                            <th className="text-left px-4 py-2.5 font-medium">Descrição</th>
                            <th className="text-left px-4 py-2.5 font-medium">Situação</th>
                            <th className="text-right px-4 py-2.5 font-medium">Valor</th>
                            <th className="text-right px-4 py-2.5 font-medium">Ações</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {filteredExpenses.map((item) => (
                            <tr key={`${item.source}-${item.id}`}>
                              <td className="px-4 py-2.5 tabular-nums">
                                {formatIsoDateBR(item.competenceDate)}
                              </td>
                              <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                                {item.source === 'account_payable'
                                  ? 'Contas a Pagar'
                                  : item.source === 'cash_movement'
                                    ? 'Caixa'
                                    : 'Manual'}
                              </td>
                              <td className="px-4 py-2.5">{item.category}</td>
                              <td className="px-4 py-2.5">
                                <p className="font-medium text-slate-900 dark:text-slate-100">
                                  {item.description}
                                </p>
                                {item.supplierName && (
                                  <p className="text-[11px] text-slate-400">{item.supplierName}</p>
                                )}
                              </td>
                              <td className="px-4 py-2.5">
                                <span
                                  className={`font-semibold ${
                                    item.status === 'paid'
                                      ? 'text-[#10B981]'
                                      : item.status === 'overdue'
                                        ? 'text-[#EF4444]'
                                        : item.status === 'cancelled'
                                          ? 'text-slate-400'
                                          : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {item.status === 'paid'
                                    ? 'Paga'
                                    : item.status === 'overdue'
                                      ? 'Vencida'
                                      : item.status === 'partial'
                                        ? 'Parcial'
                                        : item.status === 'cancelled'
                                          ? 'Cancelada'
                                          : 'Pendente'}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-bold text-[#EF4444]">
                                {formatBRL(item.amount)}
                              </td>
                              <td className="px-4 py-2.5 text-right space-x-1">
                                {item.editable && item.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateEntryStatus(item.id, 'paid')}
                                    className="px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-[#10B981] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                                  >
                                    Pagar
                                  </button>
                                )}
                                {item.editable && item.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateEntryStatus(item.id, 'cancelled')}
                                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#EF4444] cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 6. FLUXO DE CAIXA */}
            {activeSection === 'cashflow' && cashFlow && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Regime de Caixa */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#10B981]">
                        Regime de Caixa (Efetivamente Recebido e Pago)
                      </span>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        Movimentação Financeira Realizada
                      </h2>
                    </div>

                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">Saldo Inicial</span>
                        <span className="tabular-nums font-semibold">
                          {formatBRL(cashFlow.cashBasis.initialBalance)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">
                          (+) Receitas Recebidas (Vendas à vista/Pix/Débito + Manuais)
                        </span>
                        <span className="tabular-nums font-semibold text-[#10B981]">
                          {formatBRL(cashFlow.cashBasis.receivedRevenues)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">
                          (+) Suprimentos / Ajustes de Entrada
                        </span>
                        <span className="tabular-nums font-semibold text-[#10B981]">
                          {formatBRL(cashFlow.cashBasis.transfersAndAdjustmentsIn)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">
                          (-) Despesas Operacionais Pagas
                        </span>
                        <span className="tabular-nums font-semibold text-[#EF4444]">
                          -{formatBRL(cashFlow.cashBasis.paidOperationalExpenses)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">
                          (-) Pagamentos a Fornecedores (Contas a Pagar)
                        </span>
                        <span className="tabular-nums font-semibold text-[#EF4444]">
                          -{formatBRL(cashFlow.cashBasis.paidSuppliers)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">
                          (-) Sangrias / Retiradas / Ajustes de Saída
                        </span>
                        <span className="tabular-nums font-semibold text-[#EF4444]">
                          -{formatBRL(cashFlow.cashBasis.transfersAndAdjustmentsOut)}
                        </span>
                      </div>
                      <div className="pt-3 flex justify-between text-sm font-bold">
                        <span>(=) Saldo Final em Caixa</span>
                        <span
                          className={`tabular-nums ${
                            cashFlow.cashBasis.finalBalanceCents >= 0
                              ? 'text-[#10B981]'
                              : 'text-[#EF4444]'
                          }`}
                        >
                          {formatBRL(cashFlow.cashBasis.finalBalance)}
                        </span>
                      </div>
                    </div>

                    {cashFlow.cashBasis.creditSalesPendingCents > 0 && (
                      <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 flex items-center justify-between text-xs">
                        <span className="text-amber-800 dark:text-amber-300">
                          Vendas em Cartão Crédito (pendentes de liquidação / fora do caixa imediato)
                        </span>
                        <span className="font-bold tabular-nums text-amber-700 dark:text-amber-300">
                          {formatBRL(cashFlow.cashBasis.creditSalesPending)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Regime de Competência */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                        Regime de Competência (Fato Gerador no Período)
                      </span>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        Receitas e Despesas Atribuídas ao Período
                      </h2>
                    </div>

                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">
                          Vendas Totais (inclui Crédito)
                        </span>
                        <span className="tabular-nums font-semibold">
                          {formatBRL(cashFlow.accrualBasis.salesRevenues)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">
                          (+) Outras Receitas (por competência)
                        </span>
                        <span className="tabular-nums font-semibold">
                          {formatBRL(cashFlow.accrualBasis.otherRevenues)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between font-semibold">
                        <span>(=) Total Receitas por Competência</span>
                        <span className="tabular-nums text-[#10B981]">
                          {formatBRL(cashFlow.accrualBasis.revenues)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-600 dark:text-slate-400">
                          (-) Despesas Operacionais (Pagas + Pendentes)
                        </span>
                        <span className="tabular-nums font-semibold text-[#EF4444]">
                          -{formatBRL(cashFlow.accrualBasis.operationalExpenses)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">
                          Parcela ainda pendente de pagamento (Operacional)
                        </span>
                        <span className="tabular-nums text-amber-600 dark:text-amber-400">
                          {formatBRL(cashFlow.accrualBasis.pendingOperationalExpenses)}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">
                          Contas a Pagar (Fornecedores) com vencimento no período
                        </span>
                        <span className="tabular-nums text-amber-600 dark:text-amber-400">
                          {formatBRL(cashFlow.accrualBasis.openPayablesDueInPeriod)}
                        </span>
                      </div>
                      <div className="pt-3 flex justify-between text-sm font-bold">
                        <span>Saldo Operacional Competência (antes do CMV)</span>
                        <span className="tabular-nums text-blue-600 dark:text-blue-400">
                          {formatBRL(cashFlow.accrualBasis.accrualOperatingNetBeforeCogs)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Daily Cash Flow Table */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Movimento Diário (Regime de Caixa)
                    </h3>
                  </div>
                  {cashFlow.dailySeries.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      Nenhuma movimentação financeira no período.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="text-left px-4 py-2.5 font-medium">Data</th>
                            <th className="text-right px-4 py-2.5 font-medium">Entradas</th>
                            <th className="text-right px-4 py-2.5 font-medium">Saídas</th>
                            <th className="text-right px-4 py-2.5 font-medium">Resultado Dia</th>
                            <th className="text-right px-4 py-2.5 font-medium">Saldo Acumulado</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {cashFlow.dailySeries.map((day) => (
                            <tr key={day.date}>
                              <td className="px-4 py-2.5 tabular-nums font-medium">
                                {formatIsoDateBR(day.date)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-[#10B981]">
                                {formatBRL(day.inflows)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-[#EF4444]">
                                {formatBRL(day.outflows)}
                              </td>
                              <td
                                className={`px-4 py-2.5 text-right tabular-nums font-semibold ${
                                  day.netCents >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                                }`}
                              >
                                {formatBRL(day.net)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-bold">
                                {formatBRL(day.runningBalance)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 7. RELATÓRIOS GERENCIAIS */}
            {activeSection === 'reports' && reports && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 overflow-x-auto">
                  {[
                    { id: 'sales', label: 'Vendas' },
                    { id: 'products', label: 'Produtos' },
                    { id: 'financial', label: 'Financeiro' },
                    { id: 'stock', label: 'Estoque' },
                  ].map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setReportSubTab(sub.id as ReportSubTab)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                        reportSubTab === sub.id
                          ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/40 text-[#10B981] font-semibold'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Relatório de {sub.label}
                    </button>
                  ))}
                </div>

                {reportSubTab === 'sales' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs text-slate-500">Faturamento Bruto</p>
                        <p className="text-lg font-bold tabular-nums mt-1">
                          {formatBRL(reports.salesReport.grossRevenue)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs text-slate-500">Descontos</p>
                        <p className="text-lg font-bold tabular-nums text-[#EF4444] mt-1">
                          -{formatBRL(reports.salesReport.discounts)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs text-slate-500">Receita Líquida</p>
                        <p className="text-lg font-bold tabular-nums text-[#10B981] mt-1">
                          {formatBRL(reports.salesReport.netRevenue)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs text-slate-500">Qtd. Vendas</p>
                        <p className="text-lg font-bold tabular-nums mt-1">
                          {reports.salesReport.salesCount}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs text-slate-500">Ticket Médio</p>
                        <p className="text-lg font-bold tabular-nums mt-1">
                          {formatBRL(reports.salesReport.averageTicket)}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                        <h3 className="text-sm font-semibold">Vendas por Forma de Pagamento</h3>
                      </div>
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                          <tr>
                            <th className="text-left px-4 py-2.5 font-medium">Forma</th>
                            <th className="text-right px-4 py-2.5 font-medium">Transações</th>
                            <th className="text-right px-4 py-2.5 font-medium">Total Vendido</th>
                            <th className="text-right px-4 py-2.5 font-medium">Recebido Imediato</th>
                            <th className="text-right px-4 py-2.5 font-medium">A Liquidar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {reports.salesReport.byPaymentMethod.map((m) => (
                            <tr key={m.method}>
                              <td className="px-4 py-2.5 font-medium">{m.method}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums">
                                {m.transactionsCount}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                                {formatBRL(m.sold)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-[#10B981]">
                                {formatBRL(m.receivedImmediately)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-amber-600 dark:text-amber-400">
                                {formatBRL(m.pendingSettlement)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {reportSubTab === 'products' && (
                  <div className="space-y-4">
                    {reports.productsReport.incompleteCostProductsCount > 0 && (
                      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
                        {reports.productsReport.incompleteCostProductsCount} produto(s) vendido(s)
                        não possuem custo unitário cadastrado. O sistema marca custo e margem desses
                        itens como <strong>incompletos</strong> em vez de estimar valores fictícios.
                      </div>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                          <h3 className="text-sm font-semibold">Produtos Mais Vendidos</h3>
                        </div>
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                            <tr>
                              <th className="text-left px-3 py-2 font-medium">Produto</th>
                              <th className="text-right px-3 py-2 font-medium">Qtd.</th>
                              <th className="text-right px-3 py-2 font-medium">Receita Líq.</th>
                              <th className="text-right px-3 py-2 font-medium">Margem Est.</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {reports.productsReport.topSelling.length === 0 ? (
                              <tr>
                                <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                                  Nenhuma venda no período.
                                </td>
                              </tr>
                            ) : (
                              reports.productsReport.topSelling.map((p) => (
                                <tr key={`${p.productId}-${p.productName}`}>
                                  <td className="px-3 py-2 font-medium">
                                    {p.productName}
                                    {p.hasIncompleteCost && (
                                      <span className="block text-[10px] text-amber-600 dark:text-amber-400">
                                        Custo incompleto
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums">{p.qtySold}</td>
                                  <td className="px-3 py-2 text-right tabular-nums">
                                    {formatBRL(p.netRevenue)}
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums">
                                    {p.estimatedMarginPercent !== null
                                      ? `${p.estimatedMarginPercent.toFixed(1)}%`
                                      : 'Incompleto'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                          <h3 className="text-sm font-semibold">Produtos Menos Vendidos</h3>
                        </div>
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                            <tr>
                              <th className="text-left px-3 py-2 font-medium">Produto</th>
                              <th className="text-right px-3 py-2 font-medium">Qtd.</th>
                              <th className="text-right px-3 py-2 font-medium">Receita Líq.</th>
                              <th className="text-right px-3 py-2 font-medium">CMV</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {reports.productsReport.leastSelling.length === 0 ? (
                              <tr>
                                <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                                  Nenhuma venda no período.
                                </td>
                              </tr>
                            ) : (
                              reports.productsReport.leastSelling.map((p) => (
                                <tr key={`${p.productId}-${p.productName}-least`}>
                                  <td className="px-3 py-2 font-medium">{p.productName}</td>
                                  <td className="px-3 py-2 text-right tabular-nums">{p.qtySold}</td>
                                  <td className="px-3 py-2 text-right tabular-nums">
                                    {formatBRL(p.netRevenue)}
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums">
                                    {p.cogs !== null ? formatBRL(p.cogs) : 'Incompleto'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {reportSubTab === 'financial' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <p className="text-xs text-slate-500">Total de Receitas (Competência)</p>
                      <p className="text-xl font-bold tabular-nums text-[#10B981] mt-1">
                        {formatBRL(reports.financialReport.totalRevenuesAccrual)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <p className="text-xs text-slate-500">Despesas Operacionais (Competência)</p>
                      <p className="text-xl font-bold tabular-nums text-[#EF4444] mt-1">
                        {formatBRL(reports.financialReport.totalOperationalExpensesAccrual)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <p className="text-xs text-slate-500">Despesas Operacionais Pendentes</p>
                      <p className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                        {formatBRL(reports.financialReport.pendingOperationalExpenses)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <p className="text-xs text-slate-500">Contas a Pagar em Aberto</p>
                      <p className="text-xl font-bold tabular-nums mt-1">
                        {formatBRL(reports.financialReport.openPayablesTotal)}
                      </p>
                      <p className="text-[11px] text-[#EF4444] mt-1 tabular-nums">
                        Vencidas: {formatBRL(reports.financialReport.overduePayablesTotal)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <p className="text-xs text-slate-500">Fluxo Líquido do Período (Caixa)</p>
                      <p className="text-xl font-bold tabular-nums mt-1">
                        {formatBRL(reports.financialReport.cashFlowNetInPeriod)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                      <p className="text-xs text-slate-500">Resultado Operacional Estimado</p>
                      <p
                        className={`text-xl font-bold tabular-nums mt-1 ${
                          reports.financialReport.estimatedOperatingResultCents >= 0
                            ? 'text-[#10B981]'
                            : 'text-[#EF4444]'
                        }`}
                      >
                        {formatBRL(reports.financialReport.estimatedOperatingResult)}
                      </p>
                    </div>
                  </div>
                )}

                {reportSubTab === 'stock' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs text-slate-500">Valor do Estoque (Custo)</p>
                        <p className="text-xl font-bold tabular-nums mt-1">
                          {formatBRL(reports.stockReport.estimatedInventoryCost)}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          {reports.stockReport.unknownCostProductsCount} sem custo
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs text-slate-500">Valor em Preço de Venda</p>
                        <p className="text-xl font-bold tabular-nums text-[#10B981] mt-1">
                          {formatBRL(reports.stockReport.estimatedInventorySale)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs text-slate-500">Estoque Baixo</p>
                        <p className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                          {reports.stockReport.lowStockCount}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                        <p className="text-xs text-slate-500">Produtos Esgotados</p>
                        <p className="text-xl font-bold tabular-nums text-[#EF4444] mt-1">
                          {reports.stockReport.outOfStockCount}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                          <h3 className="text-sm font-semibold">Produtos Mais Movimentados</h3>
                        </div>
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                            <tr>
                              <th className="text-left px-3 py-2 font-medium">Produto</th>
                              <th className="text-right px-3 py-2 font-medium">Movs.</th>
                              <th className="text-right px-3 py-2 font-medium">Entradas</th>
                              <th className="text-right px-3 py-2 font-medium">Saídas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {reports.stockReport.mostMovedProducts.length === 0 ? (
                              <tr>
                                <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                                  Nenhuma movimentação de estoque no período.
                                </td>
                              </tr>
                            ) : (
                              reports.stockReport.mostMovedProducts.map((m) => (
                                <tr key={m.productId}>
                                  <td className="px-3 py-2 font-medium">{m.productName}</td>
                                  <td className="px-3 py-2 text-right tabular-nums">
                                    {m.movementsCount}
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums text-[#10B981]">
                                    +{m.totalEntriesQty}
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums text-[#EF4444]">
                                    -{m.totalExitsQty}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                          <h3 className="text-sm font-semibold">
                            Alertas (Estoque Baixo e Esgotados)
                          </h3>
                        </div>
                        <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
                          {reports.stockReport.outOfStockProducts.length === 0 &&
                          reports.stockReport.lowStockProducts.length === 0 ? (
                            <p className="p-6 text-center text-xs text-slate-400">
                              Nenhum produto em situação crítica de estoque.
                            </p>
                          ) : (
                            <>
                              {reports.stockReport.outOfStockProducts.map((p) => (
                                <div
                                  key={p.id}
                                  className="px-4 py-2.5 flex items-center justify-between text-xs"
                                >
                                  <span className="font-medium">{p.name}</span>
                                  <span className="font-semibold text-[#EF4444] tabular-nums">
                                    Esgotado (0 {p.unit})
                                  </span>
                                </div>
                              ))}
                              {reports.stockReport.lowStockProducts.map((p) => (
                                <div
                                  key={p.id}
                                  className="px-4 py-2.5 flex items-center justify-between text-xs"
                                >
                                  <span className="font-medium">{p.name}</span>
                                  <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                                    {p.stock} / mín. {p.minStock} {p.unit}
                                  </span>
                                </div>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 8. RESULTADO GERENCIAL (DRE) */}
            {activeSection === 'dre' && dre && (
              <div className="space-y-4">
                {!dre.isCogsComplete && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-300 space-y-1.5">
                    <p className="font-semibold">
                      Atenção: apuração parcial do CMV ({dre.costCoveragePercent.toFixed(1)}% das
                      unidades vendidas possuem custo cadastrado)
                    </p>
                    <p>
                      {dre.uncostedUnits} unidade(s) vendida(s) não têm preço de custo informado; o
                      sistema não inventa custos fictícios. Cadastre o custo dos produtos abaixo
                      para lucro bruto e resultado operacional completos:
                    </p>
                    <p className="text-[11px] font-medium">
                      {dre.uncostedProducts
                        .map((u) => `${u.productName} (${u.qty} un.)`)
                        .join(' · ')}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                          Demonstrativo Gerencial de Resultado (DRE)
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          CMV calculado exclusivamente pelos produtos vendidos (não confunde compras
                          de estoque com despesa operacional).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => triggerReportPrint(null)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                      >
                        Imprimir DRE
                      </button>
                    </div>

                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                      <div className="px-5 py-3 flex items-center justify-between">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          1. Faturamento Bruto
                        </span>
                        <span className="tabular-nums font-semibold">
                          {formatBRL(dre.grossRevenue)}
                        </span>
                      </div>
                      <div className="px-5 py-3 flex items-center justify-between">
                        <span className="text-slate-600 dark:text-slate-400">2. (-) Descontos</span>
                        <span className="tabular-nums text-[#EF4444]">
                          -{formatBRL(dre.discounts)}
                        </span>
                      </div>
                      <div className="px-5 py-3 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/50">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          3. (=) Receita Líquida
                        </span>
                        <span className="tabular-nums font-bold text-[#10B981]">
                          {formatBRL(dre.netRevenue)}
                        </span>
                      </div>
                      <div className="px-5 py-3 flex items-center justify-between">
                        <div>
                          <span className="text-slate-600 dark:text-slate-400">
                            4. (-) Custo dos Produtos Vendidos (CMV)
                          </span>
                          {!dre.isCogsComplete && (
                            <span className="ml-2 text-[11px] text-amber-600 dark:text-amber-400">
                              (Parcial)
                            </span>
                          )}
                        </div>
                        <span className="tabular-nums text-[#EF4444]">
                          -{formatBRL(dre.cogs)}
                        </span>
                      </div>
                      <div className="px-5 py-3 flex items-center justify-between bg-slate-50/70 dark:bg-slate-950/50">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          5. (=) Lucro Bruto{' '}
                          {dre.grossMarginPercent !== null && (
                            <span className="text-xs font-normal text-slate-500">
                              ({dre.grossMarginPercent.toFixed(1)}%)
                            </span>
                          )}
                        </span>
                        <span className="tabular-nums font-bold">
                          {formatBRL(dre.grossProfit)}
                        </span>
                      </div>
                      <div className="px-5 py-3 flex items-center justify-between">
                        <span className="text-slate-600 dark:text-slate-400">
                          6. (-) Despesas Operacionais
                        </span>
                        <span className="tabular-nums text-[#EF4444]">
                          -{formatBRL(dre.operatingExpenses)}
                        </span>
                      </div>
                      <div className="px-5 py-4 flex items-center justify-between bg-emerald-50/40 dark:bg-emerald-950/20">
                        <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                          7. (=) Resultado Operacional Estimado{' '}
                          {dre.operatingMarginPercent !== null && (
                            <span className="text-xs font-normal text-slate-500">
                              ({dre.operatingMarginPercent.toFixed(1)}%)
                            </span>
                          )}
                        </span>
                        <span
                          className={`text-lg font-bold tabular-nums ${
                            dre.operatingResultCents >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }`}
                        >
                          {formatBRL(dre.operatingResult)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Breakdown of Operational Expenses by Category */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Despesas Operacionais por Categoria
                    </h3>
                    {dre.operatingExpensesByCategory.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Nenhuma despesa operacional lançada no período.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {dre.operatingExpensesByCategory.map((cat) => (
                          <div key={cat.category} className="flex items-center justify-between text-xs">
                            <span className="text-slate-700 dark:text-slate-300">{cat.category}</span>
                            <span className="tabular-nums font-semibold text-[#EF4444]">
                              {formatBRL(cat.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 9. METAS & COMISSÕES */}
            {activeSection === 'goals' && (
              <GoalsCommissionsPanel
                products={products}
                operators={operators}
                activeOperator={activeOperator}
                onNotify={onNotify}
              />
            )}
          </>
        )}

        {/* Modals */}
        <OpenCashSessionModal
          isOpen={isOpenCashModal}
          onClose={() => setIsOpenCashModal(false)}
          onOpened={() => {
            void loadAll();
          }}
          onNotify={onNotify}
        />

        <CloseCashSessionModal
          isOpen={isCloseCashModal}
          session={activeSession}
          onClose={() => setIsCloseCashModal(false)}
          onClosed={(closed) => {
            setDetailSession(closed);
            void loadAll();
          }}
          onNotify={onNotify}
        />

        <CashMovementModal
          isOpen={Boolean(movementModalType)}
          session={activeSession}
          initialType={movementModalType ?? 'supply'}
          onClose={() => setMovementModalType(null)}
          onCreated={() => {
            void loadAll();
          }}
          onNotify={onNotify}
        />

        <CashSessionDetailModal
          session={detailSession}
          onClose={() => setDetailSession(null)}
          onPrintSession={(sess) => triggerReportPrint(sess)}
        />

        <FinancialEntryModal
          isOpen={Boolean(financialModalType)}
          entryType={financialModalType ?? 'expense'}
          onClose={() => setFinancialModalType(null)}
          onSaved={() => {
            void loadAll();
          }}
          onNotify={onNotify}
        />
      </div>

      {/* Print-friendly A4 Report View */}
      <div id="report-print-area" className="report-print-page">
        {printSessionTarget ? (
          <div className="space-y-4">
            <h1 className="text-lg font-bold">
              PDV Pessoal — Relatório de Sessão de Caixa ({printSessionTarget.id})
            </h1>
            <p className="text-xs">
              Abertura: {formatDateTime(printSessionTarget.openedAt)} ({printSessionTarget.openedBy})
              {printSessionTarget.closedAt
                ? ` | Fechamento: ${formatDateTime(printSessionTarget.closedAt)} (${printSessionTarget.closedBy})`
                : ' | Status: Aberto'}
            </p>
            <table className="w-full border-collapse text-xs">
              <tbody>
                <tr>
                  <td className="border p-1.5">Saldo Inicial</td>
                  <td className="border p-1.5 text-right">{formatBRL(printSessionTarget.openingBalance)}</td>
                </tr>
                <tr>
                  <td className="border p-1.5">Vendas em Dinheiro</td>
                  <td className="border p-1.5 text-right">{formatBRL(printSessionTarget.cashSales)}</td>
                </tr>
                <tr>
                  <td className="border p-1.5">Pix / Débito / Crédito</td>
                  <td className="border p-1.5 text-right">
                    {formatBRL(printSessionTarget.pixSales)} / {formatBRL(printSessionTarget.debitSales)} /{' '}
                    {formatBRL(printSessionTarget.creditSales)}
                  </td>
                </tr>
                <tr>
                  <td className="border p-1.5">Suprimentos / Sangrias / Despesas</td>
                  <td className="border p-1.5 text-right">
                    +{formatBRL(printSessionTarget.supplies)} / -{formatBRL(printSessionTarget.bleeds)} / -
                    {formatBRL(printSessionTarget.cashExpenses)}
                  </td>
                </tr>
                <tr>
                  <td className="border p-1.5 font-bold">Saldo Esperado em Dinheiro</td>
                  <td className="border p-1.5 text-right font-bold">
                    {formatBRL(printSessionTarget.expectedCash)}
                  </td>
                </tr>
                {printSessionTarget.countedCash !== null && (
                  <tr>
                    <td className="border p-1.5 font-bold">Contado Físico / Diferença</td>
                    <td className="border p-1.5 text-right font-bold">
                      {formatBRL(printSessionTarget.countedCash)} ({formatBRL(printSessionTarget.difference ?? 0)})
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-4">
            <h1 className="text-lg font-bold">PDV Pessoal — Relatório Gerencial e Financeiro</h1>
            {dre && (
              <p className="text-xs">
                Período: {formatIsoDateBR(dre.startDate)} até {formatIsoDateBR(dre.endDate)}
              </p>
            )}
            {dre && (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="border p-1.5 text-left">DRE Gerencial</th>
                    <th className="border p-1.5 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border p-1.5">1. Faturamento Bruto</td>
                    <td className="border p-1.5 text-right">{formatBRL(dre.grossRevenue)}</td>
                  </tr>
                  <tr>
                    <td className="border p-1.5">2. (-) Descontos</td>
                    <td className="border p-1.5 text-right">-{formatBRL(dre.discounts)}</td>
                  </tr>
                  <tr>
                    <td className="border p-1.5 font-bold">3. (=) Receita Líquida</td>
                    <td className="border p-1.5 text-right font-bold">{formatBRL(dre.netRevenue)}</td>
                  </tr>
                  <tr>
                    <td className="border p-1.5">4. (-) CMV</td>
                    <td className="border p-1.5 text-right">-{formatBRL(dre.cogs)}</td>
                  </tr>
                  <tr>
                    <td className="border p-1.5 font-bold">5. (=) Lucro Bruto</td>
                    <td className="border p-1.5 text-right font-bold">{formatBRL(dre.grossProfit)}</td>
                  </tr>
                  <tr>
                    <td className="border p-1.5">6. (-) Despesas Operacionais</td>
                    <td className="border p-1.5 text-right">-{formatBRL(dre.operatingExpenses)}</td>
                  </tr>
                  <tr>
                    <td className="border p-1.5 font-bold">7. (=) Resultado Operacional Estimado</td>
                    <td className="border p-1.5 text-right font-bold">{formatBRL(dre.operatingResult)}</td>
                  </tr>
                </tbody>
              </table>
            )}
            {cashFlow && (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="border p-1.5 text-left">Fluxo de Caixa (Regime de Caixa)</th>
                    <th className="border p-1.5 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border p-1.5">Saldo Inicial</td>
                    <td className="border p-1.5 text-right">{formatBRL(cashFlow.cashBasis.initialBalance)}</td>
                  </tr>
                  <tr>
                    <td className="border p-1.5">Entradas Totais</td>
                    <td className="border p-1.5 text-right">{formatBRL(cashFlow.cashBasis.totalInflows)}</td>
                  </tr>
                  <tr>
                    <td className="border p-1.5">Saídas Totais</td>
                    <td className="border p-1.5 text-right">-{formatBRL(cashFlow.cashBasis.totalOutflows)}</td>
                  </tr>
                  <tr>
                    <td className="border p-1.5 font-bold">Saldo Final</td>
                    <td className="border p-1.5 text-right font-bold">{formatBRL(cashFlow.cashBasis.finalBalance)}</td>
                  </tr>
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </>
  );
}

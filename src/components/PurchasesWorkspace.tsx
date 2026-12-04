import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import type {
  AccountPayable,
  EffectivePayableStatus,
  PayablesSummary,
  Product,
  Purchase,
  PurchaseReturn,
  Supplier,
} from '../types';
import { formatBRL, formatDateTime } from '../utils/formatters';
import {
  CreatePayableModal,
  PayableSettlementModal,
} from './PayableSettlementModal';
import { PurchaseModal } from './PurchaseModal';
import { PurchaseReturnModal } from './PurchaseReturnModal';
import { ReceivePurchaseModal } from './ReceivePurchaseModal';
import { SupplierModal } from './SupplierModal';

interface PurchasesWorkspaceProps {
  products: Product[];
  onInventoryChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onOverdueCountChange?: (count: number) => void;
}

type SubTab = 'purchases' | 'suppliers' | 'payables' | 'returns';

const EMPTY_PAYABLES_SUMMARY: PayablesSummary = {
  referenceDate: '',
  totalOpenCents: 0,
  totalOpen: 0,
  totalPendingNotOverdueCents: 0,
  totalPendingNotOverdue: 0,
  totalOverdueCents: 0,
  totalOverdue: 0,
  totalPaidCents: 0,
  totalPaid: 0,
  totalCreditedCents: 0,
  totalCredited: 0,
  pendingCount: 0,
  partialCount: 0,
  overdueCount: 0,
  paidCount: 0,
  bySupplier: [],
};

const PURCHASE_STATUS_MAP: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Rascunho', cls: 'text-amber-600 dark:text-amber-400' },
  received: { label: 'Recebida', cls: 'text-[#10B981]' },
  cancelled: { label: 'Cancelada', cls: 'text-[#EF4444]' },
};

const PAYABLE_STATUS_MAP: Record<EffectivePayableStatus, { label: string; cls: string }> = {
  pending: { label: 'Pendente', cls: 'text-slate-700 dark:text-slate-300' },
  partial: { label: 'Parcialmente Paga', cls: 'text-amber-600 dark:text-amber-400' },
  overdue: { label: 'Vencida', cls: 'text-[#EF4444] font-semibold' },
  paid: { label: 'Paga', cls: 'text-[#10B981]' },
  cancelled: { label: 'Cancelada', cls: 'text-slate-400' },
};

const SETTLEMENT_LABELS: Record<string, string> = {
  payable_deduction: 'Abatimento em Contas',
  supplier_credit: 'Crédito com Fornecedor',
  refund_received: 'Reembolso Recebido',
};

function formatIsoDateBR(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate;
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function PurchasesWorkspace({
  products,
  onInventoryChanged,
  onNotify,
  onOverdueCountChange,
}: PurchasesWorkspaceProps) {
  const [subTab, setSubTab] = useState<SubTab>('purchases');
  const [isLoading, setIsLoading] = useState(true);

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [payables, setPayables] = useState<AccountPayable[]>([]);
  const [payablesSummary, setPayablesSummary] =
    useState<PayablesSummary>(EMPTY_PAYABLES_SUMMARY);
  const [returns, setReturns] = useState<PurchaseReturn[]>([]);

  // Filters
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [purchaseStatusFilter, setPurchaseStatusFilter] = useState<
    'all' | 'draft' | 'received' | 'cancelled'
  >('all');
  const [purchaseSupplierFilter, setPurchaseSupplierFilter] = useState('all');

  const [supplierSearch, setSupplierSearch] = useState('');
  const [supplierStatusFilter, setSupplierStatusFilter] = useState<
    'all' | 'active' | 'inactive'
  >('all');
  const [confirmDeleteSupplierId, setConfirmDeleteSupplierId] = useState<string | null>(null);

  const [payableStatusFilter, setPayableStatusFilter] = useState<
    'all' | EffectivePayableStatus
  >('all');
  const [payableSupplierFilter, setPayableSupplierFilter] = useState('all');
  const [payableDueStart, setPayableDueStart] = useState('');
  const [payableDueEnd, setPayableDueEnd] = useState('');
  const [payableSearch, setPayableSearch] = useState('');
  const [showSupplierReport, setShowSupplierReport] = useState(false);

  const [confirmDeletePurchaseId, setConfirmDeletePurchaseId] = useState<string | null>(null);

  // Modals
  const [supplierModalState, setSupplierModalState] = useState<{
    isOpen: boolean;
    supplier: Supplier | null;
    initialTab: 'form' | 'history';
  }>({ isOpen: false, supplier: null, initialTab: 'form' });

  const [purchaseModalState, setPurchaseModalState] = useState<{
    isOpen: boolean;
    purchase: Purchase | null;
  }>({ isOpen: false, purchase: null });

  const [receivePurchaseTarget, setReceivePurchaseTarget] = useState<Purchase | null>(null);
  const [detailPurchaseTarget, setDetailPurchaseTarget] = useState<Purchase | null>(null);
  const [payableTarget, setPayableTarget] = useState<AccountPayable | null>(null);
  const [isCreatePayableOpen, setIsCreatePayableOpen] = useState(false);
  const [returnModalState, setReturnModalState] = useState<{
    isOpen: boolean;
    purchase: Purchase | null;
  }>({ isOpen: false, purchase: null });

  const loadAllData = useCallback(async () => {
    try {
      const [supList, purList, payList, paySum, retList] = await Promise.all([
        api.fetchSuppliers({ status: 'all' }),
        api.fetchPurchases({ status: 'all' }),
        api.fetchPayables({ status: 'all' }),
        api.fetchPayablesSummary(),
        api.fetchPurchaseReturns(),
      ]);
      setSuppliers(supList);
      setPurchases(purList);
      setPayables(payList);
      setPayablesSummary(paySum);
      setReturns(retList);
      onOverdueCountChange?.(paySum.overdueCount);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Erro ao carregar módulo de compras e contas a pagar.';
      onNotify('error', msg);
    } finally {
      setIsLoading(false);
    }
  }, [onNotify, onOverdueCountChange]);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  const handleDataAndInventoryUpdated = useCallback(async () => {
    await Promise.all([loadAllData(), onInventoryChanged()]);
  }, [loadAllData, onInventoryChanged]);

  // Derived Filtered Lists
  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (supplierStatusFilter === 'active' && !s.active) return false;
      if (supplierStatusFilter === 'inactive' && s.active) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.tradeName.toLowerCase().includes(q) ||
        s.document.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [suppliers, supplierSearch, supplierStatusFilter]);

  const filteredPurchases = useMemo(() => {
    const q = purchaseSearch.trim().toLowerCase();
    return purchases.filter((p) => {
      if (purchaseStatusFilter !== 'all' && p.status !== purchaseStatusFilter) return false;
      if (purchaseSupplierFilter !== 'all' && p.supplierId !== purchaseSupplierFilter)
        return false;
      if (!q) return true;
      return (
        p.supplierName.toLowerCase().includes(q) ||
        p.documentNumber.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.items.some((it) => it.productName.toLowerCase().includes(q))
      );
    });
  }, [purchases, purchaseSearch, purchaseStatusFilter, purchaseSupplierFilter]);

  const filteredPayables = useMemo(() => {
    const q = payableSearch.trim().toLowerCase();
    return payables.filter((ap) => {
      if (payableStatusFilter !== 'all' && ap.effectiveStatus !== payableStatusFilter)
        return false;
      if (payableSupplierFilter !== 'all' && ap.supplierId !== payableSupplierFilter)
        return false;
      if (payableDueStart && ap.dueDate < payableDueStart) return false;
      if (payableDueEnd && ap.dueDate > payableDueEnd) return false;
      if (!q) return true;
      return (
        ap.supplierName.toLowerCase().includes(q) ||
        ap.description.toLowerCase().includes(q) ||
        ap.documentNumber.toLowerCase().includes(q)
      );
    });
  }, [
    payables,
    payableStatusFilter,
    payableSupplierFilter,
    payableDueStart,
    payableDueEnd,
    payableSearch,
  ]);

  const returnablePurchases = useMemo(
    () =>
      purchases.filter(
        (p) =>
          p.status === 'received' && p.items.some((it) => it.availableToReturnQty > 0)
      ),
    [purchases]
  );

  const handleToggleSupplierActive = async (sup: Supplier) => {
    try {
      await api.updateSupplier(sup.id, { active: !sup.active });
      await loadAllData();
      onNotify(
        sup.active ? 'info' : 'success',
        sup.active
          ? `Fornecedor "${sup.name}" inativado.`
          : `Fornecedor "${sup.name}" reativado.`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao alterar status.'
      );
    }
  };

  const handleHardDeleteSupplier = async (sup: Supplier) => {
    try {
      await api.deleteSupplier(sup.id, { hard: true });
      setConfirmDeleteSupplierId(null);
      await loadAllData();
      onNotify('info', `Fornecedor "${sup.name}" excluído.`);
    } catch (err) {
      setConfirmDeleteSupplierId(null);
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao excluir fornecedor.'
      );
    }
  };

  const handleDeleteDraftPurchase = async (purchase: Purchase) => {
    try {
      await api.deletePurchase(purchase.id, 'delete');
      setConfirmDeletePurchaseId(null);
      await loadAllData();
      onNotify('info', 'Rascunho de compra removido.');
    } catch (err) {
      setConfirmDeletePurchaseId(null);
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao excluir rascunho.'
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Compras, Fornecedores e Contas a Pagar
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Gestão de suprimentos, entrada transacional no estoque, títulos financeiros e devoluções
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              setSupplierModalState({ isOpen: true, supplier: null, initialTab: 'form' })
            }
            className="px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap"
          >
            <i className="fa-solid fa-truck-field text-xs" aria-hidden="true" />
            <span>Novo Fornecedor</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (suppliers.filter((s) => s.active).length === 0) {
                onNotify('info', 'Cadastre um fornecedor ativo antes de registrar uma compra.');
                setSupplierModalState({ isOpen: true, supplier: null, initialTab: 'form' });
                return;
              }
              setPurchaseModalState({ isOpen: true, purchase: null });
            }}
            className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap"
          >
            <i className="fa-solid fa-plus text-xs" aria-hidden="true" />
            <span>Nova Compra</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => {
            setSubTab('payables');
            setPayableStatusFilter('all');
          }}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#10B981] p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total a Pagar (Em Aberto)
            </span>
            <i className="fa-solid fa-file-invoice-dollar text-xs text-amber-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatBRL(payablesSummary.totalOpen)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {payablesSummary.pendingCount + payablesSummary.partialCount} no prazo ·{' '}
            {payablesSummary.overdueCount} vencidos
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('payables');
            setPayableStatusFilter('overdue');
          }}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#EF4444] p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Títulos Vencidos
            </span>
            <i className="fa-solid fa-triangle-exclamation text-xs text-[#EF4444]" aria-hidden="true" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              payablesSummary.totalOverdueCents > 0
                ? 'text-[#EF4444]'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatBRL(payablesSummary.totalOverdue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {payablesSummary.overdueCount}{' '}
            {payablesSummary.overdueCount === 1 ? 'conta vencida' : 'contas vencidas'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('payables');
            setPayableStatusFilter('paid');
          }}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#10B981] p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Pago / Abatido
            </span>
            <i className="fa-solid fa-circle-check text-xs text-[#10B981]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-[#10B981]">
            {formatBRL(payablesSummary.totalPaid)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {payablesSummary.paidCount} quitados · Abatimentos:{' '}
            {formatBRL(payablesSummary.totalCredited)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('purchases')}
          className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Compras & Fornecedores
            </span>
            <i className="fa-solid fa-boxes-packing text-xs text-slate-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {purchases.filter((p) => p.status === 'received').length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {purchases.filter((p) => p.status === 'draft').length} rascunhos ·{' '}
            {suppliers.filter((s) => s.active).length} fornecedores ativos
          </p>
        </button>
      </div>

      {/* Main Sub-Tabs Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 overflow-x-auto">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setSubTab('purchases')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'purchases'
                  ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Compras ({purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('suppliers')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'suppliers'
                  ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Fornecedores ({suppliers.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('payables')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'payables'
                  ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Contas a Pagar ({payables.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('returns')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'returns'
                  ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Devoluções ({returns.length})
            </button>
          </div>
        </div>

        {/* SUB-TAB 1: COMPRAS */}
        {subTab === 'purchases' && (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-5 relative">
                <i
                  className="fa-solid fa-magnifying-glass text-xs text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={purchaseSearch}
                  onChange={(e) => setPurchaseSearch(e.target.value)}
                  placeholder="Buscar por fornecedor, nota/documento ou produto..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-4">
                <select
                  value={purchaseSupplierFilter}
                  onChange={(e) => setPurchaseSupplierFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="all">Todos os fornecedores</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <select
                  value={purchaseStatusFilter}
                  onChange={(e) =>
                    setPurchaseStatusFilter(
                      e.target.value as 'all' | 'draft' | 'received' | 'cancelled'
                    )
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="all">Situação: Todas</option>
                  <option value="draft">Rascunhos</option>
                  <option value="received">Recebidas</option>
                  <option value="cancelled">Canceladas</option>
                </select>
              </div>
            </div>

            {isLoading ? (
              <div className="py-12 text-center text-sm text-slate-500">Carregando compras...</div>
            ) : filteredPurchases.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma compra encontrada. Clique em &ldquo;Nova Compra&rdquo; para iniciar.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Data / Recebimento</th>
                      <th className="py-3 px-4">Fornecedor</th>
                      <th className="py-3 px-4">Nota / Doc.</th>
                      <th className="py-3 px-4">Itens</th>
                      <th className="py-3 px-4">Condição</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4">Situação</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredPurchases.map((pur) => {
                      const st = PURCHASE_STATUS_MAP[pur.status] ?? {
                        label: pur.status,
                        cls: 'text-slate-500',
                      };
                      const canReturn =
                        pur.status === 'received' &&
                        pur.items.some((it) => it.availableToReturnQty > 0);

                      return (
                        <tr key={pur.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4 whitespace-nowrap tabular-nums text-xs text-slate-600 dark:text-slate-300">
                            <div>{formatDateTime(pur.purchaseDate)}</div>
                            {pur.receivedAt && (
                              <div className="text-[11px] text-[#10B981]">
                                Rec.: {formatDateTime(pur.receivedAt)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                            {pur.supplierName}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {pur.documentNumber || '—'}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            {pur.items.length} {pur.items.length === 1 ? 'item' : 'itens'} (
                            {pur.items.reduce((acc, it) => acc + it.qty, 0)} un.)
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {pur.paymentMode === 'installments'
                              ? `${pur.installmentsCount}x a prazo`
                              : 'À vista'}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatBRL(pur.total)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold">
                            <span className={st.cls}>{st.label}</span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {confirmDeletePurchaseId === pur.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteDraftPurchase(pur)}
                                  className="px-2 py-1 text-xs font-semibold rounded bg-[#EF4444] text-white cursor-pointer"
                                >
                                  Excluir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePurchaseId(null)}
                                  className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDetailPurchaseTarget(pur)}
                                  className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Detalhes
                                </button>

                                {pur.status === 'draft' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setReceivePurchaseTarget(pur)}
                                      className="px-2.5 py-1 text-xs font-semibold rounded bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer"
                                    >
                                      Receber
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPurchaseModalState({ isOpen: true, purchase: pur })
                                      }
                                      title="Editar rascunho"
                                      className="h-7 w-7 inline-flex items-center justify-center rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      <i className="fa-solid fa-pen-to-square text-xs" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeletePurchaseId(pur.id)}
                                      title="Excluir rascunho"
                                      className="h-7 w-7 inline-flex items-center justify-center rounded text-slate-500 hover:text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                    >
                                      <i className="fa-solid fa-trash text-xs" aria-hidden="true" />
                                    </button>
                                  </>
                                )}

                                {canReturn && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReturnModalState({ isOpen: true, purchase: pur })
                                    }
                                    className="px-2.5 py-1 text-xs font-medium rounded border border-red-200 dark:border-red-900/60 text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                                  >
                                    Devolver
                                  </button>
                                )}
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
        )}

        {/* SUB-TAB 2: FORNECEDORES */}
        {subTab === 'suppliers' && (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8 relative">
                <i
                  className="fa-solid fa-magnifying-glass text-xs text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={supplierSearch}
                  onChange={(e) => setSupplierSearch(e.target.value)}
                  placeholder="Buscar por nome, fantasia, CPF/CNPJ, telefone ou e-mail..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#10B981] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-4">
                <select
                  value={supplierStatusFilter}
                  onChange={(e) =>
                    setSupplierStatusFilter(e.target.value as 'all' | 'active' | 'inactive')
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="all">Todos os fornecedores</option>
                  <option value="active">Somente Ativos</option>
                  <option value="inactive">Somente Inativos</option>
                </select>
              </div>
            </div>

            {filteredSuppliers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhum fornecedor encontrado.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Fornecedor</th>
                      <th className="py-3 px-4">CPF / CNPJ</th>
                      <th className="py-3 px-4">Contatos</th>
                      <th className="py-3 px-4">Cidade / UF</th>
                      <th className="py-3 px-4 text-right">Compras</th>
                      <th className="py-3 px-4 text-right">Em Aberto</th>
                      <th className="py-3 px-4">Situação</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredSuppliers.map((sup) => (
                      <tr
                        key={sup.id}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                          !sup.active ? 'opacity-65' : ''
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {sup.name}
                          </div>
                          {sup.tradeName && (
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {sup.tradeName}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {sup.document || '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <div>{sup.whatsapp || sup.phone || '—'}</div>
                          {sup.email && (
                            <div className="text-slate-400 truncate max-w-[180px]">
                              {sup.email}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {sup.addressCity
                            ? `${sup.addressCity}${sup.addressState ? `/${sup.addressState}` : ''}`
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-xs whitespace-nowrap">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatBRL(sup.totalPurchased)}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {sup.receivedPurchasesCount} recebidas
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-semibold whitespace-nowrap">
                          <span
                            className={
                              sup.openPayableCents > 0
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {formatBRL(sup.openPayable)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                          <span className={sup.active ? 'text-[#10B981]' : 'text-slate-500'}>
                            {sup.active ? 'Ativo' : 'Inativo'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {confirmDeleteSupplierId === sup.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleHardDeleteSupplier(sup)}
                                className="px-2 py-1 text-xs font-semibold rounded bg-[#EF4444] text-white cursor-pointer"
                              >
                                Excluir
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSupplierId(null)}
                                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                Não
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setSupplierModalState({
                                    isOpen: true,
                                    supplier: sup,
                                    initialTab: 'history',
                                  })
                                }
                                title="Histórico de compras"
                                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <i className="fa-solid fa-clock-rotate-left text-xs" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSupplierModalState({
                                    isOpen: true,
                                    supplier: sup,
                                    initialTab: 'form',
                                  })
                                }
                                title="Editar fornecedor"
                                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <i className="fa-solid fa-pen-to-square text-xs" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleSupplierActive(sup)}
                                title={sup.active ? 'Inativar fornecedor' : 'Reativar fornecedor'}
                                className={`h-8 w-8 inline-flex items-center justify-center rounded-md cursor-pointer ${
                                  sup.active
                                    ? 'text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                                    : 'text-[#10B981] hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                }`}
                              >
                                <i
                                  className={`fa-solid ${sup.active ? 'fa-toggle-on' : 'fa-toggle-off'} text-sm`}
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSupplierId(sup.id)}
                                title="Excluir fornecedor"
                                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-[#EF4444] hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              >
                                <i className="fa-solid fa-trash text-xs" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 3: CONTAS A PAGAR */}
        {subTab === 'payables' && (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 flex-1">
                <input
                  type="text"
                  value={payableSearch}
                  onChange={(e) => setPayableSearch(e.target.value)}
                  placeholder="Buscar descrição ou doc..."
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
                <select
                  value={payableStatusFilter}
                  onChange={(e) =>
                    setPayableStatusFilter(e.target.value as 'all' | EffectivePayableStatus)
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="all">Todas as situações</option>
                  <option value="pending">Pendentes</option>
                  <option value="partial">Parcialmente Pagas</option>
                  <option value="overdue">Vencidas</option>
                  <option value="paid">Pagas</option>
                </select>
                <select
                  value={payableSupplierFilter}
                  onChange={(e) => setPayableSupplierFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  <option value="all">Todos os fornecedores</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={payableDueStart}
                  onChange={(e) => setPayableDueStart(e.target.value)}
                  title="Vencimento inicial"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
                <input
                  type="date"
                  value={payableDueEnd}
                  onChange={(e) => setPayableDueEnd(e.target.value)}
                  title="Vencimento final"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSupplierReport((prev) => !prev)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    showSupplierReport
                      ? 'border-[#10B981] bg-emerald-50/70 dark:bg-emerald-950/30 text-[#10B981]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <i className="fa-solid fa-chart-pie mr-1.5" aria-hidden="true" />
                  Relatório por Fornecedor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (suppliers.length === 0) {
                      onNotify('info', 'Cadastre um fornecedor antes de criar uma conta avulsa.');
                      return;
                    }
                    setIsCreatePayableOpen(true);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer whitespace-nowrap"
                >
                  + Conta Avulsa
                </button>
              </div>
            </div>

            {showSupplierReport && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Relatório Consolidado de Contas a Pagar por Fornecedor
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Data base: {formatIsoDateBR(payablesSummary.referenceDate)}
                  </span>
                </div>
                {payablesSummary.bySupplier.length === 0 ? (
                  <p className="text-xs text-slate-500">Sem títulos cadastrados ainda.</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="py-2 px-3">Fornecedor</th>
                          <th className="py-2 px-3 text-right">Títulos</th>
                          <th className="py-2 px-3 text-right">Em Aberto</th>
                          <th className="py-2 px-3 text-right">Vencido</th>
                          <th className="py-2 px-3 text-right">Total Pago</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {payablesSummary.bySupplier.map((row) => (
                          <tr key={row.supplierId}>
                            <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                              {row.supplierName}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums">{row.titlesCount}</td>
                            <td className="py-2 px-3 text-right tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                              {formatBRL(row.open)}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#EF4444]">
                              {formatBRL(row.overdue)}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-[#10B981]">
                              {formatBRL(row.paid)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {filteredPayables.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma conta a pagar encontrada para os filtros selecionados.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Vencimento</th>
                      <th className="py-3 px-4">Fornecedor</th>
                      <th className="py-3 px-4">Descrição / Doc.</th>
                      <th className="py-3 px-4 text-right">Original</th>
                      <th className="py-3 px-4 text-right">Pago / Abatido</th>
                      <th className="py-3 px-4 text-right">Saldo</th>
                      <th className="py-3 px-4">Situação</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredPayables.map((ap) => {
                      const st = PAYABLE_STATUS_MAP[ap.effectiveStatus];
                      const canSettle =
                        ap.remainingAmountCents > 0 &&
                        ap.effectiveStatus !== 'paid' &&
                        ap.effectiveStatus !== 'cancelled';

                      return (
                        <tr key={ap.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td
                            className={`py-3 px-4 whitespace-nowrap tabular-nums text-xs font-medium ${
                              ap.isOverdue
                                ? 'text-[#EF4444]'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {formatIsoDateBR(ap.dueDate)}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                            {ap.supplierName}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="text-slate-900 dark:text-slate-100 font-medium">
                              {ap.description}
                            </div>
                            <div className="text-slate-400 font-mono">
                              Parcela {ap.installmentNumber}/{ap.totalInstallments}
                              {ap.documentNumber ? ` · ${ap.documentNumber}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {formatBRL(ap.originalAmount)}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums text-xs whitespace-nowrap">
                            <div className="text-[#10B981] font-medium">
                              {formatBRL(ap.paidAmount)}
                            </div>
                            {ap.creditedAmountCents > 0 && (
                              <div className="text-slate-400">
                                Abat.: {formatBRL(ap.creditedAmount)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatBRL(ap.remainingAmount)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                            <span className={st.cls}>{st.label}</span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setPayableTarget(ap)}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                                canSettle
                                  ? 'bg-[#10B981] hover:bg-emerald-600 text-white'
                                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                            >
                              {canSettle ? 'Pagar / Baixar' : 'Histórico'}
                            </button>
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

        {/* SUB-TAB 4: DEVOLUÇÕES */}
        {subTab === 'returns' && (
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Histórico completo de devoluções totais e parciais ao fornecedor com vínculo à compra original
              </p>
              <button
                type="button"
                disabled={returnablePurchases.length === 0}
                onClick={() => setReturnModalState({ isOpen: true, purchase: null })}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#EF4444] hover:bg-red-600 disabled:opacity-40 text-white cursor-pointer whitespace-nowrap"
              >
                + Nova Devolução
              </button>
            </div>

            {returns.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma devolução ao fornecedor registrada até o momento.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Data / Hora</th>
                      <th className="py-3 px-4">Fornecedor / Compra</th>
                      <th className="py-3 px-4">Tipo</th>
                      <th className="py-3 px-4">Itens Devolvidos</th>
                      <th className="py-3 px-4">Motivo</th>
                      <th className="py-3 px-4">Compensação Financeira</th>
                      <th className="py-3 px-4 text-right">Valor Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {returns.map((ret) => (
                      <tr key={ret.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums text-xs text-slate-600 dark:text-slate-300">
                          {formatDateTime(ret.returnDate)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {ret.supplierName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            Compra: {ret.purchaseDocumentNumber || ret.purchaseId}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                          <span className="text-[#EF4444]">
                            {ret.returnType === 'total' ? 'Total' : 'Parcial'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {ret.items.map((it) => `${it.qty}x ${it.productName}`).join(', ')}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-xs">
                          {ret.reason}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-medium text-slate-700 dark:text-slate-300">
                            {SETTLEMENT_LABELS[ret.financialSettlement] ?? ret.financialSettlement}
                          </div>
                          {ret.financialAppliedCents > 0 && (
                            <div className="text-[#10B981] tabular-nums">
                              Abatido: {formatBRL(ret.financialApplied)}
                            </div>
                          )}
                          {ret.supplierCreditCents > 0 && (
                            <div className="text-amber-600 dark:text-amber-400 tabular-nums">
                              Crédito: {formatBRL(ret.supplierCredit)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#EF4444] whitespace-nowrap">
                          {formatBRL(ret.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Purchase Detail Modal */}
      {detailPurchaseTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailPurchaseTarget(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Compra {detailPurchaseTarget.documentNumber || detailPurchaseTarget.id}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {detailPurchaseTarget.supplierName} ·{' '}
                  {formatDateTime(detailPurchaseTarget.purchaseDate)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailPurchaseTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-slate-500">Subtotal</p>
                  <p className="font-semibold tabular-nums mt-1">
                    {formatBRL(detailPurchaseTarget.subtotal)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-slate-500">Desconto</p>
                  <p className="font-semibold tabular-nums mt-1 text-[#10B981]">
                    -{formatBRL(detailPurchaseTarget.discount)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-slate-500">Frete + Desp.</p>
                  <p className="font-semibold tabular-nums mt-1">
                    {formatBRL(
                      detailPurchaseTarget.freight + detailPurchaseTarget.otherExpenses
                    )}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <p className="text-slate-500">Total</p>
                  <p className="font-bold tabular-nums mt-1">
                    {formatBRL(detailPurchaseTarget.total)}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Itens Adquiridos
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                        <th className="py-2 px-3">Produto</th>
                        <th className="py-2 px-3 text-right">Qtd</th>
                        <th className="py-2 px-3 text-right">Devolvido</th>
                        <th className="py-2 px-3 text-right">Custo Unit.</th>
                        <th className="py-2 px-3 text-right">Total Item</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {detailPurchaseTarget.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2 px-3 font-medium">{it.productName}</td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {it.qty} {it.unit}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                            {it.returnedQty}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {formatBRL(it.unitCost)}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums font-semibold">
                            {formatBRL(it.lineTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {detailPurchaseTarget.payables.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Parcelas / Contas a Pagar Vinculadas
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                          <th className="py-2 px-3">Parcela</th>
                          <th className="py-2 px-3">Vencimento</th>
                          <th className="py-2 px-3 text-right">Original</th>
                          <th className="py-2 px-3 text-right">Em Aberto</th>
                          <th className="py-2 px-3">Situação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {detailPurchaseTarget.payables.map((ap) => {
                          const st = PAYABLE_STATUS_MAP[ap.effectiveStatus];
                          return (
                            <tr key={ap.id}>
                              <td className="py-2 px-3 tabular-nums">
                                {ap.installmentNumber}/{ap.totalInstallments}
                              </td>
                              <td className="py-2 px-3 tabular-nums">
                                {formatIsoDateBR(ap.dueDate)}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums">
                                {formatBRL(ap.originalAmount)}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums font-semibold">
                                {formatBRL(ap.remainingAmount)}
                              </td>
                              <td className={`py-2 px-3 font-medium ${st.cls}`}>{st.label}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {detailPurchaseTarget.notes && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-semibold">Observações:</span>{' '}
                  {detailPurchaseTarget.notes}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Stage 03 Modals */}
      <SupplierModal
        isOpen={supplierModalState.isOpen}
        initialSupplier={supplierModalState.supplier}
        initialTab={supplierModalState.initialTab}
        onClose={() =>
          setSupplierModalState({ isOpen: false, supplier: null, initialTab: 'form' })
        }
        onSaved={loadAllData}
        onNotify={onNotify}
      />

      <PurchaseModal
        isOpen={purchaseModalState.isOpen}
        initialPurchase={purchaseModalState.purchase}
        suppliers={suppliers}
        products={products}
        onClose={() => setPurchaseModalState({ isOpen: false, purchase: null })}
        onSaved={handleDataAndInventoryUpdated}
        onNotify={onNotify}
      />

      <ReceivePurchaseModal
        isOpen={Boolean(receivePurchaseTarget)}
        purchase={receivePurchaseTarget}
        products={products}
        onClose={() => setReceivePurchaseTarget(null)}
        onReceived={handleDataAndInventoryUpdated}
        onNotify={onNotify}
      />

      <PayableSettlementModal
        isOpen={Boolean(payableTarget)}
        payable={payableTarget}
        onClose={() => setPayableTarget(null)}
        onSuccess={loadAllData}
        onNotify={onNotify}
      />

      <CreatePayableModal
        isOpen={isCreatePayableOpen}
        suppliers={suppliers}
        onClose={() => setIsCreatePayableOpen(false)}
        onCreated={loadAllData}
        onNotify={onNotify}
      />

      <PurchaseReturnModal
        isOpen={returnModalState.isOpen}
        purchase={returnModalState.purchase}
        receivedPurchases={returnablePurchases}
        onClose={() => setReturnModalState({ isOpen: false, purchase: null })}
        onSuccess={handleDataAndInventoryUpdated}
        onNotify={onNotify}
      />
    </div>
  );
}

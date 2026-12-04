import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import {
  Customer,
  CustomerCrmProfile,
  CustomerReceivable,
  Operator,
  ReceivablesReport,
} from '../types';
import { formatBRL, formatDateTime, generateId, getLocalDateString, reaisToCents } from '../utils/formatters';
import { PrintableDocument } from './DocumentPrintView';

interface CustomersPanelProps {
  activeOperator?: Operator | null;
  onCustomersChanged: () => Promise<void>;
  onPrintDocument: (doc: PrintableDocument) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type DetailTab = 'receivables' | 'crm' | 'credit';

const CLASSIFICATION_STYLES: Record<
  CustomerCrmProfile['classification'],
  { label: string; className: string }
> = {
  recurrent: {
    label: 'Recorrente',
    className: 'bg-emerald-50 dark:bg-emerald-950/40 text-[#10B981] border-emerald-200 dark:border-emerald-900',
  },
  active: {
    label: 'Ativo',
    className: 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-900',
  },
  inactive: {
    label: 'Inativo',
    className: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
  delinquent: {
    label: 'Inadimplente',
    className: 'bg-red-50 dark:bg-red-950/40 text-[#EF4444] border-red-200 dark:border-red-900',
  },
};

export function CustomersPanel({
  activeOperator = null,
  onCustomersChanged,
  onPrintDocument,
  onNotify,
}: CustomersPanelProps) {
  const canManageCustomers = activeOperator ? activeOperator.canManageCustomers : true;
  const canAuthorizeCredit = activeOperator ? activeOperator.canAuthorizeCredit : true;
  const canReceivePayments = activeOperator ? activeOperator.canReceivePayments : true;
  const canReversePayments = activeOperator ? activeOperator.canReversePayments : true;

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [receivables, setReceivables] = useState<CustomerReceivable[]>([]);
  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [personTypeFilter, setPersonTypeFilter] = useState<'all' | 'pf' | 'pj'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'createdAt' | 'creditLimit' | 'openReceivables'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCustomers, setTotalCustomers] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [crmProfile, setCrmProfile] = useState<CustomerCrmProfile | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('receivables');

  // Customer form modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [personType, setPersonType] = useState<'pf' | 'pj'>('pf');
  const [name, setName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [documentStr, setDocumentStr] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [addressZip, setAddressZip] = useState('');
  const [addressStreet, setAddressStreet] = useState('');
  const [addressNumber, setAddressNumber] = useState('');
  const [addressComplement, setAddressComplement] = useState('');
  const [addressNeighborhood, setAddressNeighborhood] = useState('');
  const [addressCity, setAddressCity] = useState('');
  const [addressState, setAddressState] = useState('');
  const [address, setAddress] = useState('');
  const [creditLimitStr, setCreditLimitStr] = useState('500.00');
  const [creditLimitReason, setCreditLimitReason] = useState('');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);

  // Manual credit adjustment
  const [creditAdjustType, setCreditAdjustType] = useState<'credit' | 'debit'>('credit');
  const [creditAdjustAmountStr, setCreditAdjustAmountStr] = useState('');
  const [creditAdjustNote, setCreditAdjustNote] = useState('');

  // Dedicated credit limit change modal
  const [isLimitModalOpen, setIsLimitModalOpen] = useState(false);
  const [newLimitStr, setNewLimitStr] = useState('');
  const [newLimitReason, setNewLimitReason] = useState('');
  const [isSavingLimit, setIsSavingLimit] = useState(false);

  // CRM Interaction form
  const [interactionType, setInteractionType] = useState<
    'note' | 'call' | 'whatsapp' | 'visit' | 'collection' | 'other'
  >('note');
  const [interactionSummary, setInteractionSummary] = useState('');
  const [interactionDetails, setInteractionDetails] = useState('');
  const [isSavingInteraction, setIsSavingInteraction] = useState(false);

  // Receivable payment modal (with principal/interest/fine/discount)
  const [payingReceivable, setPayingReceivable] = useState<CustomerReceivable | null>(null);
  const [payPrincipalStr, setPayPrincipalStr] = useState('');
  const [payInterestStr, setPayInterestStr] = useState('0.00');
  const [payFineStr, setPayFineStr] = useState('0.00');
  const [payDiscountStr, setPayDiscountStr] = useState('0.00');
  const [payMethod, setPayMethod] = useState<
    'Dinheiro' | 'Pix' | 'Transferência' | 'Cartão Débito' | 'Cartão Crédito'
  >('Dinheiro');
  const [payDate, setPayDate] = useState(() => getLocalDateString());
  const [payNote, setPayNote] = useState('');
  const [isPaying, setIsPaying] = useState(false);

  // Payment reversal modal
  const [reversingPaymentId, setReversingPaymentId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [isReversing, setIsReversing] = useState(false);

  // Renegotiation modal
  const [selectedReceivableIds, setSelectedReceivableIds] = useState<string[]>([]);
  const [isRenegotiateOpen, setIsRenegotiateOpen] = useState(false);
  const [renegDiscountStr, setRenegDiscountStr] = useState('0.00');
  const [renegInterestStr, setRenegInterestStr] = useState('0.00');
  const [renegInstallments, setRenegInstallments] = useState('2');
  const [renegFirstDueDate, setRenegFirstDueDate] = useState(() => getLocalDateString());
  const [renegIntervalDays, setRenegIntervalDays] = useState('30');
  const [renegReason, setRenegReason] = useState('');
  const [isRenegotiating, setIsRenegotiating] = useState(false);

  // Receivables Report Modal
  const [receivablesReport, setReceivablesReport] = useState<ReceivablesReport | null>(null);
  const [isLoadingReport, setIsLoadingReport] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [custRes, recs] = await Promise.all([
        api.fetchCustomersPaginated({
          status: includeInactive ? 'all' : 'active',
          personType: personTypeFilter,
          search: search.trim() || undefined,
          page,
          pageSize: 20,
          sortBy,
          sortDir,
        }),
        api.fetchCustomerReceivables({ status: 'all' }),
      ]);
      setCustomers(custRes.customers);
      setTotalPages(Math.max(1, custRes.pagination.totalPages));
      setTotalCustomers(custRes.pagination.total);
      setReceivables(recs);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao carregar clientes.';
      onNotify('error', msg);
    } finally {
      setIsLoading(false);
    }
  }, [includeInactive, personTypeFilter, search, page, sortBy, sortDir, onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadCustomerDetail = useCallback(
    async (id: string) => {
      try {
        const profile = await api.fetchCustomerCrmProfile(id);
        setCrmProfile(profile);
        setSelectedReceivableIds([]);
      } catch (err) {
        const msg =
          err instanceof ApiClientError ? err.message : 'Erro ao carregar perfil CRM do cliente.';
        onNotify('error', msg);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    if (selectedCustomerId) {
      void loadCustomerDetail(selectedCustomerId);
    } else {
      setCrmProfile(null);
      setSelectedReceivableIds([]);
    }
  }, [selectedCustomerId, loadCustomerDetail]);

  const openCustomerForm = (cust: Customer | null) => {
    setEditingCustomer(cust);
    setPersonType(cust?.personType === 'pj' ? 'pj' : 'pf');
    setName(cust?.name ?? '');
    setTradeName(cust?.tradeName ?? '');
    setDocumentStr(cust?.document ?? '');
    setBirthDate(cust?.birthDate ?? '');
    setPhone(cust?.phone ?? '');
    setWhatsapp(cust?.whatsapp ?? '');
    setEmail(cust?.email ?? '');
    setAddressZip(cust?.addressZip ?? '');
    setAddressStreet(cust?.addressStreet ?? '');
    setAddressNumber(cust?.addressNumber ?? '');
    setAddressComplement(cust?.addressComplement ?? '');
    setAddressNeighborhood(cust?.addressNeighborhood ?? '');
    setAddressCity(cust?.addressCity ?? '');
    setAddressState(cust?.addressState ?? '');
    setAddress(cust?.address ?? '');
    setCreditLimitStr(cust ? cust.creditLimit.toFixed(2) : '500.00');
    setCreditLimitReason('');
    setNotes(cust?.notes ?? '');
    setActive(cust?.active !== false);
    setIsFormOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitNum = Number(creditLimitStr.replace(',', '.'));
    const creditLimitCents = Number.isNaN(limitNum) || limitNum < 0 ? 0 : Math.round(limitNum * 100);
    setIsSavingCustomer(true);
    try {
      const payload = {
        personType,
        name: name.trim(),
        tradeName: tradeName.trim() || null,
        document: documentStr.trim() || null,
        birthDate: birthDate.trim() || null,
        phone: phone.trim() || null,
        whatsapp: whatsapp.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        addressZip: addressZip.trim() || null,
        addressStreet: addressStreet.trim() || null,
        addressNumber: addressNumber.trim() || null,
        addressComplement: addressComplement.trim() || null,
        addressNeighborhood: addressNeighborhood.trim() || null,
        addressCity: addressCity.trim() || null,
        addressState: addressState.trim().toUpperCase() || null,
        creditLimitCents,
        creditLimitReason: creditLimitReason.trim() || null,
        notes: notes.trim() || null,
        active,
      };
      if (editingCustomer) {
        const updated = await api.updateCustomer(editingCustomer.id, payload);
        onNotify('success', `Cliente "${updated.name}" atualizado.`);
      } else {
        const created = await api.createCustomer(payload);
        setSelectedCustomerId(created.id);
        onNotify('success', `Cliente "${created.name}" cadastrado.`);
      }
      setIsFormOpen(false);
      await loadData();
      await onCustomersChanged();
      if (selectedCustomerId) await loadCustomerDetail(selectedCustomerId);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao salvar cliente.';
      onNotify('error', msg);
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const handleArchiveCustomer = async (cust: Customer) => {
    try {
      const res = await api.deleteCustomer(cust.id);
      onNotify(
        'info',
        res.physicallyDeleted
          ? `Cliente "${cust.name}" excluído.`
          : `Cliente "${cust.name}" arquivado (possui histórico vinculado).`
      );
      if (res.physicallyDeleted && selectedCustomerId === cust.id) {
        setSelectedCustomerId(null);
      }
      await loadData();
      await onCustomersChanged();
      if (!res.physicallyDeleted && selectedCustomerId === cust.id) {
        await loadCustomerDetail(cust.id);
      }
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao inativar/excluir cliente.';
      onNotify('error', msg);
    }
  };

  const handleAdjustCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crmProfile) return;
    const val = Number(creditAdjustAmountStr.replace(',', '.'));
    if (Number.isNaN(val) || val <= 0) {
      onNotify('error', 'Informe um valor positivo para o crédito.');
      return;
    }
    if (creditAdjustNote.trim().length < 2) {
      onNotify('error', 'Informe o motivo do ajuste de crédito.');
      return;
    }
    try {
      await api.adjustCustomerCredit(crmProfile.customer.id, {
        entryType: creditAdjustType,
        amountCents: Math.round(val * 100),
        note: creditAdjustNote.trim(),
      });
      setCreditAdjustAmountStr('');
      setCreditAdjustNote('');
      await loadData();
      await loadCustomerDetail(crmProfile.customer.id);
      await onCustomersChanged();
      onNotify('success', 'Saldo de crédito atualizado.');
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao ajustar crédito.';
      onNotify('error', msg);
    }
  };

  const handleSaveCreditLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crmProfile) return;
    const limitCents = reaisToCents(newLimitStr);
    if (limitCents === null || limitCents < 0) {
      onNotify('error', 'Informe um limite de crédito válido.');
      return;
    }
    if (newLimitReason.trim().length < 3) {
      onNotify('error', 'Informe o motivo da alteração do limite.');
      return;
    }
    setIsSavingLimit(true);
    try {
      await api.updateCustomerCreditLimit(crmProfile.customer.id, {
        creditLimitCents: limitCents,
        reason: newLimitReason.trim(),
        operatorId: activeOperator?.id ?? null,
      });
      setIsLimitModalOpen(false);
      setNewLimitReason('');
      await loadData();
      await loadCustomerDetail(crmProfile.customer.id);
      await onCustomersChanged();
      onNotify('success', 'Limite de crediário atualizado.');
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao alterar limite.';
      onNotify('error', msg);
    } finally {
      setIsSavingLimit(false);
    }
  };

  const handleCreateInteraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crmProfile) return;
    if (interactionSummary.trim().length < 2) {
      onNotify('error', 'Informe um resumo da interação.');
      return;
    }
    setIsSavingInteraction(true);
    try {
      await api.createCustomerInteraction(crmProfile.customer.id, {
        interactionType,
        summary: interactionSummary.trim(),
        details: interactionDetails.trim() || null,
      });
      setInteractionSummary('');
      setInteractionDetails('');
      await loadCustomerDetail(crmProfile.customer.id);
      onNotify('success', 'Interação CRM registrada.');
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao registrar interação.';
      onNotify('error', msg);
    } finally {
      setIsSavingInteraction(false);
    }
  };

  const openPayModal = (rec: CustomerReceivable) => {
    setPayingReceivable(rec);
    setPayPrincipalStr(rec.remaining.toFixed(2));
    setPayInterestStr('0.00');
    setPayFineStr('0.00');
    setPayDiscountStr('0.00');
    setPayMethod('Dinheiro');
    setPayDate(getLocalDateString());
    setPayNote('');
  };

  const computedPrincipalCents = Math.max(0, reaisToCents(payPrincipalStr) ?? 0);
  const computedInterestCents = Math.max(0, reaisToCents(payInterestStr) ?? 0);
  const computedFineCents = Math.max(0, reaisToCents(payFineStr) ?? 0);
  const computedDiscountCents = Math.max(0, reaisToCents(payDiscountStr) ?? 0);
  const computedTotalPaidCents = Math.max(
    0,
    computedPrincipalCents + computedInterestCents + computedFineCents - computedDiscountCents
  );

  const handlePayReceivable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingReceivable) return;
    if (computedPrincipalCents <= 0 && computedTotalPaidCents <= 0) {
      onNotify('error', 'Informe um valor válido.');
      return;
    }
    if (computedTotalPaidCents <= 0) {
      onNotify('error', 'O valor líquido pago deve ser maior que zero.');
      return;
    }
    setIsPaying(true);
    try {
      const res = await api.payCustomerReceivable(payingReceivable.id, {
        amountCents: computedTotalPaidCents,
        principalCents: computedPrincipalCents,
        interestCents: computedInterestCents,
        fineCents: computedFineCents,
        discountCents: computedDiscountCents,
        method: payMethod,
        paymentDate: payDate,
        note: payNote.trim() || null,
        operatorId: activeOperator?.id ?? null,
        idempotencyKey: generateId('recpay'),
      });
      onNotify('success', 'Recebimento de crediário registrado.');
      const targetRec = res.receivable;
      setPayingReceivable(null);
      await loadData();
      await onCustomersChanged();
      if (selectedCustomerId) await loadCustomerDetail(selectedCustomerId);

      onPrintDocument({
        type: 'receivable_receipt',
        format: '80mm',
        receivable: targetRec,
        paidAmount: computedTotalPaidCents / 100,
        principalAmount: computedPrincipalCents / 100,
        interestAmount: computedInterestCents / 100,
        fineAmount: computedFineCents / 100,
        discountAmount: computedDiscountCents / 100,
        method: payMethod,
      });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao receber parcela.';
      onNotify('error', msg);
    } finally {
      setIsPaying(false);
    }
  };

  const handleReversePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingPaymentId) return;
    if (reversalReason.trim().length < 3) {
      onNotify('error', 'Informe o motivo do estorno (mínimo 3 caracteres).');
      return;
    }
    setIsReversing(true);
    try {
      await api.reverseReceivablePayment(reversingPaymentId, {
        reason: reversalReason.trim(),
        operatorId: activeOperator?.id ?? null,
        idempotencyKey: generateId('recrev'),
      });
      setReversingPaymentId(null);
      setReversalReason('');
      onNotify('success', 'Pagamento estornado com sucesso.');
      await loadData();
      await onCustomersChanged();
      if (selectedCustomerId) await loadCustomerDetail(selectedCustomerId);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao estornar pagamento.';
      onNotify('error', msg);
    } finally {
      setIsReversing(false);
    }
  };

  const handleRenegotiate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crmProfile || selectedReceivableIds.length === 0) return;
    if (renegReason.trim().length < 3) {
      onNotify('error', 'Informe o motivo da renegociação.');
      return;
    }
    const instCount = Math.max(1, Math.min(24, Number(renegInstallments) || 1));
    const interval = Math.max(1, Math.min(365, Number(renegIntervalDays) || 30));
    setIsRenegotiating(true);
    try {
      await api.renegotiateReceivables(crmProfile.customer.id, {
        receivableIds: selectedReceivableIds,
        discountCents: Math.max(0, reaisToCents(renegDiscountStr) ?? 0),
        interestCents: Math.max(0, reaisToCents(renegInterestStr) ?? 0),
        installmentsCount: instCount,
        firstDueDate: renegFirstDueDate,
        intervalDays: interval,
        reason: renegReason.trim(),
        operatorId: activeOperator?.id ?? null,
      });
      setIsRenegotiateOpen(false);
      setRenegReason('');
      setSelectedReceivableIds([]);
      onNotify('success', 'Parcelas renegociadas com sucesso.');
      await loadData();
      await onCustomersChanged();
      await loadCustomerDetail(crmProfile.customer.id);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao renegociar parcelas.';
      onNotify('error', msg);
    } finally {
      setIsRenegotiating(false);
    }
  };

  const handleOpenReceivablesReport = async () => {
    setIsLoadingReport(true);
    try {
      const rep = await api.fetchReceivablesReport(
        crmProfile ? { customerId: crmProfile.customer.id } : undefined
      );
      setReceivablesReport(rep);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao gerar relatório de crediário.';
      onNotify('error', msg);
    } finally {
      setIsLoadingReport(false);
    }
  };

  const openReceivablesList = receivables.filter(
    (r) => r.status !== 'paid' && r.status !== 'cancelled' && r.status !== 'renegotiated'
  );

  const detailCustomer = crmProfile?.customer ?? null;
  const customerReceivables = crmProfile?.receivables ?? [];
  const creditLedger = crmProfile?.creditLedger ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar cliente por nome, CPF/CNPJ ou telefone..."
            className="w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
          <select
            value={personTypeFilter}
            onChange={(e) => {
              setPersonTypeFilter(e.target.value as 'all' | 'pf' | 'pj');
              setPage(1);
            }}
            aria-label="Filtrar por tipo de pessoa"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="all">PF e PJ</option>
            <option value="pf">Pessoa Física</option>
            <option value="pj">Pessoa Jurídica</option>
          </select>
          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(':') as [
                'name' | 'createdAt' | 'creditLimit' | 'openReceivables',
                'asc' | 'desc',
              ];
              setSortBy(sb);
              setSortDir(sd);
              setPage(1);
            }}
            aria-label="Ordenar clientes"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="name:asc">Nome (A-Z)</option>
            <option value="name:desc">Nome (Z-A)</option>
            <option value="openReceivables:desc">Maior Crediário Aberto</option>
            <option value="creditLimit:desc">Maior Limite</option>
            <option value="createdAt:desc">Mais Recentes</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => {
                setIncludeInactive(e.target.checked);
                setPage(1);
              }}
              className="accent-[#10B981]"
            />
            <span>Mostrar inativos</span>
          </label>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isLoadingReport}
            onClick={() => void handleOpenReceivablesReport()}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#10B981] hover:text-[#10B981] cursor-pointer"
          >
            {isLoadingReport ? 'Gerando...' : 'Relatório Crediário'}
          </button>
          <button
            type="button"
            disabled={!canManageCustomers}
            title={!canManageCustomers ? 'Operador sem permissão para cadastrar clientes' : undefined}
            onClick={() => openCustomerForm(null)}
            className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-45 text-white cursor-pointer inline-flex items-center gap-2 shrink-0"
          >
            <i className="fa-solid fa-user-plus text-xs" aria-hidden="true" />
            <span>Novo Cliente</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Paginated Customers Table */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">Carregando clientes...</div>
          ) : customers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">Nenhum cliente encontrado.</div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[540px] overflow-y-auto flex-1">
              {customers.map((c) => {
                const selected = c.id === selectedCustomerId;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedCustomerId(c.id)}
                    className={`p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                        <span>{c.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 uppercase">
                          {c.personType === 'pj' ? 'PJ' : 'PF'}
                        </span>
                        {!c.active && (
                          <span className="text-[11px] text-slate-400">(Inativo)</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {c.phone || c.whatsapp || c.document || 'Sem contato'}
                      </div>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5 text-xs tabular-nums">
                      <div className="text-[#10B981] font-semibold">
                        Crédito: {formatBRL(c.storeCredit)}
                      </div>
                      <div
                        className={
                          c.openReceivables > 0
                            ? 'text-amber-600 dark:text-amber-400 font-medium'
                            : 'text-slate-400'
                        }
                      >
                        Crediário: {formatBRL(c.openReceivables)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>
                Página {page} de {totalPages} ({totalCustomers})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-45 cursor-pointer"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-45 cursor-pointer"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Customer CRM Profile OR Open Receivables */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          {crmProfile && detailCustomer ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {detailCustomer.name}
                    </h3>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                        CLASSIFICATION_STYLES[crmProfile.classification].className
                      }`}
                    >
                      {CLASSIFICATION_STYLES[crmProfile.classification].label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {detailCustomer.personType === 'pj' ? 'PJ' : 'PF'}
                    {detailCustomer.tradeName ? ` (${detailCustomer.tradeName})` : ''} ·{' '}
                    {detailCustomer.document || 'Sem CPF/CNPJ'} ·{' '}
                    {detailCustomer.phone || detailCustomer.whatsapp || 'Sem telefone'}
                  </p>
                  {(detailCustomer.addressCity || detailCustomer.address) && (
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {detailCustomer.addressStreet
                        ? `${detailCustomer.addressStreet}${detailCustomer.addressNumber ? `, ${detailCustomer.addressNumber}` : ''} - ${detailCustomer.addressCity || ''}/${detailCustomer.addressState || ''}`
                        : detailCustomer.address}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canManageCustomers}
                    onClick={() => openCustomerForm(detailCustomer)}
                    className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 hover:border-[#10B981] disabled:opacity-45 cursor-pointer"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={!canManageCustomers}
                    onClick={() => void handleArchiveCustomer(detailCustomer)}
                    className="px-2.5 py-1 text-xs rounded border border-red-200 dark:border-red-900/50 text-[#EF4444] disabled:opacity-45 cursor-pointer"
                  >
                    Inativar/Excluir
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerId(null)}
                    className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 text-slate-500 cursor-pointer"
                  >
                    Todos Crediários
                  </button>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                  <div className="text-[11px] text-slate-500">Total Comprado</div>
                  <div className="text-sm font-bold tabular-nums">
                    {formatBRL(crmProfile.kpis.totalSpent)}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {crmProfile.kpis.nonCancelledSalesCount} compra(s) · Ticket {formatBRL(crmProfile.kpis.averageTicket)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                  <div className="text-[11px] text-slate-500">Limite Crediário</div>
                  <div className="text-sm font-bold tabular-nums">
                    {formatBRL(detailCustomer.creditLimit)}
                  </div>
                  <button
                    type="button"
                    disabled={!canAuthorizeCredit}
                    onClick={() => {
                      setNewLimitStr(detailCustomer.creditLimit.toFixed(2));
                      setNewLimitReason('');
                      setIsLimitModalOpen(true);
                    }}
                    className="text-[10px] text-[#10B981] hover:underline disabled:opacity-45 cursor-pointer mt-0.5"
                  >
                    Alterar Limite
                  </button>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                  <div className="text-[11px] text-slate-500">Em Aberto</div>
                  <div className="text-sm font-bold tabular-nums text-amber-600">
                    {formatBRL(detailCustomer.openReceivables)}
                  </div>
                  {crmProfile.kpis.overdueReceivables > 0 && (
                    <div className="text-[10px] text-[#EF4444]">
                      Vencido: {formatBRL(crmProfile.kpis.overdueReceivables)}
                    </div>
                  )}
                </div>
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 p-2.5">
                  <div className="text-[11px] text-emerald-600">Crédito em Loja</div>
                  <div className="text-sm font-bold tabular-nums text-[#10B981]">
                    {formatBRL(detailCustomer.storeCredit)}
                  </div>
                </div>
              </div>

              {/* Detail Sub-tabs */}
              <div className="flex items-center gap-4 border-b border-slate-200 dark:border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setDetailTab('receivables')}
                  className={`pb-2 font-medium border-b-2 cursor-pointer ${
                    detailTab === 'receivables'
                      ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  Parcelas Crediário ({customerReceivables.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('crm')}
                  className={`pb-2 font-medium border-b-2 cursor-pointer ${
                    detailTab === 'crm'
                      ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  CRM & Compras ({crmProfile.interactions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('credit')}
                  className={`pb-2 font-medium border-b-2 cursor-pointer ${
                    detailTab === 'credit'
                      ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  Limite & Extrato
                </button>
              </div>

              {detailTab === 'receivables' && (
                <div className="space-y-3">
                  {selectedReceivableIds.length > 0 && (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 px-3 py-2 flex items-center justify-between text-xs">
                      <span>{selectedReceivableIds.length} parcela(s) selecionada(s)</span>
                      <button
                        type="button"
                        disabled={!canAuthorizeCredit}
                        onClick={() => {
                          setRenegDiscountStr('0.00');
                          setRenegInterestStr('0.00');
                          setRenegInstallments('2');
                          setRenegIntervalDays('30');
                          setRenegFirstDueDate(getLocalDateString());
                          setRenegReason('');
                          setIsRenegotiateOpen(true);
                        }}
                        className="px-3 py-1 rounded bg-amber-600 text-white font-semibold disabled:opacity-45 cursor-pointer"
                      >
                        Renegociar Selecionadas
                      </button>
                    </div>
                  )}

                  {customerReceivables.length === 0 ? (
                    <p className="text-xs text-slate-400">Nenhuma parcela de crediário.</p>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto">
                      {customerReceivables.map((rec) => {
                        const isOpen =
                          rec.status !== 'paid' &&
                          rec.status !== 'cancelled' &&
                          rec.status !== 'renegotiated';
                        const isChecked = selectedReceivableIds.includes(rec.id);
                        return (
                          <div
                            key={rec.id}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-start gap-2">
                                {isOpen && (
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() =>
                                      setSelectedReceivableIds((prev) =>
                                        isChecked
                                          ? prev.filter((id) => id !== rec.id)
                                          : [...prev, rec.id]
                                      )
                                    }
                                    className="mt-0.5 accent-[#10B981]"
                                  />
                                )}
                                <div>
                                  <div className="font-medium text-slate-900 dark:text-slate-100">
                                    {rec.description} ({rec.installmentNumber}/{rec.totalInstallments})
                                  </div>
                                  <div className="text-slate-500">
                                    Venc.: {rec.dueDate} · Restante:{' '}
                                    <strong className="tabular-nums">{formatBRL(rec.remaining)}</strong>
                                    {rec.status === 'overdue' && (
                                      <span className="ml-1.5 text-[#EF4444] font-semibold">
                                        (Vencida)
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              {isOpen ? (
                                <button
                                  type="button"
                                  disabled={!canReceivePayments}
                                  onClick={() => openPayModal(rec)}
                                  className="px-2.5 py-1 rounded bg-[#10B981] text-white font-semibold disabled:opacity-45 cursor-pointer shrink-0"
                                >
                                  Receber
                                </button>
                              ) : (
                                <span
                                  className={`font-semibold shrink-0 ${
                                    rec.status === 'paid'
                                      ? 'text-[#10B981]'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {rec.status === 'paid'
                                    ? 'Quitado'
                                    : rec.status === 'renegotiated'
                                      ? 'Renegociado'
                                      : 'Cancelado'}
                                </span>
                              )}
                            </div>

                            {rec.payments.length > 0 && (
                              <div className="pl-5 border-l-2 border-slate-200 dark:border-slate-700 space-y-1">
                                {rec.payments.map((p) => (
                                  <div
                                    key={p.id}
                                    className="flex items-center justify-between gap-2 text-[11px] text-slate-500"
                                  >
                                    <span className={p.reversed ? 'line-through opacity-60' : ''}>
                                      {p.paymentDate} · {p.method} · {formatBRL(p.amount)}
                                      {p.reversed && p.reversal
                                        ? ` (Estornado: ${p.reversal.reason})`
                                        : ''}
                                    </span>
                                    {!p.reversed && canReversePayments && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReversingPaymentId(p.id);
                                          setReversalReason('');
                                        }}
                                        className="text-[#EF4444] hover:underline cursor-pointer shrink-0"
                                      >
                                        Estornar
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'crm' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleCreateInteraction}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3 space-y-2 text-xs"
                  >
                    <div className="font-semibold text-slate-700 dark:text-slate-200">
                      Registrar Interação / Atendimento CRM
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <select
                        value={interactionType}
                        onChange={(e) =>
                          setInteractionType(
                            e.target.value as
                              | 'note'
                              | 'call'
                              | 'whatsapp'
                              | 'visit'
                              | 'collection'
                              | 'other'
                          )
                        }
                        className="sm:col-span-4 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                      >
                        <option value="note">Anotação</option>
                        <option value="whatsapp">WhatsApp</option>
                        <option value="call">Ligação</option>
                        <option value="collection">Cobrança</option>
                        <option value="visit">Visita</option>
                        <option value="other">Outro</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={interactionSummary}
                        onChange={(e) => setInteractionSummary(e.target.value)}
                        placeholder="Resumo da interação..."
                        className="sm:col-span-8 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={interactionDetails}
                        onChange={(e) => setInteractionDetails(e.target.value)}
                        placeholder="Detalhes adicionais (opcional)"
                        className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                      />
                      <button
                        type="submit"
                        disabled={isSavingInteraction}
                        className="px-3 py-1.5 rounded bg-[#10B981] text-white font-semibold cursor-pointer"
                      >
                        {isSavingInteraction ? 'Salvando...' : 'Registrar'}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                    {crmProfile.interactions.length === 0 ? (
                      <p className="text-slate-400">Nenhuma interação registrada.</p>
                    ) : (
                      crmProfile.interactions.map((it) => (
                        <div
                          key={it.id}
                          className="rounded border border-slate-200 dark:border-slate-800 p-2"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span className="uppercase font-semibold">{it.interactionType}</span>
                            <span>
                              {it.operatorName} · {formatDateTime(it.createdAt)}
                            </span>
                          </div>
                          <div className="font-medium text-slate-800 dark:text-slate-100 mt-0.5">
                            {it.summary}
                          </div>
                          {it.details && <div className="text-slate-500 mt-0.5">{it.details}</div>}
                        </div>
                      ))
                    )}
                  </div>

                  {crmProfile.salesHistory.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Últimas Compras ({crmProfile.salesHistory.length})
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto text-xs">
                        {crmProfile.salesHistory.slice(0, 10).map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 py-1"
                          >
                            <span>
                              #{s.saleNumber ?? s.id.slice(-6)} · {formatDateTime(s.soldAt)} ·{' '}
                              {s.paymentMethod}
                            </span>
                            <span className="font-semibold tabular-nums">
                              {formatBRL(s.netTotal)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'credit' && (
                <div className="space-y-4">
                  {/* Manual Store Credit Adjustment */}
                  <form
                    onSubmit={handleAdjustCredit}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3 space-y-2.5"
                  >
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Ajustar Crédito em Loja
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <select
                        value={creditAdjustType}
                        onChange={(e) => setCreditAdjustType(e.target.value as 'credit' | 'debit')}
                        className="sm:col-span-3 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                      >
                        <option value="credit">+ Crédito</option>
                        <option value="debit">- Débito</option>
                      </select>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={creditAdjustAmountStr}
                        onChange={(e) => setCreditAdjustAmountStr(e.target.value)}
                        placeholder="Valor (R$)"
                        className="sm:col-span-3 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={creditAdjustNote}
                        onChange={(e) => setCreditAdjustNote(e.target.value)}
                        placeholder="Motivo..."
                        className="sm:col-span-4 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={!canAuthorizeCredit}
                        className="sm:col-span-2 rounded bg-[#10B981] text-white text-xs font-semibold py-1.5 disabled:opacity-45 cursor-pointer"
                      >
                        Lançar
                      </button>
                    </div>
                  </form>

                  {crmProfile.creditLimitLogs.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Histórico de Limite de Crediário
                      </div>
                      <div className="space-y-1 max-h-32 overflow-y-auto text-xs">
                        {crmProfile.creditLimitLogs.map((log) => (
                          <div
                            key={log.id}
                            className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 py-1"
                          >
                            <span>
                              {formatBRL(log.previousLimit)} →{' '}
                              <strong>{formatBRL(log.newLimit)}</strong> ({log.reason})
                            </span>
                            <span className="text-slate-400">
                              {log.operatorName} · {formatDateTime(log.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {creditLedger.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Extrato de Crédito em Loja
                      </div>
                      <div className="space-y-1 max-h-36 overflow-y-auto text-xs">
                        {creditLedger.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 py-1"
                          >
                            <div>
                              <span className="font-medium">{entry.note}</span>
                              <span className="text-slate-400 ml-2">
                                {formatDateTime(entry.createdAt)}
                              </span>
                            </div>
                            <span
                              className={`font-semibold tabular-nums ${
                                entry.entryType === 'credit' ? 'text-[#10B981]' : 'text-[#EF4444]'
                              }`}
                            >
                              {entry.entryType === 'credit' ? '+' : '-'}
                              {formatBRL(entry.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Crediários em Aberto ({openReceivablesList.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Selecione um cliente à esquerda para abrir o CRM completo ou receba parcelas diretamente abaixo.
                </p>
              </div>
              {openReceivablesList.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Nenhuma parcela em aberto no momento.
                </div>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {openReceivablesList.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {rec.customerName} · {rec.description}
                        </div>
                        <div className="text-slate-500">
                          Venc.: {rec.dueDate} · Status:{' '}
                          <span
                            className={
                              rec.status === 'overdue'
                                ? 'text-[#EF4444] font-semibold'
                                : 'text-amber-600'
                            }
                          >
                            {rec.status === 'overdue'
                              ? 'Vencida'
                              : rec.status === 'partial'
                                ? 'Parcial'
                                : 'Em aberto'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatBRL(rec.remaining)}
                        </span>
                        <button
                          type="button"
                          disabled={!canReceivePayments}
                          onClick={() => openPayModal(rec)}
                          className="px-3 py-1.5 rounded-lg bg-[#10B981] text-white font-semibold disabled:opacity-45 cursor-pointer"
                        >
                          Receber
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Customer Form Modal (PF/PJ + Structured Address) */}
      {isFormOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setIsFormOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingCustomer ? 'Editar Cliente' : 'Novo Cliente'}
            </h3>
            <form onSubmit={handleSaveCustomer} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Tipo</label>
                  <select
                    value={personType}
                    onChange={(e) => setPersonType(e.target.value as 'pf' | 'pj')}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option value="pf">Pessoa Física (PF)</option>
                    <option value="pj">Pessoa Jurídica (PJ)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-500 mb-1">
                    {personType === 'pj' ? 'Razão Social *' : 'Nome completo *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">
                    {personType === 'pj' ? 'CNPJ' : 'CPF'}
                  </label>
                  <input
                    type="text"
                    value={documentStr}
                    onChange={(e) => setDocumentStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                {personType === 'pj' ? (
                  <div>
                    <label className="block text-slate-500 mb-1">Nome Fantasia</label>
                    <input
                      type="text"
                      value={tradeName}
                      onChange={(e) => setTradeName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-slate-500 mb-1">Nascimento</label>
                    <input
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-slate-500 mb-1">Limite Crediário (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={editingCustomer !== null && !canAuthorizeCredit}
                    value={creditLimitStr}
                    onChange={(e) => setCreditLimitStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums disabled:opacity-60"
                  />
                </div>
              </div>

              {editingCustomer && (
                <div>
                  <label className="block text-slate-500 mb-1">
                    Motivo (caso altere o limite de crediário)
                  </label>
                  <input
                    type="text"
                    value={creditLimitReason}
                    onChange={(e) => setCreditLimitReason(e.target.value)}
                    placeholder="Ex.: Aumento após histórico pontual"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Telefone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">WhatsApp</label>
                  <input
                    type="text"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">E-mail</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  Endereço Estruturado
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-slate-500 mb-1">CEP</label>
                    <input
                      type="text"
                      value={addressZip}
                      onChange={(e) => setAddressZip(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-500 mb-1">Logradouro</label>
                    <input
                      type="text"
                      value={addressStreet}
                      onChange={(e) => setAddressStreet(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Número</label>
                    <input
                      type="text"
                      value={addressNumber}
                      onChange={(e) => setAddressNumber(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-slate-500 mb-1">Complemento</label>
                    <input
                      type="text"
                      value={addressComplement}
                      onChange={(e) => setAddressComplement(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Bairro</label>
                    <input
                      type="text"
                      value={addressNeighborhood}
                      onChange={(e) => setAddressNeighborhood(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Cidade</label>
                    <input
                      type="text"
                      value={addressCity}
                      onChange={(e) => setAddressCity(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">UF</label>
                    <input
                      type="text"
                      maxLength={2}
                      value={addressState}
                      onChange={(e) => setAddressState(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm uppercase"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Resumo / Referência Livre</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="accent-[#10B981]"
                />
                <span>Cliente ativo</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingCustomer}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] text-white cursor-pointer"
                >
                  {isSavingCustomer ? 'Salvando...' : 'Salvar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receivable Payment Modal (Principal / Interest / Fine / Discount) */}
      {payingReceivable && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setPayingReceivable(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Receber Parcela de Crediário
              </h3>
              <p className="text-xs text-slate-500">
                {payingReceivable.customerName} · Restante: {formatBRL(payingReceivable.remaining)}
              </p>
            </div>
            <form onSubmit={handlePayReceivable} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Principal Abatido (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max={payingReceivable.remaining}
                    required
                    value={payPrincipalStr}
                    onChange={(e) => setPayPrincipalStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Juros (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={payInterestStr}
                    onChange={(e) => setPayInterestStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Multa (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={payFineStr}
                    onChange={(e) => setPayFineStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Desconto (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={payDiscountStr}
                    onChange={(e) => setPayDiscountStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 px-3 py-2 flex items-center justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Total Líquido a Receber:
                </span>
                <strong className="text-sm text-[#10B981] tabular-nums">
                  {formatBRL(computedTotalPaidCents / 100)}
                </strong>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Forma</label>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(
                        e.target.value as
                          | 'Dinheiro'
                          | 'Pix'
                          | 'Transferência'
                          | 'Cartão Débito'
                          | 'Cartão Crédito'
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option value="Dinheiro">Dinheiro</option>
                    <option value="Pix">Pix</option>
                    <option value="Transferência">Transferência</option>
                    <option value="Cartão Débito">Cartão Débito</option>
                    <option value="Cartão Crédito">Cartão Crédito</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Data</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Observação</label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingReceivable(null)}
                  className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isPaying}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] text-white cursor-pointer"
                >
                  {isPaying ? 'Registrando...' : 'Confirmar e Imprimir Recibo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Limit Update Modal */}
      {isLimitModalOpen && detailCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setIsLimitModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold">
              Alterar Limite de Crediário — {detailCustomer.name}
            </h3>
            <form onSubmit={handleSaveCreditLimit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Novo Limite (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={newLimitStr}
                  onChange={(e) => setNewLimitStr(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Motivo *</label>
                <input
                  type="text"
                  required
                  value={newLimitReason}
                  onChange={(e) => setNewLimitReason(e.target.value)}
                  placeholder="Informe o motivo da alteração..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsLimitModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingLimit}
                  className="px-4 py-2 rounded-lg bg-[#10B981] text-white font-semibold cursor-pointer"
                >
                  {isSavingLimit ? 'Salvando...' : 'Atualizar Limite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Reversal Modal */}
      {reversingPaymentId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setReversingPaymentId(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-[#EF4444]">
              Estornar Pagamento de Crediário
            </h3>
            <form onSubmit={handleReversePayment} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Motivo do Estorno *</label>
                <input
                  type="text"
                  required
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  placeholder="Ex.: Lançado na parcela errada / Pix devolvido"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReversingPaymentId(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isReversing}
                  className="px-4 py-2 rounded-lg bg-[#EF4444] text-white font-semibold cursor-pointer"
                >
                  {isReversing ? 'Estornando...' : 'Confirmar Estorno'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Renegotiation Modal */}
      {isRenegotiateOpen && detailCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setIsRenegotiateOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold">
              Renegociar {selectedReceivableIds.length} Parcela(s) — {detailCustomer.name}
            </h3>
            <form onSubmit={handleRenegotiate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Desconto (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={renegDiscountStr}
                    onChange={(e) => setRenegDiscountStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Acréscimo / Juros (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={renegInterestStr}
                    onChange={(e) => setRenegInterestStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Novas Parcelas</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    required
                    value={renegInstallments}
                    onChange={(e) => setRenegInstallments(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Intervalo (dias)</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={renegIntervalDays}
                    onChange={(e) => setRenegIntervalDays(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">1º Vencimento</label>
                <input
                  type="date"
                  required
                  value={renegFirstDueDate}
                  onChange={(e) => setRenegFirstDueDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Motivo da Renegociação *</label>
                <input
                  type="text"
                  required
                  value={renegReason}
                  onChange={(e) => setRenegReason(e.target.value)}
                  placeholder="Acordo com o cliente..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsRenegotiateOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isRenegotiating}
                  className="px-4 py-2 rounded-lg bg-[#10B981] text-white font-semibold cursor-pointer"
                >
                  {isRenegotiating ? 'Gerando...' : 'Confirmar Renegociação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receivables Report Modal */}
      {receivablesReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setReceivablesReport(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">Relatório de Crediário e Recebimentos</h3>
                <p className="text-xs text-slate-500">
                  {detailCustomer ? `Cliente: ${detailCustomer.name}` : 'Todos os clientes'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onPrintDocument({
                      type: 'receivables_report',
                      format: 'a4',
                      report: receivablesReport,
                      subtitle: detailCustomer ? `Cliente: ${detailCustomer.name}` : 'Geral',
                    })
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#10B981] hover:text-[#10B981] cursor-pointer"
                >
                  Imprimir A4
                </button>
                <button
                  type="button"
                  onClick={() => setReceivablesReport(null)}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <i className="fa-solid fa-xmark" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">Em Aberto ({receivablesReport.summary.openCount})</div>
                  <div className="text-base font-bold tabular-nums mt-0.5">
                    {formatBRL(receivablesReport.summary.openCents / 100)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">Vencidas ({receivablesReport.summary.overdueCount})</div>
                  <div className="text-base font-bold text-[#EF4444] tabular-nums mt-0.5">
                    {formatBRL(receivablesReport.summary.overdueCents / 100)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">A Vencer ({receivablesReport.summary.dueSoonCount})</div>
                  <div className="text-base font-bold text-amber-600 tabular-nums mt-0.5">
                    {formatBRL(receivablesReport.summary.dueSoonCents / 100)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500">Recebido no Período</div>
                  <div className="text-base font-bold text-[#10B981] tabular-nums mt-0.5">
                    {formatBRL(receivablesReport.summary.receivedInPeriodCents / 100)}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                      <th className="py-2 px-3">Cliente</th>
                      <th className="py-2 px-3">Parcela</th>
                      <th className="py-2 px-3">Vencimento</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Restante</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {receivablesReport.receivables.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 px-3 font-medium">{r.customerName}</td>
                        <td className="py-2 px-3">
                          {r.description} ({r.installmentNumber}/{r.totalInstallments})
                        </td>
                        <td className="py-2 px-3 tabular-nums">{r.dueDate}</td>
                        <td className="py-2 px-3">{r.status}</td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold">
                          {formatBRL(r.remaining)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

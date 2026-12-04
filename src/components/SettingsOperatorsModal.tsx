import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import { AuditLog, CommercialSettings, Operator, OperatorPermission } from '../types';
import { formatDateTime } from '../utils/formatters';

interface SettingsOperatorsModalProps {
  isOpen: boolean;
  initialSettings: CommercialSettings | null;
  operators: Operator[];
  activeOperatorId: string;
  activeOperator?: Operator | null;
  isAuthSessionMode?: boolean;
  onClose: () => void;
  onSelectActiveOperator: (operatorId: string) => void;
  onSettingsSaved: (settings: CommercialSettings) => void;
  onOperatorsChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const DEFAULT_SETTINGS: CommercialSettings = {
  storeName: 'PDV Pessoal',
  legalName: null,
  document: null,
  phone: null,
  whatsapp: null,
  email: null,
  address: null,
  logoDataUrl: null,
  receiptHeaderText: null,
  receiptFooterText: 'Obrigado pela preferência!',
  defaultPrintFormat: '80mm',
  currencySymbol: 'R$',
  dateFormat: 'dd/MM/yyyy',
  maxDiscountPercentDefault: 15,
  expiryAlertDays: 30,
  lowStockAlertEnabled: true,
  dailySalesGoalCents: 0,
  monthlySalesGoalCents: 0,
  uiCompactMode: false,
};

type BooleanPermissionsState = Record<OperatorPermission, boolean>;

const EMPTY_PERMISSIONS: BooleanPermissionsState = {
  canSell: true,
  canCancelSale: false,
  canRefundSale: false,
  canOverrideDiscount: false,
  canChangePrices: false,
  canViewCostsMargins: false,
  canManageProducts: false,
  canAdjustStock: false,
  canApproveInventory: false,
  canManagePromotions: false,
  canManageCustomers: true,
  canAuthorizeCredit: false,
  canReceivePayments: true,
  canReversePayments: false,
  canOpenCloseCash: false,
  canViewFinancialReports: false,
  canManageSettings: false,
  canManageUsers: false,
  canViewAuditLogs: false,
  canSellExpiredBatch: false,
  canManageGoals: false,
  canApproveCommissions: false,
  canSendAnnouncements: false,
};

const PERMISSION_GROUPS: {
  title: string;
  items: { key: OperatorPermission; label: string }[];
}[] = [
  {
    title: 'Vendas & PDV',
    items: [
      { key: 'canSell', label: 'Realizar vendas no PDV' },
      { key: 'canCancelSale', label: 'Cancelar vendas' },
      { key: 'canRefundSale', label: 'Registrar devoluções/trocas' },
      { key: 'canOverrideDiscount', label: 'Liberar desconto além do limite' },
      { key: 'canSellExpiredBatch', label: 'Autorizar venda de lote vencido' },
    ],
  },
  {
    title: 'Produtos, Estoque & Promoções',
    items: [
      { key: 'canManageProducts', label: 'Cadastrar/editar produtos' },
      { key: 'canChangePrices', label: 'Alterar preços de venda' },
      { key: 'canViewCostsMargins', label: 'Visualizar custos e margens' },
      { key: 'canAdjustStock', label: 'Movimentar estoque / inventário' },
      { key: 'canApproveInventory', label: 'Aprovar inventário físico' },
      { key: 'canManagePromotions', label: 'Gerenciar promoções' },
    ],
  },
  {
    title: 'Clientes & Crediário',
    items: [
      { key: 'canManageCustomers', label: 'Gerenciar clientes/CRM' },
      { key: 'canAuthorizeCredit', label: 'Liberar venda acima do limite' },
      { key: 'canReceivePayments', label: 'Receber parcelas de crediário' },
      { key: 'canReversePayments', label: 'Estornar recebimentos de crediário' },
    ],
  },
  {
    title: 'Caixa, Financeiro & Administração',
    items: [
      { key: 'canOpenCloseCash', label: 'Abrir/fechar caixa' },
      { key: 'canViewFinancialReports', label: 'Ver financeiro, DRE e relatórios' },
      { key: 'canManageGoals', label: 'Gerenciar metas e regras de comissão' },
      { key: 'canApproveCommissions', label: 'Aprovar/pagar comissões' },
      { key: 'canSendAnnouncements', label: 'Enviar comunicados internos' },
      { key: 'canManageSettings', label: 'Alterar configurações da loja' },
      { key: 'canManageUsers', label: 'Gerenciar operadores/senhas' },
      { key: 'canViewAuditLogs', label: 'Consultar logs de auditoria' },
    ],
  },
];

function extractPermissionsFromOperator(op: Operator): BooleanPermissionsState {
  return {
    canSell: op.canSell,
    canCancelSale: op.canCancelSale,
    canRefundSale: op.canRefundSale,
    canOverrideDiscount: op.canOverrideDiscount,
    canChangePrices: op.canChangePrices,
    canViewCostsMargins: op.canViewCostsMargins,
    canManageProducts: op.canManageProducts,
    canAdjustStock: op.canAdjustStock,
    canApproveInventory: op.canApproveInventory,
    canManagePromotions: op.canManagePromotions,
    canManageCustomers: op.canManageCustomers,
    canAuthorizeCredit: op.canAuthorizeCredit,
    canReceivePayments: op.canReceivePayments,
    canReversePayments: op.canReversePayments,
    canOpenCloseCash: op.canOpenCloseCash,
    canViewFinancialReports: op.canViewFinancialReports,
    canManageSettings: op.canManageSettings,
    canManageUsers: op.canManageUsers,
    canViewAuditLogs: op.canViewAuditLogs,
    canSellExpiredBatch: op.canSellExpiredBatch,
    canManageGoals: op.canManageGoals,
    canApproveCommissions: op.canApproveCommissions,
    canSendAnnouncements: op.canSendAnnouncements,
  };
}

export function SettingsOperatorsModal({
  isOpen,
  initialSettings,
  operators,
  activeOperatorId,
  activeOperator = null,
  isAuthSessionMode = false,
  onClose,
  onSelectActiveOperator,
  onSettingsSaved,
  onOperatorsChanged,
  onNotify,
}: SettingsOperatorsModalProps) {
  const canManageSettings = activeOperator ? activeOperator.canManageSettings : true;
  const canManageUsers = activeOperator ? activeOperator.canManageUsers : true;
  const canViewAuditLogs = activeOperator ? activeOperator.canViewAuditLogs : true;

  const [tab, setTab] = useState<'company' | 'operators' | 'audit'>('company');

  // Company / Commercial Settings form
  const [form, setForm] = useState<CommercialSettings>(initialSettings ?? DEFAULT_SETTINGS);
  const [dailyGoalStr, setDailyGoalStr] = useState('0');
  const [monthlyGoalStr, setMonthlyGoalStr] = useState('0');
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Operator form
  const [editingOpId, setEditingOpId] = useState<string | null>(null);
  const [opName, setOpName] = useState('');
  const [opLogin, setOpLogin] = useState('');
  const [opPassword, setOpPassword] = useState('');
  const [opRole, setOpRole] = useState<'admin' | 'manager' | 'cashier' | 'custom'>('cashier');
  const [opPin, setOpPin] = useState('');
  const [maxDiscountPercent, setMaxDiscountPercent] = useState('10');
  const [defaultCommissionPercent, setDefaultCommissionPercent] = useState('0');
  const [perms, setPerms] = useState<BooleanPermissionsState>({ ...EMPTY_PERMISSIONS });
  const [opActive, setOpActive] = useState(true);
  const [isSavingOp, setIsSavingOp] = useState(false);

  // Reset password inline panel
  const [resetTargetOp, setResetTargetOp] = useState<Operator | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Audit logs & filters
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [auditModuleFilter, setAuditModuleFilter] = useState('all');
  const [auditOutcomeFilter, setAuditOutcomeFilter] = useState('all');
  const [auditOperatorFilter, setAuditOperatorFilter] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditStartDate, setAuditStartDate] = useState('');
  const [auditEndDate, setAuditEndDate] = useState('');
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const base = initialSettings ?? DEFAULT_SETTINGS;
    setForm(base);
    setDailyGoalStr((base.dailySalesGoalCents / 100).toFixed(2));
    setMonthlyGoalStr((base.monthlySalesGoalCents / 100).toFixed(2));
  }, [isOpen, initialSettings]);

  const loadAuditLogs = useCallback(async () => {
    setIsLoadingAudit(true);
    try {
      const logs = await api.fetchAuditLogs({
        module: auditModuleFilter !== 'all' ? auditModuleFilter : undefined,
        outcome: auditOutcomeFilter !== 'all' ? auditOutcomeFilter : undefined,
        operatorId: auditOperatorFilter || undefined,
        startDate: auditStartDate || undefined,
        endDate: auditEndDate || undefined,
        search: auditSearch.trim() || undefined,
        limit: 120,
      });
      setAuditLogs(logs);
    } catch {
      // keep existing
    } finally {
      setIsLoadingAudit(false);
    }
  }, [
    auditModuleFilter,
    auditOutcomeFilter,
    auditOperatorFilter,
    auditStartDate,
    auditEndDate,
    auditSearch,
  ]);

  useEffect(() => {
    if (isOpen && tab === 'audit' && canViewAuditLogs) {
      void loadAuditLogs();
    }
  }, [isOpen, tab, canViewAuditLogs, loadAuditLogs]);

  if (!isOpen) return null;

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      onNotify('error', 'Formato inválido. Use PNG, JPG ou WebP.');
      return;
    }
    if (file.size > 300 * 1024) {
      onNotify('error', 'A logo deve ter no máximo 300 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, logoDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) return;
    setIsSavingSettings(true);
    try {
      const dailyNum = Number(dailyGoalStr.replace(',', '.'));
      const monthlyNum = Number(monthlyGoalStr.replace(',', '.'));
      const saved = await api.saveCommercialSettings({
        ...form,
        storeName: form.storeName.trim() || 'PDV Pessoal',
        dailySalesGoalCents:
          Number.isNaN(dailyNum) || dailyNum < 0 ? 0 : Math.round(dailyNum * 100),
        monthlySalesGoalCents:
          Number.isNaN(monthlyNum) || monthlyNum < 0 ? 0 : Math.round(monthlyNum * 100),
      });
      onSettingsSaved(saved);
      onNotify('success', 'Configurações comerciais salvas.');
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao salvar configurações.';
      onNotify('error', msg);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const resetOpForm = () => {
    setEditingOpId(null);
    setOpName('');
    setOpLogin('');
    setOpPassword('');
    setOpRole('cashier');
    setOpPin('');
    setMaxDiscountPercent('10');
    setDefaultCommissionPercent('0');
    setPerms({ ...EMPTY_PERMISSIONS });
    setOpActive(true);
  };

  const applyRolePreset = (role: 'admin' | 'manager' | 'cashier' | 'custom') => {
    setOpRole(role);
    if (role === 'admin') {
      setMaxDiscountPercent('100');
      const allTrue = Object.keys(EMPTY_PERMISSIONS).reduce(
        (acc, k) => ({ ...acc, [k]: true }),
        {} as BooleanPermissionsState
      );
      setPerms(allTrue);
    } else if (role === 'manager') {
      setMaxDiscountPercent('50');
      setPerms({
        canSell: true,
        canCancelSale: true,
        canRefundSale: true,
        canOverrideDiscount: true,
        canChangePrices: true,
        canViewCostsMargins: true,
        canManageProducts: true,
        canAdjustStock: true,
        canApproveInventory: true,
        canManagePromotions: true,
        canManageCustomers: true,
        canAuthorizeCredit: true,
        canReceivePayments: true,
        canReversePayments: true,
        canOpenCloseCash: true,
        canViewFinancialReports: true,
        canManageSettings: false,
        canManageUsers: false,
        canViewAuditLogs: true,
        canSellExpiredBatch: false,
        canManageGoals: true,
        canApproveCommissions: true,
        canSendAnnouncements: true,
      });
    } else if (role === 'cashier') {
      setMaxDiscountPercent('10');
      setPerms({
        ...EMPTY_PERMISSIONS,
        canOpenCloseCash: true,
      });
    }
  };

  const handleEditOp = (op: Operator) => {
    setEditingOpId(op.id);
    setOpName(op.name);
    setOpLogin(op.login ?? '');
    setOpPassword('');
    setOpRole(op.role as 'admin' | 'manager' | 'cashier' | 'custom');
    setOpPin('');
    setMaxDiscountPercent(String(op.maxDiscountPercent));
    setDefaultCommissionPercent(String(op.defaultCommissionPercent ?? 0));
    setPerms(extractPermissionsFromOperator(op));
    setOpActive(op.active);
  };

  const handleSaveOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) return;
    if (opName.trim().length < 2) {
      onNotify('error', 'Informe o nome do operador.');
      return;
    }
    const maxDisc = Math.max(0, Math.min(100, Number(maxDiscountPercent) || 0));
    const commPct = Math.max(0, Math.min(100, Number(defaultCommissionPercent) || 0));
    setIsSavingOp(true);
    try {
      if (editingOpId) {
        await api.updateOperator(editingOpId, {
          name: opName.trim(),
          login: opLogin.trim() || null,
          role: opRole,
          ...(opPin.trim() ? { pinCode: opPin.trim() } : {}),
          defaultCommissionPercent: commPct,
          maxDiscountPercent: maxDisc,
          ...perms,
          active: opActive,
        });
        onNotify('success', 'Operador atualizado.');
      } else {
        await api.createOperator({
          name: opName.trim(),
          login: opLogin.trim() || null,
          ...(opPassword.trim() ? { password: opPassword.trim() } : {}),
          role: opRole,
          pinCode: opPin.trim() || null,
          defaultCommissionPercent: commPct,
          maxDiscountPercent: maxDisc,
          ...perms,
          active: opActive,
        });
        onNotify('success', 'Operador cadastrado.');
      }
      resetOpForm();
      await onOperatorsChanged();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao salvar operador.';
      onNotify('error', msg);
    } finally {
      setIsSavingOp(false);
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetOp) return;
    if (resetNewPassword.trim().length < 6) {
      onNotify('error', 'A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    setIsResettingPassword(true);
    try {
      await api.resetOperatorPassword(resetTargetOp.id, {
        newPassword: resetNewPassword,
        reason: resetReason.trim() || 'Redefinição administrativa de senha',
      });
      onNotify('success', `Senha de "${resetTargetOp.name}" redefinida com sucesso.`);
      setResetTargetOp(null);
      setResetNewPassword('');
      setResetReason('');
      await onOperatorsChanged();
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Erro ao redefinir senha.');
    } finally {
      setIsResettingPassword(false);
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
        className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Configurações Comerciais, Operadores e Auditoria
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Identidade da loja, parâmetros operacionais, controle de acesso granular (RBAC) e logs imutáveis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-6 shrink-0">
          <button
            type="button"
            onClick={() => setTab('company')}
            className={`pb-2.5 text-sm font-medium border-b-2 cursor-pointer ${
              tab === 'company'
                ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Empresa & PDV
          </button>
          <button
            type="button"
            onClick={() => setTab('operators')}
            className={`pb-2.5 text-sm font-medium border-b-2 cursor-pointer ${
              tab === 'operators'
                ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Operadores & Permissões ({operators.length})
          </button>
          {canViewAuditLogs && (
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`pb-2.5 text-sm font-medium border-b-2 cursor-pointer ${
                tab === 'audit'
                  ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Auditoria
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'company' && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              {!canManageSettings && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
                  Visualização somente leitura. Seu perfil não possui permissão para alterar configurações.
                </div>
              )}

              {/* Store identity & Logo */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col items-center gap-3 text-center">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Logotipo (PNG/JPG/WebP, máx. 300KB)
                  </div>
                  {form.logoDataUrl ? (
                    <img
                      src={form.logoDataUrl}
                      alt="Logotipo da loja"
                      className="max-h-20 max-w-[160px] object-contain rounded border border-slate-200 bg-white p-1"
                    />
                  ) : (
                    <div className="h-20 w-28 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                      Sem logo
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                      <span>Enviar Logo</span>
                      <input
                        type="file"
                        disabled={!canManageSettings}
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {form.logoDataUrl && canManageSettings && (
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, logoDataUrl: null }))}
                        className="px-2.5 py-1.5 text-xs text-[#EF4444] rounded-lg border border-red-200 cursor-pointer"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                </div>

                <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Nome Fantasia *</label>
                    <input
                      type="text"
                      required
                      disabled={!canManageSettings}
                      value={form.storeName}
                      onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Razão Social</label>
                    <input
                      type="text"
                      disabled={!canManageSettings}
                      value={form.legalName ?? ''}
                      onChange={(e) =>
                        setForm({ ...form, legalName: e.target.value || null })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">CNPJ / CPF</label>
                    <input
                      type="text"
                      disabled={!canManageSettings}
                      value={form.document ?? ''}
                      onChange={(e) => setForm({ ...form, document: e.target.value || null })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Telefone / WhatsApp</label>
                    <input
                      type="text"
                      disabled={!canManageSettings}
                      value={form.phone ?? ''}
                      onChange={(e) => setForm({ ...form, phone: e.target.value || null })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-500 mb-1">Endereço completo</label>
                    <input
                      type="text"
                      disabled={!canManageSettings}
                      value={form.address ?? ''}
                      onChange={(e) => setForm({ ...form, address: e.target.value || null })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                    />
                  </div>
                </div>
              </div>

              {/* Operational Rules & Print */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Impressão Padrão</label>
                  <select
                    disabled={!canManageSettings}
                    value={form.defaultPrintFormat}
                    onChange={(e) =>
                      setForm({ ...form, defaultPrintFormat: e.target.value as '80mm' | 'a4' })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                  >
                    <option value="80mm">Térmica 80mm</option>
                    <option value="a4">Folha A4</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-500 mb-1">
                    Alerta de Validade (dias)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={!canManageSettings}
                    value={form.expiryAlertDays}
                    onChange={(e) =>
                      setForm({ ...form, expiryAlertDays: Number(e.target.value) || 30 })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-500 mb-1">
                    Meta Diária de Vendas (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!canManageSettings}
                    value={dailyGoalStr}
                    onChange={(e) => setDailyGoalStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-500 mb-1">
                    Meta Mensal de Vendas (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={!canManageSettings}
                    value={monthlyGoalStr}
                    onChange={(e) => setMonthlyGoalStr(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">
                    Cabeçalho do Cupom Térmico
                  </label>
                  <input
                    type="text"
                    disabled={!canManageSettings}
                    value={form.receiptHeaderText ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, receiptHeaderText: e.target.value || null })
                    }
                    placeholder="Ex.: Cupom sem valor fiscal"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">
                    Rodapé do Cupom Térmico
                  </label>
                  <input
                    type="text"
                    disabled={!canManageSettings}
                    value={form.receiptFooterText ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, receiptFooterText: e.target.value || null })
                    }
                    placeholder="Obrigado pela preferência!"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageSettings}
                    checked={form.lowStockAlertEnabled}
                    onChange={(e) =>
                      setForm({ ...form, lowStockAlertEnabled: e.target.checked })
                    }
                    className="accent-[#10B981]"
                  />
                  <span>Gerar alertas automáticos de estoque baixo/esgotado</span>
                </label>

                {canManageSettings && (
                  <button
                    type="submit"
                    disabled={isSavingSettings}
                    className="px-5 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white cursor-pointer"
                  >
                    {isSavingSettings ? 'Salvando...' : 'Salvar Configurações'}
                  </button>
                )}
              </div>
            </form>
          )}

          {tab === 'operators' && (
            <div className="space-y-4">
              {resetTargetOp && (
                <form
                  onSubmit={handleConfirmResetPassword}
                  className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Redefinir senha de: {resetTargetOp.name}{' '}
                      {resetTargetOp.login ? `(@${resetTargetOp.login})` : ''}
                    </div>
                    <button
                      type="button"
                      onClick={() => setResetTargetOp(null)}
                      className="text-xs text-slate-500 hover:underline cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="Nova senha (mín. 6 caracteres)"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={resetReason}
                      onChange={(e) => setResetReason(e.target.value)}
                      placeholder="Motivo da redefinição (opcional)"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={isResettingPassword}
                      className="rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      {isResettingPassword ? 'Salvando...' : 'Confirmar Nova Senha'}
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Operator list */}
                <div className="lg:col-span-5 space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Operadores Cadastrados
                  </div>
                  {operators.map((op) => {
                    const isCurrent = op.id === activeOperatorId;
                    const isLocked =
                      op.lockedUntil && new Date(op.lockedUntil).getTime() > Date.now();
                    return (
                      <div
                        key={op.id}
                        className={`rounded-lg border p-3 space-y-2 ${
                          isCurrent
                            ? 'border-[#10B981] bg-emerald-50/50 dark:bg-emerald-950/20'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {op.name}{' '}
                              {!op.active && (
                                <span className="text-xs text-slate-400">(Inativo)</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {op.login ? `@${op.login} · ` : ''}
                              Perfil: {op.role} · Desc. máx.: {op.maxDiscountPercent}% · Com.:{' '}
                              {op.defaultCommissionPercent ?? 0}%
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {op.hasPassword ? 'Com senha configurada' : 'Sem senha'}
                              {isLocked ? ' · BLOQUEADO temporariamente' : ''}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 shrink-0">
                            {!isAuthSessionMode && op.active && !isCurrent && (
                              <button
                                type="button"
                                onClick={() => onSelectActiveOperator(op.id)}
                                className="px-2 py-1 text-[11px] font-medium rounded border border-[#10B981] text-[#10B981] cursor-pointer"
                              >
                                Ativar
                              </button>
                            )}
                            {isCurrent && (
                              <span className="text-[11px] font-semibold text-[#10B981] px-1">
                                Em uso
                              </span>
                            )}
                            {canManageUsers && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleEditOp(op)}
                                  className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetTargetOp(op);
                                    setResetNewPassword('');
                                    setResetReason('');
                                  }}
                                  className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 text-amber-600 cursor-pointer"
                                >
                                  Senha
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Operator form */}
                {canManageUsers ? (
                  <form
                    onSubmit={handleSaveOperator}
                    className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {editingOpId ? 'Editar Operador' : 'Novo Operador'}
                      </h4>
                      {editingOpId && (
                        <button
                          type="button"
                          onClick={resetOpForm}
                          className="text-xs text-slate-500 underline cursor-pointer"
                        >
                          Novo operador
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Nome *</label>
                        <input
                          type="text"
                          required
                          value={opName}
                          onChange={(e) => setOpName(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Login de acesso
                        </label>
                        <input
                          type="text"
                          value={opLogin}
                          onChange={(e) => setOpLogin(e.target.value)}
                          placeholder="ex.: maria.caixa"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Perfil (Preset)
                        </label>
                        <select
                          value={opRole}
                          onChange={(e) =>
                            applyRolePreset(
                              e.target.value as 'admin' | 'manager' | 'cashier' | 'custom'
                            )
                          }
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        >
                          <option value="admin">Administrador</option>
                          <option value="manager">Gerente</option>
                          <option value="cashier">Operador de Caixa</option>
                          <option value="custom">Personalizado</option>
                        </select>
                      </div>

                      {!editingOpId && (
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            Senha inicial (mín. 6)
                          </label>
                          <input
                            type="password"
                            value={opPassword}
                            onChange={(e) => setOpPassword(e.target.value)}
                            placeholder="Opcional se sem login"
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Desconto Máximo (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={maxDiscountPercent}
                          onChange={(e) => setMaxDiscountPercent(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Comissão Padrão (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={defaultCommissionPercent}
                          onChange={(e) => setDefaultCommissionPercent(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          PIN rápido (opcional)
                        </label>
                        <input
                          type="password"
                          value={opPin}
                          onChange={(e) => setOpPin(e.target.value)}
                          placeholder="4-8 dígitos"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>

                    {/* 23 Granular RBAC Permissions */}
                    <div className="space-y-3 pt-1 max-h-64 overflow-y-auto pr-1 border-t border-slate-200 dark:border-slate-800">
                      {PERMISSION_GROUPS.map((group) => (
                        <div key={group.title} className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            {group.title}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                            {group.items.map((item) => (
                              <label
                                key={item.key}
                                className="inline-flex items-center gap-2 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={perms[item.key]}
                                  onChange={(e) =>
                                    setPerms((prev) => ({
                                      ...prev,
                                      [item.key]: e.target.checked,
                                    }))
                                  }
                                  className="accent-[#10B981]"
                                />
                                <span>{item.label}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={opActive}
                          onChange={(e) => setOpActive(e.target.checked)}
                          className="accent-[#10B981]"
                        />
                        <span>Operador ativo</span>
                      </label>

                      <button
                        type="submit"
                        disabled={isSavingOp}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] text-white cursor-pointer"
                      >
                        {isSavingOp
                          ? 'Salvando...'
                          : editingOpId
                            ? 'Atualizar Operador'
                            : 'Cadastrar Operador'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex items-center justify-center text-xs text-slate-500">
                    Seu perfil não possui permissão para criar ou editar operadores.
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'audit' && canViewAuditLogs && (
            <div className="space-y-3">
              {/* Filters */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Buscar resumo, ação ou motivo..."
                  className="col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                />
                <select
                  value={auditModuleFilter}
                  onChange={(e) => setAuditModuleFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                >
                  <option value="all">Módulo: Todos</option>
                  <option value="auth">Autenticação</option>
                  <option value="sales">Vendas</option>
                  <option value="products">Produtos</option>
                  <option value="customers">Clientes / Crediário</option>
                  <option value="cash">Caixa</option>
                  <option value="financial">Financeiro</option>
                  <option value="goals_commissions">Metas / Comissões</option>
                  <option value="operators">Operadores</option>
                  <option value="settings">Configurações</option>
                  <option value="backup">Backup</option>
                </select>
                <select
                  value={auditOutcomeFilter}
                  onChange={(e) => setAuditOutcomeFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                >
                  <option value="all">Resultado: Todos</option>
                  <option value="success">Sucesso</option>
                  <option value="denied">Negado (RBAC)</option>
                  <option value="error">Erro</option>
                </select>
                <select
                  value={auditOperatorFilter}
                  onChange={(e) => setAuditOperatorFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
                >
                  <option value="">Operador: Todos</option>
                  {operators.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => void loadAuditLogs()}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#10B981] cursor-pointer"
                  >
                    Filtrar
                  </button>
                </div>
                <div className="col-span-2 sm:col-span-3 flex items-center gap-2">
                  <span className="text-slate-500">De:</span>
                  <input
                    type="date"
                    value={auditStartDate}
                    onChange={(e) => setAuditStartDate(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                  />
                  <span className="text-slate-500">Até:</span>
                  <input
                    type="date"
                    value={auditEndDate}
                    onChange={(e) => setAuditEndDate(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                  />
                </div>
                <div className="col-span-2 sm:col-span-3 text-right text-slate-500 self-center">
                  {auditLogs.length} registros exibidos
                </div>
              </div>

              {isLoadingAudit ? (
                <div className="py-10 text-center text-xs text-slate-400">Carregando...</div>
              ) : auditLogs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Nenhum evento de auditoria encontrado para os filtros atuais.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                        <th className="py-2 px-3">Data / Hora</th>
                        <th className="py-2 px-3">Operador</th>
                        <th className="py-2 px-3">Módulo / Ação</th>
                        <th className="py-2 px-3">Resultado</th>
                        <th className="py-2 px-3">Resumo / Motivo</th>
                        <th className="py-2 px-3 text-right">Detalhes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {auditLogs.map((log) => {
                        const isExpanded = expandedAuditId === log.id;
                        const hasDiff =
                          Boolean(log.previousValues) ||
                          Boolean(log.newValues) ||
                          Boolean(log.reason) ||
                          Boolean(log.technicalContext);
                        return (
                          <React.Fragment key={log.id}>
                            <tr>
                              <td className="py-2 px-3 whitespace-nowrap tabular-nums text-slate-500">
                                {formatDateTime(log.createdAt)}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap font-medium">
                                {log.operatorName}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px]">
                                <div className="text-slate-400">{log.module || 'general'}</div>
                                <div>{log.action}</div>
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span
                                  className={`font-semibold ${
                                    log.outcome === 'denied' || log.outcome === 'error'
                                      ? 'text-[#EF4444]'
                                      : 'text-[#10B981]'
                                  }`}
                                >
                                  {log.outcome === 'denied'
                                    ? 'Negado'
                                    : log.outcome === 'error'
                                      ? 'Erro'
                                      : 'Sucesso'}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                <div>{log.summary}</div>
                                {log.reason && (
                                  <div className="text-[11px] text-amber-600 dark:text-amber-400">
                                    Motivo: {log.reason}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                {hasDiff && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedAuditId(isExpanded ? null : log.id)
                                    }
                                    className="text-[11px] font-medium text-[#10B981] hover:underline cursor-pointer"
                                  >
                                    {isExpanded ? 'Ocultar' : 'Inspecionar'}
                                  </button>
                                )}
                              </td>
                            </tr>
                            {isExpanded && (
                              <tr className="bg-slate-50/70 dark:bg-slate-950/60">
                                <td colSpan={6} className="p-3 text-[11px] font-mono space-y-1.5">
                                  {log.previousValues && (
                                    <div>
                                      <span className="font-semibold text-slate-500">Antes: </span>
                                      <span className="break-all text-slate-700 dark:text-slate-300">
                                        {JSON.stringify(log.previousValues)}
                                      </span>
                                    </div>
                                  )}
                                  {log.newValues && (
                                    <div>
                                      <span className="font-semibold text-slate-500">Depois: </span>
                                      <span className="break-all text-slate-700 dark:text-slate-300">
                                        {JSON.stringify(log.newValues)}
                                      </span>
                                    </div>
                                  )}
                                  {log.technicalContext && (
                                    <div className="text-slate-400">
                                      Contexto: {JSON.stringify(log.technicalContext)}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

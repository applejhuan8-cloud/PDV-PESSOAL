import React, { useState } from 'react';
import { api, ApiClientError } from '../services/api';
import { AppNotification, Operator, ToastType } from '../types';
import { formatDateTime } from '../utils/formatters';

interface NotificationsDrawerProps {
  isOpen: boolean;
  notifications: AppNotification[];
  unreadCount: number;
  isSyncing: boolean;
  activeOperator?: Operator | null;
  operators?: Operator[];
  onClose: () => void;
  onSync: () => Promise<void>;
  onMarkRead: (id: string, isRead: boolean) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
  onNavigate: (notification: AppNotification) => void;
  onAnnouncementCreated?: () => Promise<void> | void;
  onNotify?: (type: ToastType, message: string) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  low_stock: 'Estoque Baixo',
  out_of_stock: 'Sem Estoque',
  batch_expired: 'Lote Vencido',
  batch_expiring: 'Lote Vencendo',
  batch_expiry: 'Validade / Lote',
  payable_overdue: 'Conta a Pagar',
  overdue_payable: 'Conta a Pagar',
  receivable_overdue: 'Crediário Vencido',
  overdue_receivable: 'Crediário Vencido',
  receivable_due_soon: 'Crediário a Vencer',
  purchase_pending: 'Compra em Aberto',
  draft_purchase: 'Compra em Rascunho',
  cash_open: 'Caixa Aberto',
  cash_session: 'Caixa Aberto',
  inventory_divergence: 'Inventário Pendente',
  sales_goal: 'Meta Comercial',
  announcement: 'Comunicado',
};

export function NotificationsDrawer({
  isOpen,
  notifications,
  unreadCount,
  isSyncing,
  activeOperator = null,
  operators = [],
  onClose,
  onSync,
  onMarkRead,
  onMarkAllRead,
  onDismiss,
  onNavigate,
  onAnnouncementCreated,
  onNotify,
}: NotificationsDrawerProps) {
  const [filterUnreadOnly, setFilterUnreadOnly] = useState(false);
  const [showAnnouncementForm, setShowAnnouncementForm] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning' | 'critical'>('info');
  const [annTargetType, setAnnTargetType] = useState<'all' | 'role' | 'operator'>('all');
  const [annTargetRole, setAnnTargetRole] = useState<'admin' | 'manager' | 'cashier' | 'custom'>('cashier');
  const [annTargetOperatorId, setAnnTargetOperatorId] = useState('');
  const [isSendingAnnouncement, setIsSendingAnnouncement] = useState(false);

  if (!isOpen) return null;

  const canSendAnnouncements = activeOperator ? activeOperator.canSendAnnouncements : true;

  const visible = filterUnreadOnly
    ? notifications.filter((n) => !n.isRead)
    : notifications;

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) {
      onNotify?.('error', 'Informe título e mensagem para o comunicado.');
      return;
    }
    if (annTargetType === 'operator' && !annTargetOperatorId) {
      onNotify?.('error', 'Selecione o operador destinatário.');
      return;
    }
    setIsSendingAnnouncement(true);
    try {
      await api.createManualAnnouncement({
        title: annTitle.trim(),
        message: annMessage.trim(),
        severity: annSeverity,
        targetRole: annTargetType === 'role' ? annTargetRole : null,
        targetOperatorId: annTargetType === 'operator' ? annTargetOperatorId : null,
      });
      setAnnTitle('');
      setAnnMessage('');
      setAnnSeverity('info');
      setAnnTargetType('all');
      setAnnTargetOperatorId('');
      setShowAnnouncementForm(false);
      await onAnnouncementCreated?.();
      await onSync();
      onNotify?.('success', 'Comunicado enviado.');
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao enviar comunicado.';
      onNotify?.('error', msg);
    } finally {
      setIsSendingAnnouncement(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Central de Notificações"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Central de Notificações
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {unreadCount} não lida(s) · {notifications.length} alerta(s) ativos
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar notificações"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterUnreadOnly((prev) => !prev)}
              className={`px-2.5 py-1 rounded border cursor-pointer ${
                filterUnreadOnly
                  ? 'border-[#10B981] text-[#10B981] font-semibold'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {filterUnreadOnly ? 'Mostrando Não Lidas' : 'Somente Não Lidas'}
            </button>
            {canSendAnnouncements && (
              <button
                type="button"
                onClick={() => setShowAnnouncementForm((prev) => !prev)}
                className={`px-2.5 py-1 rounded border cursor-pointer ${
                  showAnnouncementForm
                    ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/30 text-[#10B981] font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#10B981]'
                }`}
              >
                + Novo Comunicado
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void onSync()}
              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#10B981] cursor-pointer"
            >
              {isSyncing ? 'Atualizando...' : 'Atualizar'}
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void onMarkAllRead()}
                className="px-2.5 py-1 rounded text-[#10B981] font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
              >
                Marcar Lidas
              </button>
            )}
          </div>
        </div>

        {showAnnouncementForm && canSendAnnouncements && (
          <form
            onSubmit={handleCreateAnnouncement}
            className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2.5 text-xs shrink-0"
          >
            <div className="font-semibold text-slate-800 dark:text-slate-100">
              Enviar Comunicado Interno
            </div>
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Título do comunicado *"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
            <textarea
              rows={2}
              required
              value={annMessage}
              onChange={(e) => setAnnMessage(e.target.value)}
              placeholder="Mensagem para a equipe *"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={annSeverity}
                onChange={(e) =>
                  setAnnSeverity(e.target.value as 'info' | 'warning' | 'critical')
                }
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              >
                <option value="info">Informativo</option>
                <option value="warning">Atenção</option>
                <option value="critical">Urgente</option>
              </select>
              <select
                value={annTargetType}
                onChange={(e) =>
                  setAnnTargetType(e.target.value as 'all' | 'role' | 'operator')
                }
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              >
                <option value="all">Toda a equipe</option>
                <option value="role">Por perfil/cargo</option>
                <option value="operator">Operador específico</option>
              </select>
            </div>
            {annTargetType === 'role' && (
              <select
                value={annTargetRole}
                onChange={(e) =>
                  setAnnTargetRole(
                    e.target.value as 'admin' | 'manager' | 'cashier' | 'custom'
                  )
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              >
                <option value="cashier">Caixa / Vendedor</option>
                <option value="manager">Gerente</option>
                <option value="admin">Administrador</option>
                <option value="custom">Personalizado</option>
              </select>
            )}
            {annTargetType === 'operator' && (
              <select
                value={annTargetOperatorId}
                onChange={(e) => setAnnTargetOperatorId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              >
                <option value="">Selecione o operador...</option>
                {operators
                  .filter((o) => o.active)
                  .map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.name} ({op.role})
                    </option>
                  ))}
              </select>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAnnouncementForm(false)}
                className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSendingAnnouncement}
                className="px-3 py-1 rounded bg-[#10B981] text-white font-semibold cursor-pointer"
              >
                {isSendingAnnouncement ? 'Enviando...' : 'Enviar'}
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {visible.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-400">
              Nenhuma notificação para exibir.
            </div>
          ) : (
            visible.map((notif) => {
              const borderClass =
                notif.severity === 'critical'
                  ? 'border-l-4 border-l-[#EF4444]'
                  : notif.severity === 'warning'
                    ? 'border-l-4 border-l-amber-500'
                    : 'border-l-4 border-l-[#10B981]';
              return (
                <div
                  key={notif.id}
                  className={`rounded-lg border border-slate-200 dark:border-slate-800 ${borderClass} p-3 space-y-1.5 ${
                    notif.isRead
                      ? 'bg-white dark:bg-slate-900 opacity-75'
                      : 'bg-slate-50/80 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold uppercase tracking-wide text-slate-500">
                        {CATEGORY_LABELS[notif.category] ?? notif.category}
                      </span>
                      {notif.isManual && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-[#10B981] font-semibold text-[10px]">
                          Comunicado
                        </span>
                      )}
                    </div>
                    <span className="text-slate-400 tabular-nums">
                      {formatDateTime(notif.updatedAt)}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {notif.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {notif.message}
                  </p>
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => onNavigate(notif)}
                      className="text-[#10B981] font-medium hover:underline cursor-pointer"
                    >
                      Abrir módulo
                    </button>
                    <div className="flex items-center gap-3 text-slate-500">
                      <button
                        type="button"
                        onClick={() => void onMarkRead(notif.id, !notif.isRead)}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                      >
                        {notif.isRead ? 'Marcar não lida' : 'Marcar lida'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDismiss(notif.id)}
                        className="hover:text-[#EF4444] cursor-pointer"
                      >
                        Dispensar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}

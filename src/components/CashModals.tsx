import React, { useEffect, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import type { CashMovementType, CashSession } from '../types';
import { formatBRL, formatDateTime, generateId } from '../utils/formatters';

const EXPENSE_CATEGORIES = [
  'Aluguel',
  'Água',
  'Energia',
  'Internet',
  'Funcionários',
  'Fornecedores',
  'Manutenção',
  'Transporte',
  'Impostos',
  'Taxas de maquininha',
  'Despesas diversas',
] as const;

const REVENUE_CATEGORIES = [
  'Vendas avulsas',
  'Recebimento de cliente',
  'Outras receitas',
  'Ajuste positivo',
] as const;

const PAYMENT_METHODS = [
  'Dinheiro',
  'Pix',
  'Transferência',
  'Boleto',
  'Cartão Débito',
  'Cartão Crédito',
] as const;

function parseReaisToCents(raw: string): number {
  const normalized = raw.trim().replace(/\./g, '').replace(',', '.');
  const val = Number(normalized);
  if (!Number.isFinite(val) || val < 0) return NaN;
  return Math.round(val * 100);
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const MOVEMENT_TYPE_LABELS: Record<string, { label: string; dirLabel: string; cls: string }> = {
  supply: { label: 'Suprimento', dirLabel: 'Entrada', cls: 'text-[#10B981]' },
  bleed: { label: 'Sangria', dirLabel: 'Saída', cls: 'text-[#EF4444]' },
  expense: { label: 'Despesa no Caixa', dirLabel: 'Saída', cls: 'text-[#EF4444]' },
  withdrawal: { label: 'Retirada', dirLabel: 'Saída', cls: 'text-amber-600 dark:text-amber-400' },
  adjustment: { label: 'Ajuste', dirLabel: 'Ajuste', cls: 'text-blue-600 dark:text-blue-400' },
};

// 1. Abertura de Caixa
export function OpenCashSessionModal({
  isOpen,
  onClose,
  onOpened,
  onNotify,
}: {
  isOpen: boolean;
  onClose: () => void;
  onOpened: (session: CashSession) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [openingBalance, setOpeningBalance] = useState('100,00');
  const [openedBy, setOpenedBy] = useState('Operador Principal');
  const [openingNotes, setOpeningNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setOpeningBalance('100,00');
      setOpenedBy('Operador Principal');
      setOpeningNotes('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseReaisToCents(openingBalance);
    if (Number.isNaN(cents) || cents < 0) {
      onNotify('error', 'Informe um valor inicial válido em dinheiro.');
      return;
    }
    if (openedBy.trim().length < 2) {
      onNotify('error', 'Informe o responsável pela abertura do caixa.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { session } = await api.openCashSession({
        openingBalanceCents: cents,
        openedBy: openedBy.trim(),
        openingNotes: openingNotes.trim() || null,
        idempotencyKey: generateId('open'),
      });
      onNotify('success', `Caixa aberto com fundo inicial de ${formatBRL(session.openingBalance)}.`);
      onOpened(session);
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao abrir sessão de caixa.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Abrir caixa"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Abertura de Caixa
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Valor Inicial em Dinheiro (R$) *
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              placeholder="0,00"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Responsável pela Abertura *
            </label>
            <input
              type="text"
              value={openedBy}
              onChange={(e) => setOpenedBy(e.target.value)}
              placeholder="Nome do operador"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Observações de Abertura
            </label>
            <textarea
              rows={2}
              value={openingNotes}
              onChange={(e) => setOpeningNotes(e.target.value)}
              placeholder="Notas opcionais sobre troco inicial..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white cursor-pointer"
            >
              {isSubmitting ? 'Abrindo...' : 'Confirmar Abertura'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// 2. Movimentação de Caixa
export function CashMovementModal({
  isOpen,
  session,
  initialType = 'supply',
  onClose,
  onCreated,
  onNotify,
}: {
  isOpen: boolean;
  session: CashSession | null;
  initialType?: CashMovementType;
  onClose: () => void;
  onCreated: (session: CashSession) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [movementType, setMovementType] = useState<CashMovementType>(initialType);
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [responsible, setResponsible] = useState('Operador Principal');
  const [category, setCategory] = useState<string>('Despesas diversas');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMovementType(initialType);
      setDirection(initialType === 'supply' ? 'in' : 'out');
      setAmount('');
      setDescription('');
      setResponsible(session?.openedBy || 'Operador Principal');
      setCategory('Despesas diversas');
      setNotes('');
    }
  }, [isOpen, initialType, session?.openedBy]);

  if (!isOpen || !session) return null;

  const needsJustification =
    movementType === 'adjustment' || movementType === 'bleed' || movementType === 'withdrawal';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseReaisToCents(amount);
    if (Number.isNaN(cents) || cents <= 0) {
      onNotify('error', 'Informe um valor maior que zero.');
      return;
    }
    if (description.trim().length < 2) {
      onNotify('error', 'Informe uma descrição para a movimentação.');
      return;
    }
    if (needsJustification && notes.trim().length < 3) {
      onNotify('error', 'Este tipo de movimentação exige justificativa nas observações.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { session: updated } = await api.createCashMovement(session.id, {
        movementType,
        direction: movementType === 'adjustment' ? direction : undefined,
        amountCents: cents,
        description: description.trim(),
        responsible: responsible.trim(),
        category: movementType === 'expense' ? category : undefined,
        notes: notes.trim() || null,
        idempotencyKey: generateId('cmov'),
      });
      onNotify('success', 'Movimentação de caixa registrada com sucesso.');
      onCreated(updated);
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao registrar movimentação.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Registrar movimentação de caixa"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Nova Movimentação de Caixa
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              Dinheiro esperado atual: {formatBRL(session.expectedCash)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Tipo de Movimentação *
              </label>
              <select
                value={movementType}
                onChange={(e) => {
                  const next = e.target.value as CashMovementType;
                  setMovementType(next);
                  if (next === 'supply') setDirection('in');
                  else if (next !== 'adjustment') setDirection('out');
                }}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                <option value="supply">Suprimento (Entrada)</option>
                <option value="bleed">Sangria (Saída)</option>
                <option value="expense">Despesa Paga pelo Caixa</option>
                <option value="withdrawal">Retirada (Saída)</option>
                <option value="adjustment">Ajuste Justificado</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Valor (R$) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                required
              />
            </div>
          </div>

          {movementType === 'adjustment' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Direção do Ajuste *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDirection('in')}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    direction === 'in'
                      ? 'border-[#10B981] bg-emerald-50 dark:bg-emerald-950/40 text-[#10B981]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  + Entrada em Dinheiro
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('out')}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    direction === 'out'
                      ? 'border-[#EF4444] bg-red-50 dark:bg-red-950/40 text-[#EF4444]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  - Saída em Dinheiro
                </button>
              </div>
            </div>
          )}

          {movementType === 'expense' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Categoria da Despesa (integrada ao Financeiro)
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Descrição *
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Reforço de troco / Compra de gelo"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Responsável *
              </label>
              <input
                type="text"
                value={responsible}
                onChange={(e) => setResponsible(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Observações / Justificativa {needsJustification ? '*' : '(opcional)'}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                needsJustification
                  ? 'Obrigatório informar justificativa clara...'
                  : 'Observações opcionais...'
              }
              required={needsJustification}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white cursor-pointer"
            >
              {isSubmitting ? 'Salvando...' : 'Registrar Movimentação'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// 3. Fechamento de Caixa
export function CloseCashSessionModal({
  isOpen,
  session,
  onClose,
  onClosed,
  onNotify,
}: {
  isOpen: boolean;
  session: CashSession | null;
  onClose: () => void;
  onClosed: (session: CashSession) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [countedCash, setCountedCash] = useState('');
  const [closedBy, setClosedBy] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen && session) {
      setCountedCash(session.expectedCash.toFixed(2).replace('.', ','));
      setClosedBy(session.openedBy);
      setClosingNotes('');
    }
  }, [isOpen, session]);

  if (!isOpen || !session) return null;

  const countedCents = parseReaisToCents(countedCash);
  const diffCents = Number.isNaN(countedCents)
    ? null
    : countedCents - session.expectedCashCents;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Number.isNaN(countedCents) || countedCents < 0) {
      onNotify('error', 'Informe um valor contado válido em dinheiro.');
      return;
    }
    if (closedBy.trim().length < 2) {
      onNotify('error', 'Informe o responsável pelo fechamento.');
      return;
    }

    setIsSubmitting(true);
    try {
      const { session: closed } = await api.closeCashSession(session.id, {
        countedCashCents: countedCents,
        closedBy: closedBy.trim(),
        closingNotes: closingNotes.trim() || null,
        idempotencyKey: generateId('close'),
      });
      onNotify('success', 'Caixa fechado com sucesso. Sessão bloqueada para auditoria.');
      onClosed(closed);
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao fechar sessão de caixa.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Fechar caixa"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Conferência e Fechamento de Caixa
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Saldo Inicial</span>
              <span className="tabular-nums font-medium">{formatBRL(session.openingBalance)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">(+) Vendas em Dinheiro</span>
              <span className="tabular-nums font-medium text-[#10B981]">{formatBRL(session.cashSales)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">(+) Suprimentos</span>
              <span className="tabular-nums font-medium">{formatBRL(session.supplies)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">(-) Sangrias / Despesas / Retiradas</span>
              <span className="tabular-nums font-medium text-[#EF4444]">
                -{formatBRL(session.bleeds + session.cashExpenses + session.withdrawals)}
              </span>
            </div>
            {session.adjustmentsCents !== 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">(±) Ajustes</span>
                <span className="tabular-nums font-medium">{formatBRL(session.adjustments)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between text-sm font-semibold text-slate-900 dark:text-slate-100">
              <span>Saldo Esperado em Dinheiro</span>
              <span className="tabular-nums">{formatBRL(session.expectedCash)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Valor Contado em Dinheiro (R$) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Responsável pelo Fechamento *
              </label>
              <input
                type="text"
                value={closedBy}
                onChange={(e) => setClosedBy(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                required
              />
            </div>
          </div>

          {diffCents !== null && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold ${
                diffCents === 0
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-[#10B981]'
                  : diffCents > 0
                    ? 'border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400'
                    : 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-[#EF4444]'
              }`}
            >
              <span>
                {diffCents === 0
                  ? 'Conferência exata (sem divergência)'
                  : diffCents > 0
                    ? 'Sobra de caixa identificada'
                    : 'Quebra / falta de caixa identificada'}
              </span>
              <span className="tabular-nums text-sm">
                {diffCents > 0 ? '+' : ''}
                {formatBRL(diffCents / 100)}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Observações de Fechamento / Divergência
            </label>
            <textarea
              rows={2}
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              placeholder="Justificativa de sobra/falta ou notas do turno..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Após o fechamento, a sessão fica bloqueada contra alterações ou reabertura.
          </p>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Fechando...' : 'Confirmar Fechamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// 4. Detalhes de Sessão de Caixa
export function CashSessionDetailModal({
  session,
  onClose,
  onPrintSession,
}: {
  session: CashSession | null;
  onClose: () => void;
  onPrintSession: (session: CashSession) => void;
}) {
  if (!session) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Detalhes da sessão de caixa"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Relatório da Sessão {session.id}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              Abertura: {formatDateTime(session.openedAt)} ({session.openedBy})
              {session.closedAt ? ` · Fechamento: ${formatDateTime(session.closedAt)} (${session.closedBy})` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPrintSession(session)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1.5"
            >
              <i className="fa-solid fa-print" aria-hidden="true" />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Saldo Inicial</p>
              <p className="text-sm font-bold tabular-nums mt-0.5">{formatBRL(session.openingBalance)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Esperado Dinheiro</p>
              <p className="text-sm font-bold tabular-nums mt-0.5">{formatBRL(session.expectedCash)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Contado Físico</p>
              <p className="text-sm font-bold tabular-nums mt-0.5">
                {session.countedCash !== null ? formatBRL(session.countedCash) : 'Em aberto'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Diferença</p>
              <p
                className={`text-sm font-bold tabular-nums mt-0.5 ${
                  session.differenceCents === null
                    ? 'text-slate-400'
                    : session.differenceCents === 0
                      ? 'text-[#10B981]'
                      : session.differenceCents > 0
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-[#EF4444]'
                }`}
              >
                {session.difference !== null
                  ? `${session.difference > 0 ? '+' : ''}${formatBRL(session.difference)}`
                  : '—'}
              </p>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Conferência por Forma de Pagamento
            </h4>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">Forma</th>
                    <th className="text-right px-3 py-2 font-medium">Qtd.</th>
                    <th className="text-right px-3 py-2 font-medium">Vendido</th>
                    <th className="text-right px-3 py-2 font-medium">Recebido Imediato</th>
                    <th className="text-right px-3 py-2 font-medium">Pendente Liquidação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {session.reconciliation.map((r) => (
                    <tr key={r.method}>
                      <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">
                        {r.method}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.transactionsCount}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">{formatBRL(r.sold)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#10B981]">
                        {formatBRL(r.receivedImmediately)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-amber-600 dark:text-amber-400">
                        {formatBRL(r.pendingSettlement)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Movimentações ({session.movements.length})
            </h4>
            {session.movements.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhuma movimentação manual registrada nesta sessão.
              </p>
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                {session.movements.map((m) => {
                  const meta = MOVEMENT_TYPE_LABELS[m.movementType] ?? {
                    label: m.movementType,
                    dirLabel: m.direction,
                    cls: 'text-slate-600',
                  };
                  return (
                    <div key={m.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          <span className={meta.cls}>{meta.label}</span> · {m.description}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateTime(m.occurredAt)} · {m.responsible}
                          {m.notes ? ` · "${m.notes}"` : ''}
                        </p>
                      </div>
                      <span
                        className={`font-semibold tabular-nums shrink-0 ${
                          m.direction === 'in' ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {m.direction === 'in' ? '+' : '-'}
                        {formatBRL(m.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {(session.openingNotes || session.closingNotes) && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs space-y-1">
              {session.openingNotes && (
                <p>
                  <strong className="text-slate-700 dark:text-slate-300">Obs. abertura:</strong>{' '}
                  {session.openingNotes}
                </p>
              )}
              {session.closingNotes && (
                <p>
                  <strong className="text-slate-700 dark:text-slate-300">Obs. fechamento:</strong>{' '}
                  {session.closingNotes}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// 5. Lançamento Financeiro (Receita / Despesa Manual)
export function FinancialEntryModal({
  isOpen,
  entryType,
  onClose,
  onSaved,
  onNotify,
}: {
  isOpen: boolean;
  entryType: 'revenue' | 'expense';
  onClose: () => void;
  onSaved: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const categories = entryType === 'revenue' ? REVENUE_CATEGORIES : EXPENSE_CATEGORIES;
  const [category, setCategory] = useState<string>(categories[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [competenceDate, setCompetenceDate] = useState(getTodayIso());
  const [status, setStatus] = useState<'pending' | 'paid'>('paid');
  const [settlementDate, setSettlementDate] = useState(getTodayIso());
  const [paymentMethod, setPaymentMethod] = useState<string>('Pix');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const today = getTodayIso();
      setCategory(entryType === 'revenue' ? REVENUE_CATEGORIES[0] : EXPENSE_CATEGORIES[0]);
      setDescription('');
      setAmount('');
      setCompetenceDate(today);
      setStatus('paid');
      setSettlementDate(today);
      setPaymentMethod('Pix');
      setNotes('');
    }
  }, [isOpen, entryType]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseReaisToCents(amount);
    if (Number.isNaN(cents) || cents <= 0) {
      onNotify('error', 'Informe um valor maior que zero.');
      return;
    }
    if (description.trim().length < 2) {
      onNotify('error', 'Informe uma descrição.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.createFinancialEntry({
        entryType,
        category,
        description: description.trim(),
        amountCents: cents,
        competenceDate,
        settlementDate: status === 'paid' ? settlementDate : null,
        paymentMethod: status === 'paid' ? paymentMethod : null,
        status,
        notes: notes.trim() || null,
        idempotencyKey: generateId('fin'),
      });
      onNotify(
        'success',
        entryType === 'revenue' ? 'Receita registrada.' : 'Despesa operacional registrada.'
      );
      onSaved();
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Erro ao salvar lançamento financeiro.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={entryType === 'revenue' ? 'Nova receita' : 'Nova despesa'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {entryType === 'revenue' ? 'Nova Receita Financeira' : 'Nova Despesa Operacional'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Categoria *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Valor (R$) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Descrição *
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                entryType === 'revenue'
                  ? 'Ex: Recebimento de encomenda / Serviço'
                  : 'Ex: Conta de energia elétrica / Aluguel loja'
              }
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Data de Competência *
              </label>
              <input
                type="date"
                value={competenceDate}
                onChange={(e) => setCompetenceDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Situação *
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'pending' | 'paid')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                <option value="paid">{entryType === 'revenue' ? 'Recebida' : 'Paga'}</option>
                <option value="pending">Pendente</option>
              </select>
            </div>
          </div>

          {status === 'paid' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Data de {entryType === 'revenue' ? 'Recebimento' : 'Pagamento'} *
                </label>
                <input
                  type="date"
                  value={settlementDate}
                  onChange={(e) => setSettlementDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Forma de Pagamento
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Observações
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalhes adicionais..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white cursor-pointer"
            >
              {isSubmitting ? 'Salvando...' : 'Salvar Lançamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

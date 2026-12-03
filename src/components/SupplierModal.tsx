import React, { useEffect, useState } from 'react';
import { api, ApiClientError, type SupplierInput } from '../services/api';
import type { Supplier, SupplierPurchaseHistoryItem } from '../types';
import { formatBRL, formatDateTime } from '../utils/formatters';

interface SupplierModalProps {
  isOpen: boolean;
  initialSupplier: Supplier | null;
  initialTab?: 'form' | 'history';
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const PURCHASE_STATUS_LABELS: Record<string, string> = {
  draft: 'Rascunho',
  received: 'Recebida',
  cancelled: 'Cancelada',
};

export function SupplierModal({
  isOpen,
  initialSupplier,
  initialTab = 'form',
  onClose,
  onSaved,
  onNotify,
}: SupplierModalProps) {
  const [tab, setTab] = useState<'form' | 'history'>('form');
  const [name, setName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [document, setDocument] = useState('');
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
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [historyItems, setHistoryItems] = useState<SupplierPurchaseHistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setTab(initialSupplier ? initialTab : 'form');

    if (initialSupplier) {
      setName(initialSupplier.name);
      setTradeName(initialSupplier.tradeName);
      setDocument(initialSupplier.document);
      setPhone(initialSupplier.phone);
      setWhatsapp(initialSupplier.whatsapp);
      setEmail(initialSupplier.email);
      setAddressZip(initialSupplier.addressZip);
      setAddressStreet(initialSupplier.addressStreet);
      setAddressNumber(initialSupplier.addressNumber);
      setAddressComplement(initialSupplier.addressComplement);
      setAddressNeighborhood(initialSupplier.addressNeighborhood);
      setAddressCity(initialSupplier.addressCity);
      setAddressState(initialSupplier.addressState);
      setNotes(initialSupplier.notes);
      setActive(initialSupplier.active);

      setIsLoadingHistory(true);
      api
        .getSupplierDetail(initialSupplier.id)
        .then((res) => setHistoryItems(res.purchaseHistory))
        .catch(() => setHistoryItems([]))
        .finally(() => setIsLoadingHistory(false));
    } else {
      setName('');
      setTradeName('');
      setDocument('');
      setPhone('');
      setWhatsapp('');
      setEmail('');
      setAddressZip('');
      setAddressStreet('');
      setAddressNumber('');
      setAddressComplement('');
      setAddressNeighborhood('');
      setAddressCity('');
      setAddressState('');
      setNotes('');
      setActive(true);
      setHistoryItems([]);
    }
  }, [isOpen, initialSupplier, initialTab]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Nome ou razão social do fornecedor é obrigatório.');
      return;
    }

    const payload: SupplierInput = {
      name: name.trim(),
      tradeName: tradeName.trim() || null,
      document: document.trim() || null,
      phone: phone.trim() || null,
      whatsapp: whatsapp.trim() || null,
      email: email.trim() || null,
      addressZip: addressZip.trim() || null,
      addressStreet: addressStreet.trim() || null,
      addressNumber: addressNumber.trim() || null,
      addressComplement: addressComplement.trim() || null,
      addressNeighborhood: addressNeighborhood.trim() || null,
      addressCity: addressCity.trim() || null,
      addressState: addressState.trim().toUpperCase() || null,
      notes: notes.trim() || null,
      active,
    };

    setIsSaving(true);
    try {
      if (initialSupplier) {
        await api.updateSupplier(initialSupplier.id, payload);
        onNotify('success', `Fornecedor "${payload.name}" atualizado.`);
      } else {
        await api.createSupplier(payload);
        onNotify('success', `Fornecedor "${payload.name}" cadastrado.`);
      }
      await onSaved();
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao salvar fornecedor.';
      setError(msg);
      onNotify('error', msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supplier-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="supplier-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {initialSupplier ? `Fornecedor: ${initialSupplier.name}` : 'Novo Fornecedor'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cadastro completo, contatos, endereço e histórico de compras
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de fornecedor"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        {initialSupplier && (
          <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-6 shrink-0">
            <button
              type="button"
              onClick={() => setTab('form')}
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'form'
                  ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Dados Cadastrais
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'history'
                  ? 'border-[#10B981] text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Histórico de Compras ({historyItems.length})
            </button>
          </div>
        )}

        {tab === 'history' && initialSupplier ? (
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">Compras Recebidas</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {initialSupplier.receivedPurchasesCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">Total Comprado</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatBRL(initialSupplier.totalPurchased)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">Saldo a Pagar</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {formatBRL(initialSupplier.openPayable)}
                </p>
              </div>
            </div>

            {isLoadingHistory ? (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Carregando histórico de compras...
              </p>
            ) : historyItems.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma compra registrada para este fornecedor.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3.5">Data</th>
                      <th className="py-2.5 px-3.5">Nota / Doc.</th>
                      <th className="py-2.5 px-3.5">Pagamento</th>
                      <th className="py-2.5 px-3.5">Situação</th>
                      <th className="py-2.5 px-3.5 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
                    {historyItems.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3.5 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300">
                          {formatDateTime(h.purchaseDate)}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-xs text-slate-900 dark:text-slate-100">
                          {h.documentNumber || h.id}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {h.paymentMode === 'installments'
                            ? `${h.installmentsCount}x a prazo`
                            : 'À vista'}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap font-medium">
                          <span
                            className={
                              h.status === 'received'
                                ? 'text-[#10B981]'
                                : h.status === 'cancelled'
                                  ? 'text-[#EF4444]'
                                  : 'text-amber-600 dark:text-amber-400'
                            }
                          >
                            {PURCHASE_STATUS_LABELS[h.status] ?? h.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatBRL(h.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
            {error && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-4 py-2.5 text-xs text-[#EF4444]">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nome ou Razão Social *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Distribuidora Central Ltda."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nome Fantasia
                </label>
                <input
                  type="text"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  placeholder="Ex.: Central Atacado"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  CPF / CNPJ
                </label>
                <input
                  type="text"
                  value={document}
                  onChange={(e) => setDocument(e.target.value)}
                  placeholder="00.000.000/0001-00"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Telefone
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(11) 3333-4444"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  WhatsApp
                </label>
                <input
                  type="text"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="(11) 99999-8888"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="contato@fornecedor.com.br"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Endereço
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    CEP
                  </label>
                  <input
                    type="text"
                    value={addressZip}
                    onChange={(e) => setAddressZip(e.target.value)}
                    placeholder="01001-000"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Logradouro
                  </label>
                  <input
                    type="text"
                    value={addressStreet}
                    onChange={(e) => setAddressStreet(e.target.value)}
                    placeholder="Av. Brasil"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nº
                  </label>
                  <input
                    type="text"
                    value={addressNumber}
                    onChange={(e) => setAddressNumber(e.target.value)}
                    placeholder="100"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Complemento
                  </label>
                  <input
                    type="text"
                    value={addressComplement}
                    onChange={(e) => setAddressComplement(e.target.value)}
                    placeholder="Galpão 2"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Bairro
                  </label>
                  <input
                    type="text"
                    value={addressNeighborhood}
                    onChange={(e) => setAddressNeighborhood(e.target.value)}
                    placeholder="Centro"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cidade
                  </label>
                  <input
                    type="text"
                    value={addressCity}
                    onChange={(e) => setAddressCity(e.target.value)}
                    placeholder="São Paulo"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    UF
                  </label>
                  <input
                    type="text"
                    maxLength={2}
                    value={addressState}
                    onChange={(e) => setAddressState(e.target.value.toUpperCase())}
                    placeholder="SP"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm uppercase text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Condições comerciais, prazos de entrega, chave Pix..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#10B981] focus:ring-[#10B981]"
                />
                <span>Fornecedor ativo para novas compras</span>
              </label>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white transition-colors cursor-pointer"
              >
                {isSaving ? 'Salvando...' : initialSupplier ? 'Salvar Alterações' : 'Cadastrar Fornecedor'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

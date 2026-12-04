import React, { useEffect, useState } from 'react';
import { api, ApiClientError } from '../services/api';
import { CsvEntity, CsvPreviewResult, InventoryCount } from '../types';

interface CsvPanelProps {
  onDataChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const ENTITY_OPTIONS: { value: CsvEntity; label: string; hint: string }[] = [
  {
    value: 'products',
    label: 'Produtos',
    hint: 'Colunas: sku, barcode, name, category, unit, price, cost_price, stock, min_stock, active, description',
  },
  {
    value: 'inventory',
    label: 'Contagem de Inventário',
    hint: 'Colunas: product_id, sku, barcode, name, snapshot_stock, counted_stock, reason',
  },
  {
    value: 'customers',
    label: 'Clientes',
    hint: 'Colunas: id, name, document, phone, whatsapp, email, address, credit_limit, active, notes',
  },
  {
    value: 'suppliers',
    label: 'Fornecedores',
    hint: 'Colunas: id, name, trade_name, document, phone, whatsapp, email, address_city, address_state, active, notes',
  },
];

export function CsvPanel({ onDataChanged, onNotify }: CsvPanelProps) {
  const [entity, setEntity] = useState<CsvEntity>('products');
  const [inventoryCounts, setInventoryCounts] = useState<InventoryCount[]>([]);
  const [selectedCountId, setSelectedCountId] = useState<string>('');
  const [csvText, setCsvText] = useState<string>('');
  const [preview, setPreview] = useState<CsvPreviewResult | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isPreviewing, setIsPreviewing] = useState<boolean>(false);
  const [isImporting, setIsImporting] = useState<boolean>(false);

  useEffect(() => {
    if (entity === 'inventory') {
      void api
        .fetchInventoryCounts()
        .then((counts) => {
          setInventoryCounts(counts);
          const open = counts.find((c) => c.status === 'open');
          if (open && !selectedCountId) setSelectedCountId(open.id);
        })
        .catch(() => {});
    }
  }, [entity, selectedCountId]);

  const handleEntityChange = (next: CsvEntity) => {
    setEntity(next);
    setPreview(null);
    setConfirmOverwrite(false);
  };

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const { filename, csv } = await api.exportCsv(entity, {
        inventoryCountId: entity === 'inventory' && selectedCountId ? selectedCountId : undefined,
      });
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('success', `Arquivo ${filename} exportado com sucesso.`);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao exportar CSV.';
      onNotify('error', msg);
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setPreview(null);
        setConfirmOverwrite(false);
      }
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handlePreview = async () => {
    if (!csvText.trim()) {
      onNotify('error', 'Selecione ou cole um conteúdo CSV antes de pré-visualizar.');
      return;
    }
    setIsPreviewing(true);
    try {
      const res = await api.previewCsvImport({
        entity,
        csvText,
        inventoryCountId: entity === 'inventory' && selectedCountId ? selectedCountId : undefined,
      });
      setPreview(res);
      setConfirmOverwrite(false);
      if (res.errors.length > 0) {
        onNotify(
          'info',
          `Prévia concluída: ${res.validRows} válidas e ${res.errors.length} erro(s) por linha.`
        );
      } else {
        onNotify('success', `Prévia validada: ${res.validRows} linha(s) pronta(s) para importar.`);
      }
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao validar CSV.';
      onNotify('error', msg);
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleCommitImport = async () => {
    if (!preview) return;
    if (preview.overwriteRequired && !confirmOverwrite) {
      onNotify('error', 'Confirme a sobrescrita de registros existentes antes de importar.');
      return;
    }
    setIsImporting(true);
    try {
      const result = await api.commitCsvImport({
        entity,
        csvText,
        inventoryCountId: entity === 'inventory' && selectedCountId ? selectedCountId : undefined,
        confirmOverwrite,
      });
      await onDataChanged();
      setPreview(null);
      setCsvText('');
      setConfirmOverwrite(false);
      onNotify(
        'success',
        `Importação concluída: ${result.created} criado(s), ${result.updated} atualizado(s).`
      );
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Erro ao importar CSV.';
      onNotify('error', msg);
    } finally {
      setIsImporting(false);
    }
  };

  const activeEntityMeta = ENTITY_OPTIONS.find((e) => e.value === entity)!;

  return (
    <div className="p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Importação e Exportação CSV
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Exporte planilhas seguras (com proteção anti-fórmula) ou importe em lote com pré-validação linha a linha.
          </p>
        </div>

        <button
          type="button"
          disabled={isExporting}
          onClick={handleExport}
          className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:border-[#10B981] hover:text-[#10B981] cursor-pointer inline-flex items-center gap-2 shrink-0"
        >
          <i className="fa-solid fa-file-csv text-sm text-[#10B981]" aria-hidden="true" />
          <span>{isExporting ? 'Exportando...' : `Exportar ${activeEntityMeta.label}`}</span>
        </button>
      </div>

      {/* Entity & Optional Inventory Count */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            Módulo / Entidade CSV
          </label>
          <select
            value={entity}
            onChange={(e) => handleEntityChange(e.target.value as CsvEntity)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            {activeEntityMeta.hint}
          </p>
        </div>

        {entity === 'inventory' && (
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Inventário Alvo (opcional para importação / exportação)
            </label>
            <select
              value={selectedCountId}
              onChange={(e) => {
                setSelectedCountId(e.target.value);
                setPreview(null);
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
            >
              <option value="">Inventário aberto mais recente / catálogo</option>
              {inventoryCounts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.status === 'open' ? 'Aberto' : 'Aprovado'})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Upload / Paste CSV */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Importar Arquivo ou Texto CSV
          </label>
          <label className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1.5">
            <i className="fa-solid fa-upload text-xs" aria-hidden="true" />
            <span>Carregar .csv</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        <textarea
          rows={6}
          value={csvText}
          onChange={(e) => {
            setCsvText(e.target.value);
            setPreview(null);
            setConfirmOverwrite(false);
          }}
          placeholder="Cole o conteúdo CSV aqui (separador vírgula ou ponto-e-vírgula) ou carregue um arquivo acima..."
          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
        />

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isPreviewing || !csvText.trim()}
            onClick={handlePreview}
            className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-45 cursor-pointer"
          >
            {isPreviewing ? 'Validando...' : 'Pré-visualizar & Validar'}
          </button>
        </div>
      </div>

      {/* Preview Results */}
      {preview && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
              <div className="text-[11px] text-slate-500">Total de Linhas</div>
              <div className="text-lg font-bold tabular-nums">{preview.totalRows}</div>
            </div>
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 p-2.5">
              <div className="text-[11px] text-emerald-600">Novos Registros</div>
              <div className="text-lg font-bold tabular-nums text-[#10B981]">
                {preview.createCount}
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 dark:border-amber-900/50 p-2.5">
              <div className="text-[11px] text-amber-600">Atualizações</div>
              <div className="text-lg font-bold tabular-nums text-amber-600">
                {preview.updateCount}
              </div>
            </div>
            <div className="rounded-lg border border-red-200 dark:border-red-900/50 p-2.5">
              <div className="text-[11px] text-[#EF4444]">Erros de Linha</div>
              <div className="text-lg font-bold tabular-nums text-[#EF4444]">
                {preview.errors.length}
              </div>
            </div>
          </div>

          {preview.errors.length > 0 && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-3 space-y-1.5">
              <div className="text-xs font-semibold text-[#EF4444]">
                Erros encontrados (linhas com erro serão ignoradas ou impedem a importação):
              </div>
              <ul className="space-y-1 text-xs text-red-700 dark:text-red-300 max-h-40 overflow-y-auto">
                {preview.errors.map((err, idx) => (
                  <li key={idx}>
                    Linha {err.line} ({err.field}): {err.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {preview.previewRows.length > 0 && (
            <div className="overflow-x-auto max-h-60 rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-500">
                    <th className="py-2 px-3">Linha</th>
                    <th className="py-2 px-3">Ação</th>
                    <th className="py-2 px-3">Identificador</th>
                    <th className="py-2 px-3">Registro</th>
                    <th className="py-2 px-3">Detalhe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {preview.previewRows.map((row) => (
                    <tr key={row.line}>
                      <td className="py-1.5 px-3 font-mono">{row.line}</td>
                      <td className="py-1.5 px-3 font-semibold">
                        {row.action === 'create'
                          ? 'Criar'
                          : row.action === 'update'
                            ? 'Atualizar'
                            : 'Erro'}
                      </td>
                      <td className="py-1.5 px-3 font-mono">{row.identifier}</td>
                      <td className="py-1.5 px-3">{row.label}</td>
                      <td className="py-1.5 px-3 text-slate-500">{row.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {preview.overwriteRequired && (
            <label className="flex items-start gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmOverwrite}
                onChange={(e) => setConfirmOverwrite(e.target.checked)}
                className="mt-0.5 accent-amber-600"
              />
              <span>
                Este arquivo atualizará {preview.updateCount} registro(s) já existente(s). Confirmo a
                sobrescrita dos campos informados no CSV.
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={
                isImporting ||
                preview.validRows === 0 ||
                (preview.overwriteRequired && !confirmOverwrite)
              }
              onClick={handleCommitImport}
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-45 text-white cursor-pointer"
            >
              {isImporting
                ? 'Importando...'
                : `Confirmar Importação (${preview.validRows} linha${preview.validRows === 1 ? '' : 's'})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

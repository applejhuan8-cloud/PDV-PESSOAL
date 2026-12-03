import React, { useRef, useState } from 'react';
import {
  api,
  ApiClientError,
  type BackupValidationResult,
  type LegacyImportStatus,
} from '../services/api';
import type { LegacyDetectionResult } from '../services/legacyMigration';
import { formatDateTime } from '../utils/formatters';

interface DataManagementModalProps {
  isOpen: boolean;
  importStatus: LegacyImportStatus | null;
  legacyDetection: LegacyDetectionResult;
  onClose: () => void;
  onDataChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function DataManagementModal({
  isOpen,
  importStatus,
  legacyDetection,
  onClose,
  onDataChanged,
  onNotify,
}: DataManagementModalProps) {
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  const [pendingBackup, setPendingBackup] = useState<unknown | null>(null);
  const [validationResult, setValidationResult] = useState<BackupValidationResult | null>(null);
  const [backupFileName, setBackupFileName] = useState<string>('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleImportLegacy = async () => {
    if (!legacyDetection.payload) return;
    setIsImporting(true);
    try {
      const result = await api.importLegacyData(legacyDetection.payload);
      await onDataChanged();
      onNotify(
        'success',
        `Importação concluída: ${result.importedProductsCount} produtos e ${result.importedSalesCount} vendas.`
      );
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Erro ao importar dados do navegador.';
      onNotify('error', msg);
    } finally {
      setIsImporting(false);
    }
  };

  const handleExportBackup = async () => {
    setIsExporting(true);
    try {
      const backup = (await api.exportBackup()) as { exportedAt?: string };
      const jsonStr = JSON.stringify(backup, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const dateSlug = (backup.exportedAt ?? new Date().toISOString()).slice(0, 10);
      anchor.href = url;
      anchor.download = `pdv-pessoal-backup-${dateSlug}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      onNotify('success', 'Backup exportado em JSON com sucesso.');
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Erro ao exportar backup.';
      onNotify('error', msg);
    } finally {
      setIsExporting(false);
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setRestoreError(null);
    setPendingBackup(null);
    setValidationResult(null);

    if (!file) {
      setBackupFileName('');
      return;
    }

    setBackupFileName(file.name);
    setIsValidating(true);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validation = await api.validateBackup(parsed);
      setPendingBackup(parsed);
      setValidationResult(validation);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof SyntaxError
            ? 'Arquivo selecionado não contém um JSON válido.'
            : 'Arquivo de backup inválido.';
      setRestoreError(msg);
      onNotify('error', msg);
    } finally {
      setIsValidating(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup || !validationResult) return;
    setIsRestoring(true);
    setRestoreError(null);
    try {
      const res = await api.restoreBackup(pendingBackup);
      await onDataChanged();
      setPendingBackup(null);
      setValidationResult(null);
      setBackupFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      onNotify(
        'success',
        `Backup restaurado (${res.counts.products} produtos, ${res.counts.sales} vendas).`
      );
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Falha ao restaurar backup. Nenhuma alteração foi aplicada.';
      setRestoreError(msg);
      onNotify('error', msg);
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[#10B981]">
              <i className="fa-solid fa-database text-base" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="data-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Banco de Dados, Migração e Backup
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Armazenamento local persistente em PostgreSQL (PGLite)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de dados"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-base" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Legacy LocalStorage Migration Section */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Importação de Dados Antigos (localStorage)
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Importa produtos, vendas e tema do armazenamento anterior do navegador sem apagar os dados originais.
                </p>
              </div>
              {importStatus?.completed && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981] whitespace-nowrap shrink-0">
                  <i className="fa-solid fa-circle-check" aria-hidden="true" />
                  <span>Concluída</span>
                </span>
              )}
            </div>

            {importStatus?.completed ? (
              <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 tabular-nums">
                Importação concluída em{' '}
                {importStatus.importedAt ? formatDateTime(importStatus.importedAt) : 'data registrada'}
                {' · '}
                {importStatus.importedProductsCount} produtos e {importStatus.importedSalesCount} vendas importadas.
              </div>
            ) : legacyDetection.corruptedKeys.length > 0 ? (
              <div className="rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs text-[#EF4444]">
                Foram detectados dados inválidos/corrompidos em:{' '}
                <span className="font-mono font-semibold">
                  {legacyDetection.corruptedKeys.join(', ')}
                </span>
                . Os dados originais foram preservados intactos e não foram substituídos.
              </div>
            ) : legacyDetection.payload ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <p className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  Encontrados:{' '}
                  <span className="font-semibold">{legacyDetection.productsCount}</span>{' '}
                  produtos e{' '}
                  <span className="font-semibold">{legacyDetection.salesCount}</span> vendas no navegador.
                </p>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={handleImportLegacy}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2"
                >
                  <i className="fa-solid fa-file-import" aria-hidden="true" />
                  <span>{isImporting ? 'Importando...' : 'Importar para o Banco'}</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhum dado antigo encontrado no localStorage deste navegador.
              </p>
            )}
          </section>

          {/* Manual JSON Backup & Restore Section */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Backup Manual (JSON)
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Exporte uma cópia completa do banco ou restaure um arquivo validado.
                </p>
              </div>
              <button
                type="button"
                disabled={isExporting}
                onClick={handleExportBackup}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <i className="fa-solid fa-download" aria-hidden="true" />
                <span>{isExporting ? 'Exportando...' : 'Exportar Backup'}</span>
              </button>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Restaurar a partir de arquivo JSON
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleSelectBackupFile}
                  className="text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 dark:file:border-slate-700 file:text-xs file:font-medium file:bg-slate-50 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-100 dark:hover:file:bg-slate-700 cursor-pointer"
                />
              </div>

              {isValidating && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Validando integridade do arquivo de backup...
                </p>
              )}

              {restoreError && (
                <div className="rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs text-[#EF4444]">
                  {restoreError}
                </div>
              )}

              {validationResult && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 space-y-3">
                  <div className="text-xs text-slate-800 dark:text-slate-200 space-y-1">
                    <p className="font-semibold">
                      Backup válido: {backupFileName} (v{validationResult.version})
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 tabular-nums">
                      Exportado em {formatDateTime(validationResult.exportedAt)} ·{' '}
                      {validationResult.counts.products} produtos ·{' '}
                      {validationResult.counts.sales} vendas ·{' '}
                      {validationResult.counts.stockMovements} movimentações
                      {(validationResult.counts.suppliers ?? 0) > 0 ||
                      (validationResult.counts.purchases ?? 0) > 0
                        ? ` · ${validationResult.counts.suppliers ?? 0} fornecedores · ${validationResult.counts.purchases ?? 0} compras`
                        : ''}
                    </p>
                    <p className="text-amber-800 dark:text-amber-300 font-medium pt-1">
                      A restauração substituirá os dados atuais do banco em uma única transação segura.
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingBackup(null);
                        setValidationResult(null);
                        setBackupFileName('');
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={isRestoring}
                      onClick={handleConfirmRestore}
                      className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#EF4444] hover:bg-red-600 disabled:opacity-50 text-white transition-colors cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <i className="fa-solid fa-rotate-left" aria-hidden="true" />
                      <span>{isRestoring ? 'Restaurando...' : 'Confirmar Restauração'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

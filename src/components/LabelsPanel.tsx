import { useMemo, useState } from 'react';
import { Product } from '../types';
import { formatBRL } from '../utils/formatters';
import { BarcodeSvg, LabelPrintItem, PrintableDocument } from './DocumentPrintView';

interface LabelsPanelProps {
  products: Product[];
  storeName: string;
  defaultPrintFormat: 'a4' | '80mm';
  onPrintDocument: (doc: PrintableDocument) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function LabelsPanel({
  products,
  storeName,
  defaultPrintFormat,
  onPrintDocument,
  onNotify,
}: LabelsPanelProps) {
  const [search, setSearch] = useState('');
  const [selectedCopies, setSelectedCopies] = useState<Record<string, number>>({});
  const [format, setFormat] = useState<'a4' | '80mm'>(defaultPrintFormat === '80mm' ? '80mm' : 'a4');
  const [showPrice, setShowPrice] = useState(true);
  const [showSku, setShowSku] = useState(true);
  const [showStoreName, setShowStoreName] = useState(true);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => p.active !== false)
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.barcode ?? '').toLowerCase().includes(q) ||
          (p.sku ?? '').toLowerCase().includes(q)
        );
      });
  }, [products, search]);

  const selectedItems = useMemo<LabelPrintItem[]>(() => {
    const items: LabelPrintItem[] = [];
    for (const product of products) {
      const copies = selectedCopies[product.id] ?? 0;
      if (copies > 0) {
        items.push({ product, copies });
      }
    }
    return items;
  }, [products, selectedCopies]);

  const totalLabelsCount = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.copies, 0),
    [selectedItems]
  );

  const setProductCopies = (productId: string, copies: number) => {
    const safe = Math.max(0, Math.min(200, Math.floor(copies)));
    setSelectedCopies((prev) => {
      if (safe === 0) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: safe };
    });
  };

  const handleSelectAllFiltered = () => {
    const next: Record<string, number> = { ...selectedCopies };
    let added = 0;
    for (const p of filteredProducts) {
      if (p.barcode || p.sku) {
        next[p.id] = Math.max(1, next[p.id] ?? 1);
        added++;
      }
    }
    if (added === 0) {
      onNotify('info', 'Nenhum produto filtrado possui código de barras ou SKU.');
      return;
    }
    setSelectedCopies(next);
    onNotify('info', `${added} produto(s) adicionados à fila de etiquetas.`);
  };

  const handlePrint = () => {
    if (selectedItems.length === 0) {
      onNotify('error', 'Selecione ao menos um produto e a quantidade de etiquetas.');
      return;
    }
    onPrintDocument({
      type: 'barcode_labels',
      format,
      items: selectedItems,
      showPrice,
      showSku,
      showStoreName,
    });
  };

  const previewProduct = selectedItems[0]?.product ?? filteredProducts[0] ?? null;

  return (
    <div className="p-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Impressão de Etiquetas e Códigos de Barras
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Selecione produtos em lote ou individualmente e imprima em folha A4 ou bobina térmica 80mm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSelectAllFiltered}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Adicionar Filtrados (1x)
          </button>
          {totalLabelsCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedCopies({})}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Limpar Seleção
            </button>
          )}
          <button
            type="button"
            disabled={totalLabelsCount === 0}
            onClick={handlePrint}
            className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#10B981] hover:bg-emerald-600 disabled:opacity-45 text-white cursor-pointer inline-flex items-center gap-2"
          >
            <i className="fa-solid fa-print text-xs" aria-hidden="true" />
            <span>Imprimir Etiquetas ({totalLabelsCount})</span>
          </button>
        </div>
      </div>

      {/* Print Options + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Configuração da Etiqueta
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                Formato de Impressão
              </label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as 'a4' | '80mm')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
              >
                <option value="a4">Folha A4 (Grade de Etiquetas)</option>
                <option value="80mm">Bobina Térmica 80mm</option>
              </select>
            </div>
            <div className="flex flex-col justify-end gap-1.5 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                  className="accent-[#10B981]"
                />
                <span>Exibir preço de venda</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSku}
                  onChange={(e) => setShowSku(e.target.checked)}
                  className="accent-[#10B981]"
                />
                <span>Exibir SKU</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showStoreName}
                  onChange={(e) => setShowStoreName(e.target.checked)}
                  className="accent-[#10B981]"
                />
                <span>Exibir nome da loja ({storeName})</span>
              </label>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 flex flex-col items-center justify-center">
          <div className="text-[11px] uppercase tracking-wide font-semibold text-slate-400 mb-2">
            Pré-visualização da Etiqueta
          </div>
          {previewProduct ? (
            <div className="w-60 rounded border border-slate-300 bg-white p-2.5 text-center text-slate-900">
              {showStoreName && (
                <div className="text-[9px] uppercase tracking-wider text-slate-500 truncate">
                  {storeName}
                </div>
              )}
              <div className="text-xs font-bold leading-tight truncate mt-0.5">
                {previewProduct.name}
              </div>
              {showSku && previewProduct.sku && (
                <div className="text-[10px] font-mono text-slate-600">
                  SKU: {previewProduct.sku}
                </div>
              )}
              <div className="my-1.5 flex justify-center">
                <BarcodeSvg
                  code={previewProduct.barcode || previewProduct.sku || previewProduct.id}
                  height={34}
                />
              </div>
              {showPrice && (
                <div className="text-sm font-extrabold tabular-nums">
                  {formatBRL(previewProduct.price)}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-400">Nenhum produto disponível para prévia.</p>
          )}
        </div>
      </div>

      {/* Product Selector Table */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <i
            className="fa-solid fa-magnifying-glass text-xs text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar produto por nome, código de barras ou SKU..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#10B981] focus:outline-none"
          />
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Produto</th>
                <th className="py-2.5 px-4">Código de Barras / SKU</th>
                <th className="py-2.5 px-4 text-right">Preço</th>
                <th className="py-2.5 px-4 text-right">Cópias</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredProducts.map((product) => {
                const copies = selectedCopies[product.id] ?? 0;
                return (
                  <tr
                    key={product.id}
                    className={copies > 0 ? 'bg-emerald-50/40 dark:bg-emerald-950/15' : ''}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {product.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {product.category}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                      <div>{product.barcode || 'Sem código de barras'}</div>
                      {product.sku && (
                        <div className="text-[11px] text-slate-400">SKU: {product.sku}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatBRL(product.price)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setProductCopies(product.id, copies - 1)}
                          disabled={copies === 0}
                          className="h-7 w-7 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={copies}
                          onChange={(e) => setProductCopies(product.id, Number(e.target.value) || 0)}
                          aria-label={`Quantidade de etiquetas para ${product.name}`}
                          className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-center text-xs tabular-nums text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => setProductCopies(product.id, copies + 1)}
                          className="h-7 w-7 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

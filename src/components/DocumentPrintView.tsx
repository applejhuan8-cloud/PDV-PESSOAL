import { useMemo } from 'react';
import {
  CommercialSettings,
  CustomerReceivable,
  InventoryCount,
  InventoryDivergenceReport,
  Product,
  ReceivablesReport,
  Sale,
  SaleCancellation,
  SaleReturn,
  StockMovement,
} from '../types';
import { encodeBarcodePattern } from '../utils/barcode';
import { formatBRL, formatDateTime } from '../utils/formatters';

export interface LabelPrintItem {
  product: Product;
  copies: number;
}

export type PrintableDocument =
  | {
      type: 'barcode_labels';
      format: 'a4' | '80mm';
      items: LabelPrintItem[];
      showPrice: boolean;
      showSku: boolean;
      showStoreName: boolean;
    }
  | {
      type: 'post_sale_voucher';
      format: 'a4' | '80mm';
      mode: 'return' | 'cancellation';
      sale: Sale;
      saleReturn?: SaleReturn;
      cancellation?: SaleCancellation;
    }
  | {
      type: 'inventory_report';
      format: 'a4';
      inventoryCount: InventoryCount;
    }
  | {
      type: 'stock_movements_report';
      format: 'a4';
      movements: StockMovement[];
      subtitle?: string;
    }
  | {
      type: 'sales_report';
      format: 'a4';
      sales: Sale[];
      subtitle?: string;
    }
  | {
      type: 'receivable_receipt';
      format: '80mm' | 'a4';
      receivable: CustomerReceivable;
      paidAmount: number;
      principalAmount?: number;
      interestAmount?: number;
      fineAmount?: number;
      discountAmount?: number;
      method: string;
    }
  | {
      type: 'receivables_report';
      format: 'a4';
      report: ReceivablesReport;
      subtitle?: string;
    }
  | {
      type: 'inventory_divergence_report';
      format: 'a4';
      report: InventoryDivergenceReport;
    };

export function BarcodeSvg({
  code,
  height = 38,
  showDigits = true,
}: {
  code: string;
  height?: number;
  showDigits?: boolean;
}) {
  const encoded = useMemo(() => encodeBarcodePattern(code), [code]);
  const totalUnits = encoded.bits.length || 1;
  const barRects = useMemo(() => {
    const rects: { x: number; w: number }[] = [];
    let i = 0;
    while (i < encoded.bits.length) {
      if (encoded.bits[i] === '1') {
        let len = 1;
        while (encoded.bits[i + len] === '1') len++;
        rects.push({ x: i, w: len });
        i += len;
      } else {
        i++;
      }
    }
    return rects;
  }, [encoded.bits]);

  return (
    <div className="inline-flex flex-col items-center">
      <svg
        viewBox={`0 0 ${totalUnits} ${height}`}
        className="w-full max-w-[190px]"
        style={{ height: `${height}px` }}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Código de barras ${encoded.displayText}`}
      >
        <rect x={0} y={0} width={totalUnits} height={height} fill="#ffffff" />
        {barRects.map((r, idx) => (
          <rect key={idx} x={r.x} y={0} width={r.w} height={height} fill="#000000" />
        ))}
      </svg>
      {showDigits && (
        <span className="font-mono text-[10px] tracking-widest text-slate-900 mt-0.5">
          {encoded.displayText}
        </span>
      )}
    </div>
  );
}

export function triggerDocumentPrint(
  setDoc: (doc: PrintableDocument | null) => void,
  doc: PrintableDocument
) {
  setDoc(doc);
  document.body.classList.remove('print-report-mode', 'print-document-mode', 'print-thermal-doc');
  document.body.classList.add('print-document-mode');
  if (doc.format === '80mm') {
    document.body.classList.add('print-thermal-doc');
  }

  const cleanup = () => {
    document.body.classList.remove('print-document-mode', 'print-thermal-doc');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);

  requestAnimationFrame(() => {
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 80);
  });
}

interface DocumentPrintViewProps {
  document: PrintableDocument | null;
  settings?: CommercialSettings | null;
}

export function DocumentPrintView({ document: doc, settings }: DocumentPrintViewProps) {
  if (!doc) return null;

  const storeName = settings?.storeName || 'PDV Pessoal';

  if (doc.type === 'barcode_labels') {
    const expanded: Product[] = [];
    for (const entry of doc.items) {
      const count = Math.max(1, Math.min(200, entry.copies));
      for (let i = 0; i < count; i++) {
        expanded.push(entry.product);
      }
    }

    return (
      <div id="document-print-area" aria-hidden="true">
        <div
          style={{
            display: doc.format === '80mm' ? 'flex' : 'grid',
            flexDirection: doc.format === '80mm' ? 'column' : undefined,
            gridTemplateColumns: doc.format === 'a4' ? 'repeat(3, minmax(0, 1fr))' : undefined,
            gap: '8px',
          }}
        >
          {expanded.map((prod, idx) => {
            const code = prod.barcode || prod.sku || prod.id;
            return (
              <div
                key={`${prod.id}-${idx}`}
                style={{
                  border: '1px dashed #64748b',
                  padding: '6px 8px',
                  textAlign: 'center',
                  background: '#ffffff',
                  color: '#000000',
                  breakInside: 'avoid',
                }}
              >
                {doc.showStoreName && (
                  <div style={{ fontSize: '9px', fontWeight: 700, textTransform: 'uppercase' }}>
                    {storeName}
                  </div>
                )}
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    marginTop: '2px',
                    marginBottom: '4px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {prod.name}
                </div>
                <BarcodeSvg code={code} height={34} showDigits />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: doc.showSku && doc.showPrice ? 'space-between' : 'center',
                    alignItems: 'baseline',
                    marginTop: '4px',
                  }}
                >
                  {doc.showSku && (
                    <span style={{ fontSize: '9px', fontFamily: 'monospace' }}>
                      {prod.sku || '—'}
                    </span>
                  )}
                  {doc.showPrice && (
                    <span style={{ fontSize: '13px', fontWeight: 700 }}>
                      {formatBRL(prod.price)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (doc.type === 'post_sale_voucher') {
    const isReturn = doc.mode === 'return' && doc.saleReturn;
    const ret = doc.saleReturn;
    const canc = doc.cancellation;

    return (
      <div id="document-print-area" aria-hidden="true">
        <div style={{ textAlign: 'center', marginBottom: '8px' }}>
          <div style={{ fontSize: '14px', fontWeight: 700 }}>{storeName}</div>
          {settings?.document && <div style={{ fontSize: '10px' }}>Doc: {settings.document}</div>}
          <div style={{ fontSize: '12px', fontWeight: 700, marginTop: '4px' }}>
            {isReturn
              ? ret?.returnType === 'exchange'
                ? 'COMPROVANTE DE TROCA'
                : 'COMPROVANTE DE DEVOLUÇÃO'
              : 'COMPROVANTE DE CANCELAMENTO'}
          </div>
          <div style={{ fontSize: '10px', marginTop: '2px' }}>
            Venda Original: #{doc.sale.saleNumber ?? doc.sale.id}
            {doc.sale.customerName ? ` · Cliente: ${doc.sale.customerName}` : ''}
          </div>
          <div style={{ fontSize: '10px' }}>
            Data: {formatDateTime((isReturn ? ret?.createdAt : canc?.createdAt) ?? new Date().toISOString())}
          </div>
        </div>

        <hr style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />

        {isReturn && ret && (
          <>
            <div style={{ fontSize: '10px', marginBottom: '6px' }}>
              <div>
                <strong>Responsável:</strong> {ret.responsible}
              </div>
              <div>
                <strong>Motivo:</strong> {ret.reason}
              </div>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', borderBottom: '1px solid #000', paddingBottom: '2px' }}>
                    Item Devolvido
                  </th>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #000', paddingBottom: '2px' }}>
                    Qtd
                  </th>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #000', paddingBottom: '2px' }}>
                    Valor
                  </th>
                </tr>
              </thead>
              <tbody>
                {ret.items.map((it) => (
                  <tr key={it.id}>
                    <td style={{ padding: '2px 0' }}>{it.productName}</td>
                    <td style={{ textAlign: 'right', padding: '2px 4px' }}>{it.qty}</td>
                    <td style={{ textAlign: 'right', padding: '2px 0' }}>{formatBRL(it.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <hr style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />
            <div style={{ fontSize: '11px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Total Devolvido</span>
                <strong>{formatBRL(ret.totalReturned)}</strong>
              </div>
              {ret.refundAmount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Estorno ({ret.refundMethod})</span>
                  <strong>{formatBRL(ret.refundAmount)}</strong>
                </div>
              )}
              {ret.storeCredit > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Crédito Gerado ao Cliente</span>
                  <strong>{formatBRL(ret.storeCredit)}</strong>
                </div>
              )}
              {ret.exchangeSaleId && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Diferença da Troca</span>
                  <strong>{formatBRL(ret.exchangeDifference)}</strong>
                </div>
              )}
            </div>
          </>
        )}

        {!isReturn && canc && (
          <div style={{ fontSize: '11px' }}>
            <div>
              <strong>Operador:</strong> {canc.operatorName}
            </div>
            <div>
              <strong>Motivo:</strong> {canc.reason}
            </div>
            <div>
              <strong>Reembolso ({canc.refundMethod}):</strong> {formatBRL(canc.refundAmount)}
            </div>
            <div>
              <strong>Estoque reposto:</strong> {canc.restocked ? 'Sim' : 'Não'}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (doc.type === 'receivable_receipt') {
    return (
      <div id="document-print-area" aria-hidden="true">
        <div style={{ textAlign: 'center', marginBottom: '8px' }}>
          <div style={{ fontSize: '14px', fontWeight: 700 }}>{storeName}</div>
          <div style={{ fontSize: '11px', fontWeight: 700, marginTop: '4px' }}>
            RECIBO DE PAGAMENTO — CREDIÁRIO
          </div>
        </div>
        <hr style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />
        <div style={{ fontSize: '11px', lineHeight: 1.5 }}>
          <div>
            <strong>Cliente:</strong> {doc.receivable.customerName}
          </div>
          <div>
            <strong>Referência:</strong> {doc.receivable.description}
          </div>
          <div>
            <strong>Vencimento:</strong> {doc.receivable.dueDate}
          </div>
          <div>
            <strong>Forma de Pagamento:</strong> {doc.method}
          </div>
          {doc.principalAmount !== undefined && (
            <div>
              <strong>Principal Abatido:</strong> {formatBRL(doc.principalAmount)}
            </div>
          )}
          {(doc.interestAmount ?? 0) > 0 && (
            <div>
              <strong>Juros:</strong> {formatBRL(doc.interestAmount ?? 0)}
            </div>
          )}
          {(doc.fineAmount ?? 0) > 0 && (
            <div>
              <strong>Multa:</strong> {formatBRL(doc.fineAmount ?? 0)}
            </div>
          )}
          {(doc.discountAmount ?? 0) > 0 && (
            <div>
              <strong>Desconto:</strong> -{formatBRL(doc.discountAmount ?? 0)}
            </div>
          )}
          <div>
            <strong>Total Pago:</strong> {formatBRL(doc.paidAmount)}
          </div>
          <div>
            <strong>Saldo Restante:</strong> {formatBRL(doc.receivable.remaining)}
          </div>
        </div>
        <hr style={{ borderTop: '1px dashed #000', margin: '8px 0' }} />
        <div style={{ textAlign: 'center', fontSize: '10px' }}>
          Emitido em {formatDateTime(new Date().toISOString())}
        </div>
      </div>
    );
  }

  if (doc.type === 'receivables_report') {
    const rep = doc.report;
    return (
      <div id="document-print-area" aria-hidden="true">
        <div style={{ marginBottom: '12px' }}>
          <h1 style={{ fontSize: '16px', fontWeight: 700 }}>
            {storeName} — Relatório de Crediário e Recebimentos
          </h1>
          <p style={{ fontSize: '11px', color: '#334155', marginTop: '2px' }}>
            {doc.subtitle ? `${doc.subtitle} · ` : ''}
            Em aberto: {rep.summary.openCount} ({formatBRL(rep.summary.openCents / 100)}) ·
            Vencidas: {rep.summary.overdueCount} ({formatBRL(rep.summary.overdueCents / 100)}) ·
            Recebido no período: {formatBRL(rep.summary.receivedInPeriodCents / 100)}
          </p>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
          <thead>
            <tr>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Cliente</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Referência</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Vencimento</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Status</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Original</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Pago</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Restante</th>
            </tr>
          </thead>
          <tbody>
            {rep.receivables.map((rec) => (
              <tr key={rec.id}>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{rec.customerName}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>
                  {rec.description} ({rec.installmentNumber}/{rec.totalInstallments})
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{rec.dueDate}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{rec.status}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {formatBRL(rec.originalAmount)}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {formatBRL(rec.paidAmount)}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {formatBRL(rec.remaining)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (doc.type === 'inventory_divergence_report') {
    const rep = doc.report;
    return (
      <div id="document-print-area" aria-hidden="true">
        <div style={{ marginBottom: '12px' }}>
          <h1 style={{ fontSize: '16px', fontWeight: 700 }}>
            {storeName} — Relatório de Divergências de Inventário
          </h1>
          <p style={{ fontSize: '11px', color: '#334155', marginTop: '2px' }}>
            {rep.inventoryCount.title} · Contados: {rep.summary.countedItemsCount} · Divergentes:{' '}
            {rep.summary.divergentItemsCount} · Sobras: +{rep.summary.surplusUnits} (
            {formatBRL(rep.summary.surplusCostCents / 100)}) · Faltas: -{rep.summary.shortageUnits} (
            {formatBRL(rep.summary.shortageCostCents / 100)}) · Impacto líquido:{' '}
            <strong>{formatBRL(rep.summary.netCostImpactCents / 100)}</strong>
          </p>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
          <thead>
            <tr>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Produto</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>SKU</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Esperado</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Contado</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Diferença</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Impacto Custo</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {rep.items.map((it) => (
              <tr key={it.id}>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{it.productName}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{it.productSku || '—'}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {it.snapshotStock + it.concurrentDelta}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {it.countedStock ?? '—'}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {(it.difference ?? 0) > 0 ? `+${it.difference}` : (it.difference ?? '—')}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {formatBRL(it.costImpactCents / 100)}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{it.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (doc.type === 'inventory_report') {
    const inv = doc.inventoryCount;
    return (
      <div id="document-print-area" aria-hidden="true">
        <div style={{ marginBottom: '12px' }}>
          <h1 style={{ fontSize: '16px', fontWeight: 700 }}>
            {storeName} — Relatório de Inventário Físico
          </h1>
          <p style={{ fontSize: '11px', color: '#334155', marginTop: '2px' }}>
            {inv.title} · Status: {inv.status === 'approved' ? 'Aprovado' : 'Em aberto'} · Aberto por{' '}
            {inv.openedBy} em {formatDateTime(inv.openedAt)}
            {inv.approvedBy ? ` · Aprovado por ${inv.approvedBy}` : ''}
          </p>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
          <thead>
            <tr>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>
                Produto
              </th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>
                SKU
              </th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                Snapshot
              </th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                Contado
              </th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                Diferença
              </th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>
                Justificativa
              </th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((it) => (
              <tr key={it.id}>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{it.productName}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{it.productSku || '—'}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {it.snapshotStock}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {it.countedStock ?? '—'}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {it.difference ?? '—'}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{it.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (doc.type === 'stock_movements_report') {
    return (
      <div id="document-print-area" aria-hidden="true">
        <div style={{ marginBottom: '12px' }}>
          <h1 style={{ fontSize: '16px', fontWeight: 700 }}>
            {storeName} — Relatório de Movimentações de Estoque
          </h1>
          {doc.subtitle && <p style={{ fontSize: '11px', color: '#334155' }}>{doc.subtitle}</p>}
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
          <thead>
            <tr>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Data</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Produto</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Tipo</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Qtd</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Saldo</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {doc.movements.map((m) => (
              <tr key={m.id}>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>
                  {formatDateTime(m.createdAt)}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{m.productName}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{m.movementType}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                  {m.newStock}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{m.note || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // sales_report
  const activeSales = doc.sales.filter((s) => s.status !== 'cancelled');
  const netSum = activeSales.reduce((acc, s) => acc + (s.netTotal ?? s.total), 0);

  return (
    <div id="document-print-area" aria-hidden="true">
      <div style={{ marginBottom: '12px' }}>
        <h1 style={{ fontSize: '16px', fontWeight: 700 }}>{storeName} — Relatório de Vendas</h1>
        <p style={{ fontSize: '11px', color: '#334155' }}>
          {doc.subtitle || `Total de registros: ${doc.sales.length}`} · Receita líquida ativa:{' '}
          <strong>{formatBRL(netSum)}</strong>
        </p>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
        <thead>
          <tr>
            <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>#</th>
            <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Data</th>
            <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Cliente</th>
            <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Pagamento</th>
            <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'left' }}>Status</th>
            <th style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>Líquido</th>
          </tr>
        </thead>
        <tbody>
          {doc.sales.map((s) => (
            <tr key={s.id}>
              <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>
                {s.saleNumber ? `#${s.saleNumber}` : s.id.slice(0, 8)}
              </td>
              <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>
                {formatDateTime(s.timestamp)}
              </td>
              <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>
                {s.customerName || 'Consumidor'}
              </td>
              <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>{s.paymentMethod}</td>
              <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px' }}>
                {s.status || 'completed'}
              </td>
              <td style={{ border: '1px solid #cbd5e1', padding: '4px 6px', textAlign: 'right' }}>
                {formatBRL(s.status === 'cancelled' ? 0 : (s.netTotal ?? s.total))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

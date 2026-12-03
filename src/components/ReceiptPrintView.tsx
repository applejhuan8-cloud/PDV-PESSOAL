import { Sale } from '../types';
import { formatBRL, formatDateTime } from '../utils/formatters';

interface ReceiptPrintViewProps {
  sale: Sale | null;
}

export function ReceiptPrintView({ sale }: ReceiptPrintViewProps) {
  if (!sale) return null;

  const discountAmount = Math.max(0, sale.subtotal - sale.total);

  return (
    <div id="receipt-print-area" aria-hidden="true">
      <div style={{ textAlign: 'center', marginBottom: '8px' }}>
        <div style={{ fontSize: '14px', fontWeight: 700, letterSpacing: '0.02em' }}>
          PDV PESSOAL
        </div>
        <div style={{ fontSize: '10px', marginTop: '2px' }}>
          COMPROVANTE NÃO FISCAL
        </div>
        <div style={{ fontSize: '10px', marginTop: '2px' }}>
          {formatDateTime(sale.timestamp)}
        </div>
        <div style={{ fontSize: '10px', marginTop: '1px' }}>
          Venda: {sale.id.toUpperCase()}
        </div>
      </div>

      <div style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />

      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px' }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left', paddingBottom: '4px' }}>ITEM</th>
            <th style={{ textAlign: 'right', paddingBottom: '4px' }}>QTD</th>
            <th style={{ textAlign: 'right', paddingBottom: '4px' }}>TOTAL</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((item, idx) => (
            <tr key={`${item.productId}_${idx}`}>
              <td style={{ padding: '2px 4px 2px 0', verticalAlign: 'top' }}>
                <div>{item.name}</div>
                <div style={{ fontSize: '9px' }}>
                  {formatBRL(item.unitPrice)} un.
                </div>
              </td>
              <td style={{ textAlign: 'right', padding: '2px 4px', verticalAlign: 'top' }}>
                {item.qty}
              </td>
              <td style={{ textAlign: 'right', padding: '2px 0', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                {formatBRL(item.qty * item.unitPrice)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />

      <div style={{ fontSize: '11px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
          <span>Subtotal</span>
          <span>{formatBRL(sale.subtotal)}</span>
        </div>

        {sale.discountPercent > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
            <span>Desconto ({sale.discountPercent}%)</span>
            <span>-{formatBRL(discountAmount)}</span>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontWeight: 700,
            fontSize: '13px',
            marginTop: '4px',
            paddingTop: '4px',
            borderTop: '1px solid #000',
          }}
        >
          <span>TOTAL</span>
          <span>{formatBRL(sale.total)}</span>
        </div>
      </div>

      <div style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />

      <div style={{ fontSize: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
          <span>Pagamento</span>
          <span>{sale.paymentMethod}</span>
        </div>

        {sale.paymentMethod === 'Dinheiro' && typeof sale.amountReceived === 'number' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
              <span>Valor Recebido</span>
              <span>{formatBRL(sale.amountReceived)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
              <span>Troco</span>
              <span>{formatBRL(sale.change ?? 0)}</span>
            </div>
          </>
        )}
      </div>

      <div style={{ borderTop: '1px dashed #000', margin: '8px 0 6px 0' }} />

      <div style={{ textAlign: 'center', fontSize: '10px' }}>
        Obrigado pela preferência!
      </div>
    </div>
  );
}

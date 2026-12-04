import { CommercialSettings, Sale } from '../types';
import { formatBRL, formatDateTime } from '../utils/formatters';

interface ReceiptPrintViewProps {
  sale: Sale | null;
  settings?: CommercialSettings | null;
}

export function ReceiptPrintView({ sale, settings }: ReceiptPrintViewProps) {
  if (!sale) return null;

  const promoDiscount = sale.promotionDiscount ?? 0;
  const manualDiscount = sale.manualDiscount ?? 0;
  const discountAmount = Math.max(0, sale.subtotal - sale.total);
  const storeName = settings?.storeName || 'PDV PESSOAL';
  const headerText = settings?.receiptHeaderText || 'COMPROVANTE NÃO FISCAL';
  const footerText = settings?.receiptFooterText || 'Obrigado pela preferência!';

  return (
    <div id="receipt-print-area" aria-hidden="true">
      <div style={{ textAlign: 'center', marginBottom: '8px' }}>
        {settings?.logoDataUrl && (
          <img
            src={settings.logoDataUrl}
            alt={storeName}
            style={{
              maxHeight: '36px',
              maxWidth: '140px',
              margin: '0 auto 4px auto',
              objectFit: 'contain',
              display: 'block',
            }}
          />
        )}
        <div style={{ fontSize: '14px', fontWeight: 700, letterSpacing: '0.02em' }}>
          {storeName}
        </div>
        {settings?.document && (
          <div style={{ fontSize: '9px', marginTop: '1px' }}>CNPJ/CPF: {settings.document}</div>
        )}
        {settings?.phone && (
          <div style={{ fontSize: '9px' }}>Tel: {settings.phone}</div>
        )}
        {settings?.address && (
          <div style={{ fontSize: '9px' }}>{settings.address}</div>
        )}
        <div style={{ fontSize: '10px', marginTop: '3px', fontWeight: 600 }}>
          {headerText}
        </div>
        <div style={{ fontSize: '10px', marginTop: '2px' }}>
          {formatDateTime(sale.timestamp)}
        </div>
        <div style={{ fontSize: '10px', marginTop: '1px' }}>
          Venda: {sale.saleNumber ? `#${sale.saleNumber}` : sale.id.toUpperCase()}
          {sale.status === 'cancelled' ? ' (CANCELADA)' : ''}
        </div>
        {sale.customerName && (
          <div style={{ fontSize: '10px', marginTop: '1px' }}>
            Cliente: {sale.customerName}
          </div>
        )}
        {sale.operatorName && (
          <div style={{ fontSize: '9px', marginTop: '1px' }}>
            Operador: {sale.operatorName}
          </div>
        )}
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
                <div>
                  {item.name}
                  {item.isKit ? ' [Kit]' : ''}
                </div>
                <div style={{ fontSize: '9px' }}>
                  {formatBRL(item.unitPrice)} un.
                </div>
              </td>
              <td style={{ textAlign: 'right', padding: '2px 4px', verticalAlign: 'top' }}>
                {item.qty}
              </td>
              <td
                style={{
                  textAlign: 'right',
                  padding: '2px 0',
                  verticalAlign: 'top',
                  whiteSpace: 'nowrap',
                }}
              >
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

        {promoDiscount > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
            <span>Promoções</span>
            <span>-{formatBRL(promoDiscount)}</span>
          </div>
        )}

        {(manualDiscount > 0 || (sale.discountPercent > 0 && promoDiscount === 0)) && (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
            <span>Desconto ({sale.discountPercent}%)</span>
            <span>-{formatBRL(manualDiscount > 0 ? manualDiscount : discountAmount)}</span>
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

        {(sale.returned ?? 0) > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2px', fontSize: '10px' }}>
            <span>Devolvido</span>
            <span>-{formatBRL(sale.returned ?? 0)}</span>
          </div>
        )}
      </div>

      <div style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />

      <div style={{ fontSize: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
          <span>Pagamento</span>
          <span>{sale.paymentMethod}</span>
        </div>

        {sale.payments && sale.payments.length > 1 && (
          <div style={{ marginTop: '2px', marginBottom: '3px', paddingLeft: '6px' }}>
            {sale.payments.map((p, i) => (
              <div key={p.id ?? i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px' }}>
                <span>• {p.method}</span>
                <span>{formatBRL(p.amount)}</span>
              </div>
            ))}
          </div>
        )}

        {(sale.downPaymentCents ?? 0) > 0 && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px', fontSize: '9px' }}>
              <span>Entrada ({sale.downPaymentMethod || 'Dinheiro'})</span>
              <span>{formatBRL((sale.downPaymentCents ?? 0) / 100)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px', fontSize: '9px' }}>
              <span>Financiado no Crediário</span>
              <span>{formatBRL((sale.financedCents ?? 0) / 100)}</span>
            </div>
          </>
        )}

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

      <div style={{ textAlign: 'center', fontSize: '10px' }}>{footerText}</div>
    </div>
  );
}

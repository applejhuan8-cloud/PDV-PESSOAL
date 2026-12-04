import { z } from 'zod';
import { validateCustomerDocument } from '../utils/validators';

export const PAYMENT_METHODS = [
  'Dinheiro',
  'Pix',
  'Cartão Débito',
  'Cartão Crédito',
  'Crediário',
  'Crédito Cliente',
] as const;

export const paymentMethodSchema = z.enum(PAYMENT_METHODS);

export const STOCK_MOVEMENT_TYPES = [
  'entry',
  'exit',
  'adjustment_in',
  'adjustment_out',
  'loss',
  'damage',
  'inventory',
  'correction',
] as const;

export const stockMovementTypeSchema = z.enum(STOCK_MOVEMENT_TYPES);

export const categoryCreateSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1, 'Nome da categoria é obrigatório.').max(120),
  active: z.boolean().optional().default(true),
});

export const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  active: z.boolean().optional(),
});

export const productKitComponentInputSchema = z.object({
  componentProductId: z.string().trim().min(1, 'Componente do kit é obrigatório.'),
  qty: z.number().int('Quantidade no kit deve ser inteira.').positive('Quantidade deve ser maior que zero.'),
});

export const productCreateSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1, 'Nome do produto é obrigatório.').max(200),
  barcode: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  sku: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  description: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  categoryId: z.string().trim().min(1).max(100).optional().nullable(),
  category: z.string().trim().max(120).optional().default('Geral'),
  salePriceCents: z
    .number()
    .int('Preço de venda deve ser inteiro em centavos.')
    .positive('Preço de venda deve ser maior que zero.'),
  costPriceCents: z
    .number()
    .int('Preço de custo deve ser inteiro em centavos.')
    .nonnegative('Preço de custo não pode ser negativo.')
    .optional()
    .nullable(),
  stock: z
    .number()
    .int('Estoque deve ser inteiro.')
    .nonnegative('Estoque não pode ser negativo.')
    .default(0),
  minStock: z
    .number()
    .int('Estoque mínimo deve ser inteiro.')
    .nonnegative('Estoque mínimo não pode ser negativo.')
    .default(0),
  unit: z.string().trim().min(1).max(20).default('un'),
  active: z.boolean().default(true),
  isKit: z.boolean().optional().default(false),
  trackBatches: z.boolean().optional().default(false),
  imageDataUrl: z
    .string()
    .trim()
    .max(300000, 'Imagem excede o tamanho máximo suportado (300 KB).')
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  comboValidFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inicial do combo deve estar no formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  comboValidTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data final do combo deve estar no formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  kitComponents: z.array(productKitComponentInputSchema).optional(),
  priceReason: z.string().trim().max(250).optional(),
});

export const productUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    barcode: z
      .string()
      .trim()
      .max(64)
      .optional()
      .nullable()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
    sku: z
      .string()
      .trim()
      .max(64)
      .optional()
      .nullable()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
    description: z
      .string()
      .trim()
      .max(1000)
      .optional()
      .nullable()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
    categoryId: z.string().trim().min(1).max(100).optional().nullable(),
    category: z.string().trim().min(1).max(120).optional(),
    salePriceCents: z.number().int().positive().optional(),
    costPriceCents: z.number().int().nonnegative().optional().nullable(),
    stock: z.number().int().nonnegative().optional(),
    minStock: z.number().int().nonnegative().optional(),
    unit: z.string().trim().min(1).max(20).optional(),
    active: z.boolean().optional(),
    isKit: z.boolean().optional(),
    trackBatches: z.boolean().optional(),
    imageDataUrl: z
      .string()
      .trim()
      .max(300000, 'Imagem excede o tamanho máximo suportado (300 KB).')
      .optional()
      .nullable()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
    comboValidFrom: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .nullable(),
    comboValidTo: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .nullable(),
    kitComponents: z.array(productKitComponentInputSchema).optional(),
    stockNote: z.string().trim().max(250).optional(),
    priceReason: z.string().trim().max(250).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualização.',
  });

export const stockMovementCreateSchema = z
  .object({
    productId: z.string().trim().min(1, 'Produto é obrigatório.'),
    movementType: stockMovementTypeSchema,
    quantity: z.number().int('Quantidade deve ser inteira.').positive().optional(),
    countedStock: z
      .number()
      .int('Quantidade contada deve ser inteira.')
      .nonnegative('Estoque contado não pode ser negativo.')
      .optional(),
    correctionDirection: z.enum(['in', 'out']).optional(),
    unitCostCents: z
      .number()
      .int('Custo unitário deve ser inteiro em centavos.')
      .nonnegative('Custo unitário não pode ser negativo.')
      .optional()
      .nullable(),
    note: z
      .string()
      .trim()
      .min(3, 'Informe uma justificativa com ao menos 3 caracteres.')
      .max(300),
    referenceType: z.string().trim().max(60).optional().nullable(),
    referenceId: z.string().trim().max(120).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.movementType === 'inventory') {
      if (data.countedStock === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['countedStock'],
          message: 'Informe o saldo contado para o inventário físico.',
        });
      }
      return;
    }

    if (data.quantity === undefined || data.quantity <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['quantity'],
        message: 'Informe uma quantidade inteira maior que zero.',
      });
    }

    if (data.movementType === 'correction' && !data.correctionDirection) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['correctionDirection'],
        message: 'Informe a direção da correção (entrada ou saída).',
      });
    }
  });

export const salePaymentSplitSchema = z.object({
  method: z.enum(['Dinheiro', 'Pix', 'Cartão Débito', 'Cartão Crédito', 'Crédito Cliente']),
  amountCents: z.number().int().positive('Valor do pagamento deve ser maior que zero.'),
  amountReceivedCents: z.number().int().nonnegative().optional().nullable(),
});

export const saleCreditInstallmentPlanSchema = z.object({
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Vencimento deve estar no formato AAAA-MM-DD.'),
  amountCents: z.number().int().positive('Valor da parcela deve ser maior que zero.'),
});

export const saleCreateSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1, 'Produto inválido.'),
        qty: z.number().int('Quantidade deve ser inteira.').positive('Quantidade deve ser maior que zero.'),
      })
    )
    .min(1, 'A venda deve conter ao menos um item.'),
  discountPercent: z.number().min(0).max(100).default(0),
  manualDiscountReason: z.string().trim().max(300).optional().nullable(),
  paymentMethod: paymentMethodSchema,
  amountReceivedCents: z.number().int().nonnegative().optional().nullable(),
  payments: z.array(salePaymentSplitSchema).optional(),
  downPaymentCents: z.number().int().nonnegative().optional().default(0),
  downPaymentMethod: z
    .enum(['Dinheiro', 'Pix', 'Cartão Débito', 'Cartão Crédito', 'Crédito Cliente'])
    .optional()
    .nullable(),
  creditIntervalDays: z.number().int().min(1).max(180).optional().default(30),
  creditInstallments: z.array(saleCreditInstallmentPlanSchema).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
  customerId: z.string().trim().min(1).max(100).optional().nullable(),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
  applyPromotions: z.boolean().optional().default(true),
  creditInstallmentsCount: z.number().int().min(1).max(36).optional().default(1),
  creditFirstDueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Vencimento deve estar no formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  allowCreditLimitOverride: z.boolean().optional().default(false),
  creditOverrideReason: z.string().trim().max(300).optional().nullable(),
  allowExpiredBatchOverride: z.boolean().optional().default(false),
  expiredBatchReason: z.string().trim().max(300).optional().nullable(),
});

export const settingUpdateSchema = z.object({
  value: z.unknown(),
});

export const legacyProductSchema = z.object({
  id: z.string().trim().min(1, 'ID do produto legado inválido.'),
  name: z.string().trim().min(1, 'Nome do produto legado inválido.'),
  barcode: z.string().optional().default(''),
  price: z.number().finite().nonnegative('Preço legado inválido.'),
  category: z.string().optional().default('Geral'),
  stock: z.number().int().nonnegative('Estoque legado não pode ser negativo.'),
});

export const legacySaleItemSchema = z.object({
  productId: z.string().trim().min(1).optional().nullable(),
  name: z.string().trim().min(1),
  qty: z.number().int().positive(),
  unitPrice: z.number().finite().nonnegative(),
});

export const legacySaleSchema = z.object({
  id: z.string().trim().min(1, 'ID da venda legada inválido.'),
  timestamp: z.string().refine((val) => !Number.isNaN(new Date(val).getTime()), {
    message: 'Data/hora da venda legada inválida.',
  }),
  items: z.array(legacySaleItemSchema).min(1),
  paymentMethod: z.string().trim().min(1),
  subtotal: z.number().finite().nonnegative(),
  discountPercent: z.number().finite().min(0).max(100).default(0),
  total: z.number().finite().nonnegative(),
  amountReceived: z.number().finite().nonnegative().optional().nullable(),
  change: z.number().finite().nonnegative().optional().nullable(),
});

export const legacyImportSchema = z.object({
  products: z.array(legacyProductSchema),
  sales: z.array(legacySaleSchema),
  theme: z.enum(['light', 'dark']).optional().nullable(),
});

export const BACKUP_FORMAT = 'pdv-pessoal-backup' as const;
export const BACKUP_VERSION = 1 as const;

export const backupFileSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), {
    message: 'Data de exportação inválida no arquivo de backup.',
  }),
  data: z.object({
    categories: z.array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        active: z.boolean(),
        createdAt: z.string(),
        updatedAt: z.string(),
      })
    ),
    products: z.array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        barcode: z.string().nullable(),
        sku: z.string().nullable().optional().default(null),
        description: z.string().nullable().optional().default(null),
        categoryId: z.string().nullable(),
        salePriceCents: z.number().int().nonnegative(),
        costPriceCents: z.number().int().nonnegative().nullable(),
        stock: z.number().int().nonnegative(),
        minStock: z.number().int().nonnegative(),
        unit: z.string().min(1),
        active: z.boolean(),
        isKit: z.boolean().optional().default(false),
        trackBatches: z.boolean().optional().default(false),
        imageDataUrl: z.string().nullable().optional().default(null),
        comboValidFrom: z.string().nullable().optional().default(null),
        comboValidTo: z.string().nullable().optional().default(null),
        createdAt: z.string(),
        updatedAt: z.string(),
      })
    ),
    sales: z.array(
      z.object({
        id: z.string().min(1),
        saleNumber: z.number().int().positive().nullable().optional().default(null),
        soldAt: z.string(),
        subtotalCents: z.number().int().nonnegative(),
        discountPercent: z.union([z.string(), z.number()]),
        discountCents: z.number().int().nonnegative(),
        promotionDiscountCents: z.number().int().nonnegative().optional().default(0),
        manualDiscountCents: z.number().int().nonnegative().optional().default(0),
        appliedPromotionsJson: z.unknown().optional().default([]),
        totalCents: z.number().int().nonnegative(),
        paymentMethod: z.string().min(1),
        amountReceivedCents: z.number().int().nonnegative().nullable(),
        changeCents: z.number().int().nonnegative().nullable(),
        status: z.string().min(1),
        cashSessionId: z.string().nullable().optional().default(null),
        customerId: z.string().nullable().optional().default(null),
        customerName: z.string().nullable().optional().default(null),
        operatorId: z.string().nullable().optional().default(null),
        operatorName: z.string().nullable().optional().default(null),
        returnedCents: z.number().int().nonnegative().optional().default(0),
        cancelledAt: z.string().nullable().optional().default(null),
        cancelReason: z.string().nullable().optional().default(null),
        cancelledBy: z.string().nullable().optional().default(null),
        downPaymentCents: z.number().int().nonnegative().optional().default(0),
        downPaymentMethod: z.string().nullable().optional().default(null),
        financedCents: z.number().int().nonnegative().optional().default(0),
        creditIntervalDays: z.number().int().positive().optional().default(30),
        idempotencyKey: z.string().nullable(),
        createdAt: z.string(),
      })
    ),
    saleItems: z.array(
      z.object({
        id: z.string().min(1),
        saleId: z.string().min(1),
        productId: z.string().nullable(),
        productName: z.string().min(1),
        qty: z.number().int().positive(),
        unitPriceCents: z.number().int().nonnegative(),
        unitCostCents: z.number().int().nonnegative().nullable().optional().default(null),
        lineTotalCents: z.number().int().nonnegative(),
        returnedQty: z.number().int().nonnegative().optional().default(0),
        promotionDiscountCents: z.number().int().nonnegative().optional().default(0),
        isKit: z.boolean().optional().default(false),
      })
    ),
    payments: z.array(
      z.object({
        id: z.string().min(1),
        saleId: z.string().min(1),
        method: z.string().min(1),
        amountCents: z.number().int().nonnegative(),
        amountReceivedCents: z.number().int().nonnegative().nullable(),
        changeCents: z.number().int().nonnegative().nullable(),
        paidAt: z.string(),
      })
    ),
    stockMovements: z.array(
      z.object({
        id: z.string().min(1),
        productId: z.string().min(1),
        movementType: z.string().min(1),
        qtyDelta: z.number().int(),
        previousStock: z.number().int().nonnegative(),
        newStock: z.number().int().nonnegative(),
        referenceType: z.string().nullable(),
        referenceId: z.string().nullable(),
        note: z.string().nullable(),
        createdAt: z.string(),
      })
    ),
    productPriceHistory: z
      .array(
        z.object({
          id: z.string().min(1),
          productId: z.string().min(1),
          changeType: z.string().min(1),
          previousSalePriceCents: z.number().int().nonnegative().nullable(),
          newSalePriceCents: z.number().int().nonnegative(),
          previousCostPriceCents: z.number().int().nonnegative().nullable(),
          newCostPriceCents: z.number().int().nonnegative().nullable(),
          reason: z.string().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    appSettings: z.array(
      z.object({
        key: z.string().min(1),
        value: z.unknown(),
        updatedAt: z.string(),
      })
    ),
    suppliers: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          tradeName: z.string().nullable(),
          document: z.string().nullable(),
          phone: z.string().nullable(),
          whatsapp: z.string().nullable(),
          email: z.string().nullable(),
          addressStreet: z.string().nullable(),
          addressNumber: z.string().nullable(),
          addressComplement: z.string().nullable(),
          addressNeighborhood: z.string().nullable(),
          addressCity: z.string().nullable(),
          addressState: z.string().nullable(),
          addressZip: z.string().nullable(),
          notes: z.string().nullable(),
          active: z.boolean(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    purchases: z
      .array(
        z.object({
          id: z.string().min(1),
          supplierId: z.string().min(1),
          documentNumber: z.string().nullable(),
          purchaseDate: z.string(),
          receivedAt: z.string().nullable(),
          status: z.string().min(1),
          paymentMode: z.string().min(1),
          installmentsCount: z.number().int().positive(),
          firstDueDate: z.string().nullable(),
          subtotalCents: z.number().int().nonnegative(),
          discountCents: z.number().int().nonnegative(),
          freightCents: z.number().int().nonnegative(),
          otherExpensesCents: z.number().int().nonnegative(),
          totalCents: z.number().int().nonnegative(),
          notes: z.string().nullable(),
          receiveIdempotencyKey: z.string().nullable(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    purchaseItems: z
      .array(
        z.object({
          id: z.string().min(1),
          purchaseId: z.string().min(1),
          productId: z.string().min(1),
          productName: z.string().min(1),
          unit: z.string().min(1),
          qty: z.number().int().positive(),
          unitCostCents: z.number().int().nonnegative(),
          discountCents: z.number().int().nonnegative(),
          lineTotalCents: z.number().int().nonnegative(),
          returnedQty: z.number().int().nonnegative(),
        })
      )
      .optional()
      .default([]),
    accountsPayable: z
      .array(
        z.object({
          id: z.string().min(1),
          purchaseId: z.string().nullable(),
          supplierId: z.string().min(1),
          installmentNumber: z.number().int().positive(),
          totalInstallments: z.number().int().positive(),
          description: z.string().min(1),
          documentNumber: z.string().nullable(),
          dueDate: z.string().min(1),
          originalAmountCents: z.number().int().nonnegative(),
          creditedAmountCents: z.number().int().nonnegative(),
          paidAmountCents: z.number().int().nonnegative(),
          status: z.string().min(1),
          paidAt: z.string().nullable(),
          notes: z.string().nullable(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    payablePayments: z
      .array(
        z.object({
          id: z.string().min(1),
          payableId: z.string().min(1),
          paymentDate: z.string(),
          method: z.string().min(1),
          amountCents: z.number().int().positive(),
          entryType: z.string().min(1),
          referenceType: z.string().nullable(),
          referenceId: z.string().nullable(),
          note: z.string().nullable(),
          idempotencyKey: z.string().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    purchaseReturns: z
      .array(
        z.object({
          id: z.string().min(1),
          purchaseId: z.string().min(1),
          supplierId: z.string().min(1),
          returnDate: z.string(),
          reason: z.string().min(1),
          returnType: z.string().min(1),
          totalCents: z.number().int().nonnegative(),
          financialSettlement: z.string().min(1),
          financialAppliedCents: z.number().int().nonnegative(),
          supplierCreditCents: z.number().int().nonnegative(),
          idempotencyKey: z.string().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    purchaseReturnItems: z
      .array(
        z.object({
          id: z.string().min(1),
          returnId: z.string().min(1),
          purchaseItemId: z.string().min(1),
          productId: z.string().min(1),
          productName: z.string().min(1),
          qty: z.number().int().positive(),
          unitCostCents: z.number().int().nonnegative(),
          lineTotalCents: z.number().int().nonnegative(),
        })
      )
      .optional()
      .default([]),
    cashSessions: z
      .array(
        z.object({
          id: z.string().min(1),
          status: z.string().min(1),
          openedAt: z.string(),
          closedAt: z.string().nullable(),
          openedBy: z.string().min(1),
          closedBy: z.string().nullable(),
          openingBalanceCents: z.number().int().nonnegative(),
          expectedCashCents: z.number().int().nullable(),
          countedCashCents: z.number().int().nonnegative().nullable(),
          differenceCents: z.number().int().nullable(),
          cashSalesCents: z.number().int().nonnegative().nullable(),
          pixSalesCents: z.number().int().nonnegative().nullable(),
          debitSalesCents: z.number().int().nonnegative().nullable(),
          creditSalesCents: z.number().int().nonnegative().nullable(),
          suppliesCents: z.number().int().nonnegative().nullable(),
          bleedsCents: z.number().int().nonnegative().nullable(),
          cashExpensesCents: z.number().int().nonnegative().nullable(),
          withdrawalsCents: z.number().int().nonnegative().nullable(),
          adjustmentsCents: z.number().int().nullable(),
          openingNotes: z.string().nullable(),
          closingNotes: z.string().nullable(),
          openIdempotencyKey: z.string().nullable(),
          closeIdempotencyKey: z.string().nullable(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    cashMovements: z
      .array(
        z.object({
          id: z.string().min(1),
          cashSessionId: z.string().min(1),
          movementType: z.string().min(1),
          direction: z.string().min(1),
          amountCents: z.number().int().positive(),
          description: z.string().min(1),
          responsible: z.string().min(1),
          notes: z.string().nullable(),
          occurredAt: z.string(),
          idempotencyKey: z.string().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    financialEntries: z
      .array(
        z.object({
          id: z.string().min(1),
          entryType: z.string().min(1),
          originType: z.string().min(1),
          originId: z.string().nullable(),
          category: z.string().min(1),
          description: z.string().min(1),
          amountCents: z.number().int().positive(),
          competenceDate: z.string().min(1),
          settlementDate: z.string().nullable(),
          paymentMethod: z.string().nullable(),
          status: z.string().min(1),
          notes: z.string().nullable(),
          idempotencyKey: z.string().nullable(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    operators: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          login: z.string().nullable().optional().default(null),
          passwordHash: z.string().nullable().optional().default(null),
          role: z.string().min(1),
          pinCode: z.string().nullable(),
          defaultCommissionPercent: z.union([z.string(), z.number()]).optional().default('0.00'),
          canCancelSale: z.boolean(),
          canRefundSale: z.boolean(),
          canOverrideDiscount: z.boolean(),
          maxDiscountPercent: z.union([z.string(), z.number()]),
          canApproveInventory: z.boolean(),
          canManagePromotions: z.boolean(),
          canManageSettings: z.boolean(),
          canOpenCloseCash: z.boolean().optional().default(false),
          canSell: z.boolean().optional().default(true),
          canChangePrices: z.boolean().optional().default(false),
          canViewCostsMargins: z.boolean().optional().default(false),
          canManageProducts: z.boolean().optional().default(false),
          canAdjustStock: z.boolean().optional().default(false),
          canManageCustomers: z.boolean().optional().default(true),
          canAuthorizeCredit: z.boolean().optional().default(false),
          canReceivePayments: z.boolean().optional().default(true),
          canReversePayments: z.boolean().optional().default(false),
          canViewFinancialReports: z.boolean().optional().default(false),
          canManageUsers: z.boolean().optional().default(false),
          canViewAuditLogs: z.boolean().optional().default(false),
          canSellExpiredBatch: z.boolean().optional().default(false),
          canManageGoals: z.boolean().optional().default(false),
          canApproveCommissions: z.boolean().optional().default(false),
          canSendAnnouncements: z.boolean().optional().default(false),
          active: z.boolean(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    customers: z
      .array(
        z.object({
          id: z.string().min(1),
          personType: z.string().optional().default('pf'),
          name: z.string().min(1),
          tradeName: z.string().nullable().optional().default(null),
          document: z.string().nullable(),
          birthDate: z.string().nullable().optional().default(null),
          phone: z.string().nullable(),
          whatsapp: z.string().nullable(),
          email: z.string().nullable(),
          address: z.string().nullable(),
          addressZip: z.string().nullable().optional().default(null),
          addressStreet: z.string().nullable().optional().default(null),
          addressNumber: z.string().nullable().optional().default(null),
          addressComplement: z.string().nullable().optional().default(null),
          addressNeighborhood: z.string().nullable().optional().default(null),
          addressCity: z.string().nullable().optional().default(null),
          addressState: z.string().nullable().optional().default(null),
          notes: z.string().nullable(),
          creditLimitCents: z.number().int().nonnegative(),
          storeCreditCents: z.number().int().nonnegative(),
          active: z.boolean(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    customerInteractions: z
      .array(
        z.object({
          id: z.string().min(1),
          customerId: z.string().min(1),
          interactionType: z.string().min(1),
          summary: z.string().min(1),
          details: z.string().nullable().optional().default(null),
          operatorId: z.string().nullable().optional().default(null),
          operatorName: z.string().min(1),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    customerCreditLimitLogs: z
      .array(
        z.object({
          id: z.string().min(1),
          customerId: z.string().min(1),
          previousLimitCents: z.number().int().nonnegative(),
          newLimitCents: z.number().int().nonnegative(),
          reason: z.string().min(1),
          operatorId: z.string().nullable().optional().default(null),
          operatorName: z.string().min(1),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    customerCreditLedger: z
      .array(
        z.object({
          id: z.string().min(1),
          customerId: z.string().min(1),
          entryType: z.string().min(1),
          amountCents: z.number().int().positive(),
          balanceAfterCents: z.number().int().nonnegative(),
          referenceType: z.string().nullable(),
          referenceId: z.string().nullable(),
          note: z.string().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    customerReceivables: z
      .array(
        z.object({
          id: z.string().min(1),
          saleId: z.string().nullable(),
          customerId: z.string().min(1),
          installmentNumber: z.number().int().positive(),
          totalInstallments: z.number().int().positive(),
          description: z.string().min(1),
          dueDate: z.string().min(1),
          originalAmountCents: z.number().int().nonnegative(),
          paidAmountCents: z.number().int().nonnegative(),
          status: z.string().min(1),
          paidAt: z.string().nullable(),
          notes: z.string().nullable(),
          renegotiatedFromId: z.string().nullable().optional().default(null),
          renegotiatedIntoId: z.string().nullable().optional().default(null),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    customerReceivablePayments: z
      .array(
        z.object({
          id: z.string().min(1),
          receivableId: z.string().min(1),
          paymentDate: z.string(),
          method: z.string().min(1),
          amountCents: z.number().int().positive(),
          principalCents: z.number().int().nonnegative().optional().default(0),
          interestCents: z.number().int().nonnegative().optional().default(0),
          fineCents: z.number().int().nonnegative().optional().default(0),
          discountCents: z.number().int().nonnegative().optional().default(0),
          operatorId: z.string().nullable().optional().default(null),
          operatorName: z.string().nullable().optional().default(null),
          note: z.string().nullable(),
          idempotencyKey: z.string().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    receivableRenegotiations: z
      .array(
        z.object({
          id: z.string().min(1),
          customerId: z.string().min(1),
          originalReceivableIdsJson: z.unknown(),
          originalRemainingCents: z.number().int().positive(),
          discountCents: z.number().int().nonnegative(),
          interestCents: z.number().int().nonnegative(),
          newTotalCents: z.number().int().positive(),
          installmentsCount: z.number().int().positive(),
          firstDueDate: z.string().min(1),
          intervalDays: z.number().int().positive(),
          reason: z.string().min(1),
          operatorId: z.string().nullable().optional().default(null),
          operatorName: z.string().min(1),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    customerReceivableReversals: z
      .array(
        z.object({
          id: z.string().min(1),
          paymentId: z.string().min(1),
          receivableId: z.string().min(1),
          customerId: z.string().min(1),
          reversedAmountCents: z.number().int().positive(),
          reversedPrincipalCents: z.number().int().positive(),
          reason: z.string().min(1),
          operatorId: z.string().nullable().optional().default(null),
          operatorName: z.string().min(1),
          idempotencyKey: z.string().nullable().optional().default(null),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    promotions: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          description: z.string().nullable(),
          promoType: z.string().min(1),
          scope: z.string().min(1),
          productId: z.string().nullable(),
          categoryName: z.string().nullable(),
          discountPercent: z.union([z.string(), z.number()]).nullable(),
          discountCents: z.number().int().nullable(),
          promotionalPriceCents: z.number().int().nullable(),
          buyQty: z.number().int().nullable(),
          getQty: z.number().int().nullable(),
          progressiveTiersJson: z.unknown().nullable(),
          startsAt: z.string().nullable(),
          endsAt: z.string().nullable(),
          usageLimit: z.number().int().nullable(),
          usageCount: z.number().int().nonnegative(),
          priority: z.number().int(),
          combinable: z.boolean(),
          incompatibleGroup: z.string().nullable(),
          validDaysJson: z.unknown().nullable().optional().default(null),
          validStartTime: z.string().nullable().optional().default(null),
          validEndTime: z.string().nullable().optional().default(null),
          minQty: z.number().int().nullable().optional().default(null),
          minOrderCents: z.number().int().nullable().optional().default(null),
          limitPerCustomer: z.number().int().nullable().optional().default(null),
          allowManualCombine: z.boolean().optional().default(true),
          status: z.string().optional().default('active'),
          active: z.boolean(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    saleAppliedDiscounts: z
      .array(
        z.object({
          id: z.string().min(1),
          saleId: z.string().min(1),
          promotionId: z.string().nullable(),
          discountSource: z.string().min(1),
          description: z.string().min(1),
          discountCents: z.number().int().nonnegative(),
          operatorId: z.string().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    productKitItems: z
      .array(
        z.object({
          id: z.string().min(1),
          kitProductId: z.string().min(1),
          componentProductId: z.string().min(1),
          qty: z.number().int().positive(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    saleItemKitComponents: z
      .array(
        z.object({
          id: z.string().min(1),
          saleItemId: z.string().min(1),
          kitProductId: z.string().nullable(),
          componentProductId: z.string().nullable(),
          componentName: z.string().min(1),
          qtyPerKit: z.number().int().positive(),
          totalQty: z.number().int().positive(),
          unitCostCents: z.number().int().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    saleReturns: z
      .array(
        z.object({
          id: z.string().min(1),
          saleId: z.string().min(1),
          customerId: z.string().nullable(),
          returnType: z.string().min(1),
          reason: z.string().min(1),
          responsible: z.string().min(1),
          operatorId: z.string().nullable(),
          refundMethod: z.string().min(1),
          totalReturnedCents: z.number().int().nonnegative(),
          refundAmountCents: z.number().int().nonnegative(),
          storeCreditCents: z.number().int().nonnegative(),
          exchangeSaleId: z.string().nullable(),
          exchangeDifferenceCents: z.number().int(),
          cashSessionId: z.string().nullable(),
          idempotencyKey: z.string().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    saleReturnItems: z
      .array(
        z.object({
          id: z.string().min(1),
          returnId: z.string().min(1),
          saleItemId: z.string().min(1),
          productId: z.string().nullable(),
          productName: z.string().min(1),
          qty: z.number().int().positive(),
          unitPriceCents: z.number().int().nonnegative(),
          lineTotalCents: z.number().int().nonnegative(),
          restock: z.boolean(),
          destination: z.string().optional().default('restock'),
        })
      )
      .optional()
      .default([]),
    saleCancellations: z
      .array(
        z.object({
          id: z.string().min(1),
          saleId: z.string().min(1),
          reason: z.string().min(1),
          operatorId: z.string().nullable(),
          operatorName: z.string().min(1),
          refundMethod: z.string().min(1),
          refundAmountCents: z.number().int().nonnegative(),
          restocked: z.boolean(),
          cashSessionId: z.string().nullable(),
          idempotencyKey: z.string().nullable(),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    inventoryCounts: z
      .array(
        z.object({
          id: z.string().min(1),
          title: z.string().min(1),
          scope: z.string().min(1),
          categoryFilter: z.string().nullable(),
          status: z.string().min(1),
          openedBy: z.string().min(1),
          approvedBy: z.string().nullable(),
          openedAt: z.string(),
          approvedAt: z.string().nullable(),
          notes: z.string().nullable(),
          approveIdempotencyKey: z.string().nullable(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    inventoryCountItems: z
      .array(
        z.object({
          id: z.string().min(1),
          inventoryCountId: z.string().min(1),
          productId: z.string().min(1),
          productName: z.string().min(1),
          productSku: z.string().nullable(),
          snapshotStock: z.number().int().nonnegative(),
          countedStock: z.number().int().nonnegative().nullable(),
          concurrentDeltaAtApproval: z.number().int(),
          systemStockAtApproval: z.number().int().nullable(),
          difference: z.number().int().nullable(),
          reason: z.string().nullable(),
          adjusted: z.boolean(),
          recountsJson: z.unknown().optional().default([]),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    productBatches: z
      .array(
        z.object({
          id: z.string().min(1),
          productId: z.string().min(1),
          batchNumber: z.string().min(1),
          qty: z.number().int().nonnegative(),
          initialQty: z.number().int().positive(),
          unitCostCents: z.number().int().nonnegative().nullable().optional().default(null),
          manufactureDate: z.string().nullable(),
          expiryDate: z.string().min(1),
          supplierId: z.string().nullable(),
          purchaseId: z.string().nullable(),
          notes: z.string().nullable(),
          active: z.boolean(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    batchMovements: z
      .array(
        z.object({
          id: z.string().min(1),
          batchId: z.string().min(1),
          productId: z.string().min(1),
          movementType: z.string().min(1),
          qtyDelta: z.number().int(),
          previousQty: z.number().int().nonnegative(),
          newQty: z.number().int().nonnegative(),
          referenceType: z.string().nullable(),
          referenceId: z.string().nullable(),
          operatorId: z.string().nullable().optional().default(null),
          operatorName: z.string().nullable().optional().default(null),
          reason: z.string().nullable().optional().default(null),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    notifications: z
      .array(
        z.object({
          id: z.string().min(1),
          eventKey: z.string().min(1),
          category: z.string().min(1),
          severity: z.string().min(1),
          title: z.string().min(1),
          message: z.string().min(1),
          referenceType: z.string().nullable(),
          referenceId: z.string().nullable(),
          targetOperatorId: z.string().nullable().optional().default(null),
          targetRole: z.string().nullable().optional().default(null),
          isManual: z.boolean().optional().default(false),
          createdBy: z.string().nullable().optional().default(null),
          isRead: z.boolean(),
          readAt: z.string().nullable(),
          dismissed: z.boolean(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    auditLogs: z
      .array(
        z.object({
          id: z.string().min(1),
          module: z.string().optional().default('general'),
          action: z.string().min(1),
          entityType: z.string().min(1),
          entityId: z.string().min(1),
          operatorId: z.string().nullable(),
          operatorName: z.string().min(1),
          summary: z.string().min(1),
          detailsJson: z.unknown(),
          previousValuesJson: z.unknown().nullable().optional().default(null),
          newValuesJson: z.unknown().nullable().optional().default(null),
          reason: z.string().nullable().optional().default(null),
          outcome: z.string().optional().default('success'),
          technicalContext: z.unknown().nullable().optional().default(null),
          createdAt: z.string(),
        })
      )
      .optional()
      .default([]),
    salesGoals: z
      .array(
        z.object({
          id: z.string().min(1),
          title: z.string().min(1),
          goalType: z.string().min(1),
          operatorId: z.string().nullable(),
          categoryName: z.string().nullable(),
          periodType: z.string().min(1),
          startsAt: z.string().min(1),
          endsAt: z.string().min(1),
          targetCents: z.number().int().positive(),
          active: z.boolean(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    commissionRules: z
      .array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          scope: z.string().min(1),
          operatorId: z.string().nullable(),
          categoryName: z.string().nullable(),
          productId: z.string().nullable(),
          ratePercent: z.union([z.string(), z.number()]),
          priority: z.number().int(),
          active: z.boolean(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
    salesCommissions: z
      .array(
        z.object({
          id: z.string().min(1),
          saleId: z.string().min(1),
          operatorId: z.string().min(1),
          operatorName: z.string().min(1),
          ruleId: z.string().nullable(),
          ratePercent: z.union([z.string(), z.number()]),
          saleNetCents: z.number().int().nonnegative(),
          commissionCents: z.number().int().nonnegative(),
          reversedCents: z.number().int().nonnegative(),
          status: z.string().min(1),
          approvedBy: z.string().nullable(),
          approvedAt: z.string().nullable(),
          paidAt: z.string().nullable(),
          financialEntryId: z.string().nullable(),
          note: z.string().nullable(),
          createdAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .optional()
      .default([]),
  }),
});

export const restoreRequestSchema = z.object({
  confirm: z.literal(true, {
    message: 'Confirmação explícita é obrigatória para restaurar o backup.',
  }),
  backup: backupFileSchema,
});

// --- Stage 03 Schemas: Fornecedores, Compras, Contas a Pagar e Devoluções ---

const optionalTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

const optionalUpdateTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null));

export const supplierCreateSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1, 'Nome ou razão social do fornecedor é obrigatório.').max(200),
  tradeName: optionalTrimmedString(200),
  document: optionalTrimmedString(32),
  phone: optionalTrimmedString(40),
  whatsapp: optionalTrimmedString(40),
  email: z
    .string()
    .trim()
    .max(160)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'E-mail inválido.',
    }),
  addressStreet: optionalTrimmedString(200),
  addressNumber: optionalTrimmedString(30),
  addressComplement: optionalTrimmedString(120),
  addressNeighborhood: optionalTrimmedString(120),
  addressCity: optionalTrimmedString(120),
  addressState: optionalTrimmedString(30),
  addressZip: optionalTrimmedString(20),
  notes: optionalTrimmedString(1000),
  active: z.boolean().optional().default(true),
});

export const supplierUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    tradeName: optionalUpdateTrimmedString(200),
    document: optionalUpdateTrimmedString(32),
    phone: optionalUpdateTrimmedString(40),
    whatsapp: optionalUpdateTrimmedString(40),
    email: z
      .string()
      .trim()
      .max(160)
      .optional()
      .nullable()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null))
      .refine((v) => v === undefined || v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
        message: 'E-mail inválido.',
      }),
    addressStreet: optionalUpdateTrimmedString(200),
    addressNumber: optionalUpdateTrimmedString(30),
    addressComplement: optionalUpdateTrimmedString(120),
    addressNeighborhood: optionalUpdateTrimmedString(120),
    addressCity: optionalUpdateTrimmedString(120),
    addressState: optionalUpdateTrimmedString(30),
    addressZip: optionalUpdateTrimmedString(20),
    notes: optionalUpdateTrimmedString(1000),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualização.',
  });

export const purchaseItemInputSchema = z.object({
  productId: z.string().trim().min(1, 'Produto do item é obrigatório.'),
  qty: z.number().int('Quantidade deve ser inteira.').positive('Quantidade deve ser maior que zero.'),
  unit: z.string().trim().min(1).max(20).optional(),
  unitCostCents: z
    .number()
    .int('Custo unitário deve ser inteiro em centavos.')
    .nonnegative('Custo unitário não pode ser negativo.'),
  discountCents: z
    .number()
    .int('Desconto do item deve ser inteiro em centavos.')
    .nonnegative('Desconto do item não pode ser negativo.')
    .default(0),
});

export const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const purchaseInstallmentPlanItemSchema = z.object({
  dueDate: z.string().regex(isoDateRegex, 'Data de vencimento deve estar no formato AAAA-MM-DD.'),
  amountCents: z.number().int().positive('Valor da parcela deve ser maior que zero.'),
});

export const purchaseCreateSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  supplierId: z.string().trim().min(1, 'Fornecedor é obrigatório.'),
  documentNumber: optionalTrimmedString(80),
  purchaseDate: z
    .string()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: 'Data da compra inválida.',
    })
    .optional(),
  paymentMode: z.enum(['cash', 'installments']).default('cash'),
  installmentsCount: z.number().int().min(1).max(60).default(1),
  firstDueDate: z
    .string()
    .regex(isoDateRegex, 'Primeiro vencimento deve estar no formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  discountCents: z.number().int().nonnegative().default(0),
  freightCents: z.number().int().nonnegative().default(0),
  otherExpensesCents: z.number().int().nonnegative().default(0),
  notes: optionalTrimmedString(1000),
  items: z.array(purchaseItemInputSchema).min(1, 'Adicione ao menos um produto à compra.'),
  receiveNow: z.boolean().optional().default(false),
  receivedAt: z
    .string()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: 'Data de recebimento inválida.',
    })
    .optional(),
  payCashNow: z.boolean().optional().default(false),
  cashPaymentMethod: z.string().trim().min(1).max(40).optional(),
  installments: z.array(purchaseInstallmentPlanItemSchema).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

export const purchaseUpdateSchema = z
  .object({
    supplierId: z.string().trim().min(1).optional(),
    documentNumber: optionalUpdateTrimmedString(80),
    purchaseDate: z
      .string()
      .refine((v) => !Number.isNaN(new Date(v).getTime()), {
        message: 'Data da compra inválida.',
      })
      .optional(),
    paymentMode: z.enum(['cash', 'installments']).optional(),
    installmentsCount: z.number().int().min(1).max(60).optional(),
    firstDueDate: z
      .string()
      .regex(isoDateRegex, 'Primeiro vencimento deve estar no formato AAAA-MM-DD.')
      .optional()
      .nullable(),
    discountCents: z.number().int().nonnegative().optional(),
    freightCents: z.number().int().nonnegative().optional(),
    otherExpensesCents: z.number().int().nonnegative().optional(),
    notes: optionalUpdateTrimmedString(1000),
    items: z.array(purchaseItemInputSchema).min(1).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualização.',
  });

export const purchaseReceiveBatchInputSchema = z.object({
  productId: z.string().trim().min(1),
  batchNumber: z.string().trim().min(1).max(80),
  qty: z.number().int().positive(),
  unitCostCents: z.number().int().nonnegative().optional().nullable(),
  manufactureDate: z.string().regex(isoDateRegex).optional().nullable(),
  expiryDate: z.string().regex(isoDateRegex),
  notes: optionalTrimmedString(300),
});

export const purchaseReceiveSchema = z.object({
  receivedAt: z
    .string()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: 'Data de recebimento inválida.',
    })
    .optional(),
  paymentMode: z.enum(['cash', 'installments']).optional(),
  installmentsCount: z.number().int().min(1).max(60).optional(),
  firstDueDate: z
    .string()
    .regex(isoDateRegex, 'Primeiro vencimento deve estar no formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  installments: z.array(purchaseInstallmentPlanItemSchema).optional(),
  payCashNow: z.boolean().optional().default(false),
  cashPaymentMethod: z.string().trim().min(1).max(40).optional(),
  batches: z.array(purchaseReceiveBatchInputSchema).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

export const PAYABLE_PAYMENT_METHODS = [
  'Dinheiro',
  'Pix',
  'Transferência',
  'Boleto',
  'Cartão Débito',
  'Cartão Crédito',
] as const;

export const payableCreateSchema = z.object({
  supplierId: z.string().trim().min(1, 'Fornecedor é obrigatório.'),
  description: z.string().trim().min(1, 'Descrição da conta é obrigatória.').max(250),
  documentNumber: optionalTrimmedString(80),
  dueDate: z.string().regex(isoDateRegex, 'Vencimento deve estar no formato AAAA-MM-DD.'),
  originalAmountCents: z.number().int().positive('Valor deve ser maior que zero.'),
  notes: optionalTrimmedString(500),
});

export const payablePaymentSchema = z.object({
  amountCents: z.number().int().positive('Valor do pagamento deve ser maior que zero.'),
  method: z.enum(PAYABLE_PAYMENT_METHODS),
  paymentDate: z
    .string()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: 'Data de pagamento inválida.',
    })
    .optional(),
  note: optionalTrimmedString(300),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

export const purchaseReturnCreateSchema = z.object({
  reason: z.string().trim().min(3, 'Informe o motivo da devolução (mínimo 3 caracteres).').max(500),
  items: z
    .array(
      z.object({
        purchaseItemId: z.string().trim().min(1, 'Item da compra é obrigatório.'),
        qty: z.number().int().positive('Quantidade devolvida deve ser maior que zero.'),
      })
    )
    .min(1, 'Selecione ao menos um item para devolução.'),
  financialSettlement: z
    .enum(['payable_deduction', 'supplier_credit', 'refund_received'])
    .optional()
    .default('payable_deduction'),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

// --- Stage 04 Schemas: Controle de Caixa, Financeiro e Relatórios ---

export const CASH_MOVEMENT_TYPES = [
  'supply',
  'bleed',
  'expense',
  'withdrawal',
  'adjustment',
] as const;

export const FINANCIAL_EXPENSE_CATEGORIES = [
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

export const FINANCIAL_REVENUE_CATEGORIES = [
  'Vendas avulsas',
  'Recebimento de cliente',
  'Outras receitas',
  'Ajuste positivo',
] as const;

export const FINANCIAL_PAYMENT_METHODS = [
  'Dinheiro',
  'Pix',
  'Transferência',
  'Boleto',
  'Cartão Débito',
  'Cartão Crédito',
] as const;

export const PERIOD_PRESETS = [
  'today',
  'yesterday',
  'last7days',
  'last30days',
  'thisMonth',
  'lastMonth',
  'custom',
] as const;

export const cashSessionOpenSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  openingBalanceCents: z
    .number()
    .int('Saldo inicial deve ser inteiro em centavos.')
    .nonnegative('Saldo inicial não pode ser negativo.'),
  openedBy: z
    .string()
    .trim()
    .min(2, 'Informe o responsável pela abertura do caixa.')
    .max(120),
  openingNotes: optionalTrimmedString(500),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

export const cashMovementCreateSchema = z
  .object({
    movementType: z.enum(CASH_MOVEMENT_TYPES),
    direction: z.enum(['in', 'out']).optional(),
    amountCents: z
      .number()
      .int('Valor da movimentação deve ser inteiro em centavos.')
      .positive('Valor da movimentação deve ser maior que zero.'),
    description: z
      .string()
      .trim()
      .min(2, 'Descrição é obrigatória (mínimo 2 caracteres).')
      .max(250),
    responsible: z
      .string()
      .trim()
      .min(2, 'Informe o responsável pela movimentação.')
      .max(120),
    category: z.string().trim().min(1).max(80).optional(),
    notes: optionalTrimmedString(500),
    idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.movementType === 'adjustment' && !data.direction) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['direction'],
        message: 'Informe a direção do ajuste (entrada ou saída).',
      });
    }
    const needsJustification =
      data.movementType === 'adjustment' ||
      data.movementType === 'bleed' ||
      data.movementType === 'withdrawal';
    if (needsJustification && (!data.notes || data.notes.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message: 'Informe uma justificativa nas observações (mínimo 3 caracteres).',
      });
    }
  });

export const cashSessionCloseSchema = z.object({
  countedCashCents: z
    .number()
    .int('Valor contado em dinheiro deve ser inteiro em centavos.')
    .nonnegative('Valor contado não pode ser negativo.'),
  closedBy: z
    .string()
    .trim()
    .min(2, 'Informe o responsável pelo fechamento do caixa.')
    .max(120),
  closingNotes: optionalTrimmedString(500),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

export const financialEntryCreateSchema = z
  .object({
    id: z.string().trim().min(1).max(100).optional(),
    entryType: z.enum(['revenue', 'expense']),
    category: z.string().trim().min(1, 'Categoria é obrigatória.').max(80),
    description: z
      .string()
      .trim()
      .min(2, 'Descrição é obrigatória (mínimo 2 caracteres).')
      .max(250),
    amountCents: z
      .number()
      .int('Valor deve ser inteiro em centavos.')
      .positive('Valor deve ser maior que zero.'),
    competenceDate: z
      .string()
      .regex(isoDateRegex, 'Data de competência deve estar no formato AAAA-MM-DD.'),
    settlementDate: z
      .string()
      .regex(isoDateRegex, 'Data de pagamento/recebimento deve estar no formato AAAA-MM-DD.')
      .optional()
      .nullable(),
    paymentMethod: z.enum(FINANCIAL_PAYMENT_METHODS).optional().nullable(),
    status: z.enum(['pending', 'paid']).default('pending'),
    notes: optionalTrimmedString(500),
    idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'paid' && !data.settlementDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['settlementDate'],
        message: 'Informe a data de pagamento/recebimento para lançamentos quitados.',
      });
    }
  });

export const financialEntryUpdateSchema = z
  .object({
    category: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().min(2).max(250).optional(),
    amountCents: z.number().int().positive().optional(),
    competenceDate: z.string().regex(isoDateRegex).optional(),
    settlementDate: z.string().regex(isoDateRegex).optional().nullable(),
    paymentMethod: z.enum(FINANCIAL_PAYMENT_METHODS).optional().nullable(),
    status: z.enum(['pending', 'paid', 'cancelled']).optional(),
    notes: optionalUpdateTrimmedString(500),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualização.',
  });

// --- Stage 05 Schemas: Operadores, Clientes, Pós-Venda, Promoções, Inventário, Lotes, Configurações e CSV ---

export const authBootstrapSchema = z.object({
  name: z.string().trim().min(2, 'Nome do administrador é obrigatório.').max(120),
  login: z
    .string()
    .trim()
    .min(3, 'Login deve ter pelo menos 3 caracteres.')
    .max(60)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Login deve conter apenas letras, números, ponto, traço ou sublinhado.'),
  password: z.string().min(6, 'Senha deve ter pelo menos 6 caracteres.').max(120),
});

export const authLoginSchema = z.object({
  login: z.string().trim().min(1, 'Informe seu login.').max(60),
  password: z.string().min(1, 'Informe sua senha.').max(120),
});

export const authChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.').max(120),
  newPassword: z.string().min(6, 'A nova senha deve ter pelo menos 6 caracteres.').max(120),
});

export const operatorResetPasswordSchema = z.object({
  newPassword: z.string().min(6, 'A nova senha deve ter pelo menos 6 caracteres.').max(120),
  reason: optionalTrimmedString(300),
});

export const operatorCreateSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(2, 'Nome do operador é obrigatório.').max(120),
  login: z
    .string()
    .trim()
    .min(3, 'Login deve ter pelo menos 3 caracteres.')
    .max(60)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Login inválido.')
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v.toLowerCase() : null)),
  password: z.string().min(6, 'Senha deve ter pelo menos 6 caracteres.').max(120).optional(),
  role: z.enum(['admin', 'manager', 'cashier', 'custom']).default('cashier'),
  pinCode: optionalTrimmedString(20),
  defaultCommissionPercent: z.number().min(0).max(100).optional().default(0),
  canCancelSale: z.boolean().optional(),
  canRefundSale: z.boolean().optional(),
  canOverrideDiscount: z.boolean().optional(),
  maxDiscountPercent: z.number().min(0).max(100).optional(),
  canApproveInventory: z.boolean().optional(),
  canManagePromotions: z.boolean().optional(),
  canManageSettings: z.boolean().optional(),
  canOpenCloseCash: z.boolean().optional(),
  canSell: z.boolean().optional(),
  canChangePrices: z.boolean().optional(),
  canViewCostsMargins: z.boolean().optional(),
  canManageProducts: z.boolean().optional(),
  canAdjustStock: z.boolean().optional(),
  canManageCustomers: z.boolean().optional(),
  canAuthorizeCredit: z.boolean().optional(),
  canReceivePayments: z.boolean().optional(),
  canReversePayments: z.boolean().optional(),
  canViewFinancialReports: z.boolean().optional(),
  canManageUsers: z.boolean().optional(),
  canViewAuditLogs: z.boolean().optional(),
  canSellExpiredBatch: z.boolean().optional(),
  canManageGoals: z.boolean().optional(),
  canApproveCommissions: z.boolean().optional(),
  canSendAnnouncements: z.boolean().optional(),
  active: z.boolean().default(true),
});

export const operatorUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    login: z
      .string()
      .trim()
      .min(3)
      .max(60)
      .regex(/^[a-zA-Z0-9._-]+$/, 'Login inválido.')
      .optional()
      .nullable()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v.toLowerCase() : null)),
    role: z.enum(['admin', 'manager', 'cashier', 'custom']).optional(),
    pinCode: optionalUpdateTrimmedString(20),
    defaultCommissionPercent: z.number().min(0).max(100).optional(),
    canCancelSale: z.boolean().optional(),
    canRefundSale: z.boolean().optional(),
    canOverrideDiscount: z.boolean().optional(),
    maxDiscountPercent: z.number().min(0).max(100).optional(),
    canApproveInventory: z.boolean().optional(),
    canManagePromotions: z.boolean().optional(),
    canManageSettings: z.boolean().optional(),
    canOpenCloseCash: z.boolean().optional(),
    canSell: z.boolean().optional(),
    canChangePrices: z.boolean().optional(),
    canViewCostsMargins: z.boolean().optional(),
    canManageProducts: z.boolean().optional(),
    canAdjustStock: z.boolean().optional(),
    canManageCustomers: z.boolean().optional(),
    canAuthorizeCredit: z.boolean().optional(),
    canReceivePayments: z.boolean().optional(),
    canReversePayments: z.boolean().optional(),
    canViewFinancialReports: z.boolean().optional(),
    canManageUsers: z.boolean().optional(),
    canViewAuditLogs: z.boolean().optional(),
    canSellExpiredBatch: z.boolean().optional(),
    canManageGoals: z.boolean().optional(),
    canApproveCommissions: z.boolean().optional(),
    canSendAnnouncements: z.boolean().optional(),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualização.',
  });

export const customerCreateSchema = z
  .object({
    id: z.string().trim().min(1).max(100).optional(),
    personType: z.enum(['pf', 'pj']).default('pf'),
    name: z.string().trim().min(2, 'Nome / razão social do cliente é obrigatório.').max(200),
    tradeName: optionalTrimmedString(200),
    document: optionalTrimmedString(32),
    birthDate: z
      .string()
      .regex(isoDateRegex, 'Data de nascimento deve estar no formato AAAA-MM-DD.')
      .optional()
      .nullable(),
    phone: optionalTrimmedString(40),
    whatsapp: optionalTrimmedString(40),
    email: z
      .string()
      .trim()
      .max(160)
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null))
      .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
        message: 'E-mail inválido.',
      }),
    address: optionalTrimmedString(300),
    addressZip: optionalTrimmedString(20),
    addressStreet: optionalTrimmedString(200),
    addressNumber: optionalTrimmedString(30),
    addressComplement: optionalTrimmedString(120),
    addressNeighborhood: optionalTrimmedString(120),
    addressCity: optionalTrimmedString(120),
    addressState: optionalTrimmedString(30),
    notes: optionalTrimmedString(1000),
    creditLimitCents: z.number().int().nonnegative().default(0),
    creditLimitReason: optionalTrimmedString(300),
    active: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.document) {
      const check = validateCustomerDocument(data.document, data.personType);
      if (!check.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['document'],
          message: check.error ?? 'CPF/CNPJ inválido.',
        });
      }
    }
  });

export const customerUpdateSchema = z
  .object({
    personType: z.enum(['pf', 'pj']).optional(),
    name: z.string().trim().min(2).max(200).optional(),
    tradeName: optionalUpdateTrimmedString(200),
    document: optionalUpdateTrimmedString(32),
    birthDate: z.string().regex(isoDateRegex).optional().nullable(),
    phone: optionalUpdateTrimmedString(40),
    whatsapp: optionalUpdateTrimmedString(40),
    email: z
      .string()
      .trim()
      .max(160)
      .optional()
      .nullable()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null))
      .refine((v) => v === undefined || v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
        message: 'E-mail inválido.',
      }),
    address: optionalUpdateTrimmedString(300),
    addressZip: optionalUpdateTrimmedString(20),
    addressStreet: optionalUpdateTrimmedString(200),
    addressNumber: optionalUpdateTrimmedString(30),
    addressComplement: optionalUpdateTrimmedString(120),
    addressNeighborhood: optionalUpdateTrimmedString(120),
    addressCity: optionalUpdateTrimmedString(120),
    addressState: optionalUpdateTrimmedString(30),
    notes: optionalUpdateTrimmedString(1000),
    creditLimitCents: z.number().int().nonnegative().optional(),
    creditLimitReason: optionalTrimmedString(300),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualização.',
  })
  .superRefine((data, ctx) => {
    if (data.document) {
      const check = validateCustomerDocument(data.document, data.personType);
      if (!check.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['document'],
          message: check.error ?? 'CPF/CNPJ inválido.',
        });
      }
    }
  });

export const customerCreditLimitUpdateSchema = z.object({
  creditLimitCents: z.number().int().nonnegative('Limite de crédito não pode ser negativo.'),
  reason: z.string().trim().min(3, 'Informe o motivo da alteração de limite.').max(300),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
});

export const customerInteractionCreateSchema = z.object({
  interactionType: z.enum(['note', 'call', 'whatsapp', 'visit', 'collection', 'other']).default('note'),
  summary: z.string().trim().min(2, 'Resumo do atendimento é obrigatório.').max(250),
  details: optionalTrimmedString(1500),
});

export const customerCreditAdjustSchema = z.object({
  entryType: z.enum(['credit', 'debit']),
  amountCents: z.number().int().positive('Valor deve ser maior que zero.'),
  note: z.string().trim().min(3, 'Informe uma observação (mínimo 3 caracteres).').max(300),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
});

export const receivablePaymentSchema = z
  .object({
    amountCents: z.number().int().positive('Valor do recebimento deve ser maior que zero.').optional(),
    principalCents: z.number().int().positive('Valor principal deve ser maior que zero.').optional(),
    interestCents: z.number().int().nonnegative().optional().default(0),
    fineCents: z.number().int().nonnegative().optional().default(0),
    discountCents: z.number().int().nonnegative().optional().default(0),
    method: z.enum(['Dinheiro', 'Pix', 'Transferência', 'Cartão Débito', 'Cartão Crédito']),
    paymentDate: z
      .string()
      .refine((v) => !Number.isNaN(new Date(v).getTime()), {
        message: 'Data de recebimento inválida.',
      })
      .optional(),
    note: optionalTrimmedString(300),
    operatorId: z.string().trim().min(1).max(100).optional().nullable(),
    idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.amountCents === undefined && data.principalCents === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amountCents'],
        message: 'Informe o valor do recebimento.',
      });
    }
  });

export const receivableReversalSchema = z.object({
  reason: z.string().trim().min(3, 'Informe o motivo do estorno (mínimo 3 caracteres).').max(400),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

export const receivableRenegotiateSchema = z.object({
  receivableIds: z.array(z.string().trim().min(1)).min(1, 'Selecione ao menos um título para renegociar.'),
  discountCents: z.number().int().nonnegative().optional().default(0),
  interestCents: z.number().int().nonnegative().optional().default(0),
  installmentsCount: z.number().int().min(1).max(60),
  firstDueDate: z.string().regex(isoDateRegex, 'Primeiro vencimento deve estar no formato AAAA-MM-DD.'),
  intervalDays: z.number().int().min(1).max(180).optional().default(30),
  reason: z.string().trim().min(3, 'Informe o motivo da renegociação.').max(400),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
});

export const saleReturnCreateSchema = z.object({
  returnType: z.enum(['partial', 'total', 'exchange']),
  reason: z.string().trim().min(3, 'Informe o motivo da devolução/troca.').max(500),
  responsible: z.string().trim().min(2, 'Informe o responsável.').max(120),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
  refundMethod: z.enum(['cash', 'pix', 'debit', 'credit_reversal', 'store_credit', 'none']),
  restock: z.boolean().optional().default(true),
  items: z
    .array(
      z.object({
        saleItemId: z.string().trim().min(1, 'Item da venda é obrigatório.'),
        qty: z.number().int().positive('Quantidade devolvida deve ser maior que zero.'),
        restock: z.boolean().optional(),
        destination: z.enum(['restock', 'damage', 'loss', 'other']).optional(),
      })
    )
    .min(1, 'Selecione ao menos um item para devolução.'),
  exchangeItems: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        qty: z.number().int().positive(),
      })
    )
    .optional(),
  exchangePaymentMethod: paymentMethodSchema.optional(),
  exchangeAmountReceivedCents: z.number().int().nonnegative().optional().nullable(),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

export const saleCancelSchema = z.object({
  reason: z.string().trim().min(3, 'Informe o motivo do cancelamento.').max(500),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
  operatorName: z.string().trim().min(2).max(120).optional(),
  refundMethod: z
    .enum(['cash', 'pix', 'debit', 'credit_reversal', 'store_credit', 'none'])
    .optional()
    .default('cash'),
  restock: z.boolean().optional().default(true),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

export const progressiveTierSchema = z.object({
  minQty: z.number().int().positive(),
  discountPercent: z.number().min(0.01).max(100),
});

export const promotionCreateSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(2, 'Nome da promoção é obrigatório.').max(200),
  description: optionalTrimmedString(500),
  promoType: z.enum(['percent', 'fixed', 'promotional_price', 'buy_x_get_y', 'progressive_qty']),
  scope: z.enum(['product', 'category', 'all']).default('product'),
  productId: z.string().trim().min(1).max(100).optional().nullable(),
  categoryName: optionalTrimmedString(120),
  discountPercent: z.number().min(0).max(100).optional().nullable(),
  discountCents: z.number().int().nonnegative().optional().nullable(),
  promotionalPriceCents: z.number().int().positive().optional().nullable(),
  buyQty: z.number().int().positive().optional().nullable(),
  getQty: z.number().int().positive().optional().nullable(),
  progressiveTiers: z.array(progressiveTierSchema).optional().nullable(),
  startsAt: z.string().optional().nullable(),
  endsAt: z.string().optional().nullable(),
  usageLimit: z.number().int().positive().optional().nullable(),
  priority: z.number().int().min(1).max(1000).default(10),
  combinable: z.boolean().default(false),
  incompatibleGroup: optionalTrimmedString(80),
  validDays: z.array(z.number().int().min(0).max(6)).optional().nullable(),
  validStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  validEndTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  minQty: z.number().int().positive().optional().nullable(),
  minOrderCents: z.number().int().positive().optional().nullable(),
  limitPerCustomer: z.number().int().positive().optional().nullable(),
  allowManualCombine: z.boolean().optional().default(true),
  status: z.enum(['active', 'paused', 'ended']).optional().default('active'),
  active: z.boolean().default(true),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
});

export const promotionUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(200).optional(),
    description: optionalUpdateTrimmedString(500),
    promoType: z
      .enum(['percent', 'fixed', 'promotional_price', 'buy_x_get_y', 'progressive_qty'])
      .optional(),
    scope: z.enum(['product', 'category', 'all']).optional(),
    productId: z.string().trim().min(1).max(100).optional().nullable(),
    categoryName: optionalUpdateTrimmedString(120),
    discountPercent: z.number().min(0).max(100).optional().nullable(),
    discountCents: z.number().int().nonnegative().optional().nullable(),
    promotionalPriceCents: z.number().int().positive().optional().nullable(),
    buyQty: z.number().int().positive().optional().nullable(),
    getQty: z.number().int().positive().optional().nullable(),
    progressiveTiers: z.array(progressiveTierSchema).optional().nullable(),
    startsAt: z.string().optional().nullable(),
    endsAt: z.string().optional().nullable(),
    usageLimit: z.number().int().positive().optional().nullable(),
    priority: z.number().int().min(1).max(1000).optional(),
    combinable: z.boolean().optional(),
    incompatibleGroup: optionalUpdateTrimmedString(80),
    validDays: z.array(z.number().int().min(0).max(6)).optional().nullable(),
    validStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
    validEndTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
    minQty: z.number().int().positive().optional().nullable(),
    minOrderCents: z.number().int().positive().optional().nullable(),
    limitPerCustomer: z.number().int().positive().optional().nullable(),
    allowManualCombine: z.boolean().optional(),
    status: z.enum(['active', 'paused', 'ended']).optional(),
    active: z.boolean().optional(),
    operatorId: z.string().trim().min(1).max(100).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualização.',
  });

export const promotionEvaluateSchema = z.object({
  items: z.array(
    z.object({
      productId: z.string().trim().min(1),
      qty: z.number().int().positive(),
    })
  ),
  manualDiscountPercent: z.number().min(0).max(100).optional().default(0),
  customerId: z.string().trim().min(1).max(100).optional().nullable(),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
});

export const inventoryCountCreateSchema = z.object({
  title: z.string().trim().min(2, 'Título do inventário é obrigatório.').max(200),
  scope: z.enum(['all', 'category', 'selected']).default('all'),
  categoryFilter: optionalTrimmedString(120),
  productIds: z.array(z.string().trim().min(1)).optional(),
  openedBy: z.string().trim().min(2, 'Informe o responsável pela contagem.').max(120),
  notes: optionalTrimmedString(500),
});

export const inventoryCountItemsUpdateSchema = z.object({
  responsible: optionalTrimmedString(120),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        countedStock: z.number().int().nonnegative().nullable(),
        reason: optionalTrimmedString(300),
      })
    )
    .min(1),
});

export const inventoryCountApproveSchema = z.object({
  approvedBy: z.string().trim().min(2, 'Informe o responsável pela aprovação.').max(120),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
  notes: optionalTrimmedString(500),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
});

export const productBatchCreateSchema = z.object({
  productId: z.string().trim().min(1, 'Produto é obrigatório.'),
  batchNumber: z.string().trim().min(1, 'Número do lote é obrigatório.').max(80),
  qty: z.number().int().positive('Quantidade inicial do lote deve ser maior que zero.'),
  unitCostCents: z.number().int().nonnegative().optional().nullable(),
  manufactureDate: z
    .string()
    .regex(isoDateRegex, 'Data de fabricação deve estar no formato AAAA-MM-DD.')
    .optional()
    .nullable(),
  expiryDate: z.string().regex(isoDateRegex, 'Data de validade deve estar no formato AAAA-MM-DD.'),
  supplierId: z.string().trim().min(1).max(100).optional().nullable(),
  purchaseId: z.string().trim().min(1).max(100).optional().nullable(),
  notes: optionalTrimmedString(500),
});

export const productBatchUpdateSchema = z
  .object({
    qty: z.number().int().nonnegative().optional(),
    unitCostCents: z.number().int().nonnegative().optional().nullable(),
    manufactureDate: z.string().regex(isoDateRegex).optional().nullable(),
    expiryDate: z.string().regex(isoDateRegex).optional(),
    notes: optionalUpdateTrimmedString(500),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualização.',
  });

export const batchAdjustSchema = z.object({
  movementType: z.enum(['loss', 'adjustment', 'expired_writeoff']),
  qty: z.number().int().positive('Quantidade deve ser maior que zero.'),
  direction: z.enum(['in', 'out']).optional().default('out'),
  reason: z.string().trim().min(3, 'Informe o motivo do ajuste/baixa do lote.').max(300),
});

export const salesGoalCreateSchema = z.object({
  title: z.string().trim().min(2, 'Título da meta é obrigatório.').max(160),
  goalType: z.enum(['store', 'operator', 'category']).default('store'),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
  categoryName: optionalTrimmedString(120),
  periodType: z.enum(['daily', 'weekly', 'monthly', 'custom']).default('monthly'),
  startsAt: z.string().regex(isoDateRegex, 'Data inicial deve estar no formato AAAA-MM-DD.'),
  endsAt: z.string().regex(isoDateRegex, 'Data final deve estar no formato AAAA-MM-DD.'),
  targetCents: z.number().int().positive('Valor da meta deve ser maior que zero.'),
  active: z.boolean().default(true),
});

export const salesGoalUpdateSchema = salesGoalCreateSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Informe ao menos um campo para atualização.' }
);

export const commissionRuleCreateSchema = z.object({
  name: z.string().trim().min(2, 'Nome da regra de comissão é obrigatório.').max(160),
  scope: z.enum(['global', 'operator', 'category', 'product']).default('global'),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
  categoryName: optionalTrimmedString(120),
  productId: z.string().trim().min(1).max(100).optional().nullable(),
  ratePercent: z.number().min(0).max(100),
  priority: z.number().int().min(1).max(1000).default(10),
  active: z.boolean().default(true),
});

export const commissionRuleUpdateSchema = commissionRuleCreateSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Informe ao menos um campo para atualização.' }
);

export const commissionPaySchema = z.object({
  paymentMethod: z.enum(FINANCIAL_PAYMENT_METHODS).default('Dinheiro'),
  settlementDate: z.string().regex(isoDateRegex).optional(),
  note: optionalTrimmedString(300),
});

export const manualAnnouncementSchema = z.object({
  title: z.string().trim().min(2, 'Título do comunicado é obrigatório.').max(160),
  message: z.string().trim().min(3, 'Mensagem do comunicado é obrigatória.').max(1000),
  severity: z.enum(['info', 'warning', 'critical']).default('info'),
  targetOperatorId: z.string().trim().min(1).max(100).optional().nullable(),
  targetRole: z.enum(['admin', 'manager', 'cashier', 'custom']).optional().nullable(),
});

const safeLogoUrlSchema = z
  .string()
  .trim()
  .max(300000, 'Logo excede o tamanho máximo suportado (300 KB).')
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine(
    (v) =>
      v === null ||
      /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ||
      /^https?:\/\/[^\s"'<>]+$/i.test(v),
    {
      message: 'Logo deve ser uma imagem PNG/JPG/WebP em base64 ou URL HTTP(S) válida.',
    }
  );

export const commercialSettingsSchema = z.object({
  storeName: z.string().trim().min(2, 'Nome da loja é obrigatório.').max(160),
  legalName: optionalTrimmedString(200),
  document: optionalTrimmedString(32),
  phone: optionalTrimmedString(40),
  whatsapp: optionalTrimmedString(40),
  email: optionalTrimmedString(160),
  address: optionalTrimmedString(300),
  logoDataUrl: safeLogoUrlSchema,
  receiptHeaderText: optionalTrimmedString(300),
  receiptFooterText: optionalTrimmedString(400),
  defaultPrintFormat: z.enum(['80mm', 'a4']).default('80mm'),
  currencySymbol: z.string().trim().min(1).max(8).default('R$'),
  dateFormat: z.enum(['dd/MM/yyyy', 'yyyy-MM-dd']).default('dd/MM/yyyy'),
  maxDiscountPercentDefault: z.number().min(0).max(100).default(15),
  expiryAlertDays: z.number().int().min(1).max(365).default(30),
  lowStockAlertEnabled: z.boolean().default(true),
  dailySalesGoalCents: z.number().int().nonnegative().default(0),
  monthlySalesGoalCents: z.number().int().nonnegative().default(0),
  uiCompactMode: z.boolean().default(false),
  operatorId: z.string().trim().min(1).max(100).optional().nullable(),
});

export const csvPreviewSchema = z.object({
  entity: z.enum(['products', 'inventory', 'customers', 'suppliers']),
  csvText: z.string().min(1, 'Arquivo CSV vazio.'),
  inventoryCountId: z.string().trim().min(1).max(100).optional(),
});

export const csvImportSchema = z.object({
  entity: z.enum(['products', 'inventory', 'customers', 'suppliers']),
  csvText: z.string().min(1, 'Arquivo CSV vazio.'),
  inventoryCountId: z.string().trim().min(1).max(100).optional(),
  confirmOverwrite: z.boolean().optional().default(false),
});



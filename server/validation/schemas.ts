import { z } from 'zod';

export const PAYMENT_METHODS = [
  'Dinheiro',
  'Pix',
  'Cartão Débito',
  'Cartão Crédito',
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
  paymentMethod: paymentMethodSchema,
  amountReceivedCents: z.number().int().nonnegative().optional().nullable(),
  idempotencyKey: z.string().trim().min(1).max(120).optional().nullable(),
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
        createdAt: z.string(),
        updatedAt: z.string(),
      })
    ),
    sales: z.array(
      z.object({
        id: z.string().min(1),
        soldAt: z.string(),
        subtotalCents: z.number().int().nonnegative(),
        discountPercent: z.union([z.string(), z.number()]),
        discountCents: z.number().int().nonnegative(),
        totalCents: z.number().int().nonnegative(),
        paymentMethod: z.string().min(1),
        amountReceivedCents: z.number().int().nonnegative().nullable(),
        changeCents: z.number().int().nonnegative().nullable(),
        status: z.string().min(1),
        cashSessionId: z.string().nullable().optional().default(null),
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


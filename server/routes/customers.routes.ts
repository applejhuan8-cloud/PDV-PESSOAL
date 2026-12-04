import { Router } from 'express';
import type { DatabaseContext } from '../db';
import { resolveEffectiveActor } from '../middleware/auth';
import {
  addCustomerInteraction,
  adjustCustomerCreditManual,
  archiveOrDeleteCustomer,
  createCustomer,
  getCustomerById,
  getCustomerCrmProfile,
  getReceivablesReport,
  listCustomerInteractions,
  listCustomerReceivables,
  listCustomersPaginated,
  registerReceivablePayment,
  renegotiateCustomerReceivables,
  reverseReceivablePayment,
  updateCustomer,
  updateCustomerCreditLimit,
} from '../services/customers.service';
import {
  customerCreateSchema,
  customerCreditAdjustSchema,
  customerCreditLimitUpdateSchema,
  customerInteractionCreateSchema,
  customerUpdateSchema,
  receivablePaymentSchema,
  receivableRenegotiateSchema,
  receivableReversalSchema,
} from '../validation/schemas';

export function createCustomersRouter(ctx: DatabaseContext): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const includeInactive = req.query.includeInactive === 'true';
      const statusParam = req.query.status;
      const status =
        statusParam === 'active' || statusParam === 'inactive' || statusParam === 'all'
          ? statusParam
          : undefined;
      const personTypeParam = req.query.personType;
      const personType =
        personTypeParam === 'pf' || personTypeParam === 'pj' || personTypeParam === 'all'
          ? personTypeParam
          : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const page = typeof req.query.page === 'string' ? Number(req.query.page) : undefined;
      const pageSize =
        typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : undefined;
      const sortByParam = req.query.sortBy;
      const sortBy =
        sortByParam === 'name' ||
        sortByParam === 'createdAt' ||
        sortByParam === 'creditLimit' ||
        sortByParam === 'openReceivables'
          ? sortByParam
          : undefined;
      const sortDir = req.query.sortDir === 'desc' ? 'desc' : 'asc';

      const result = await listCustomersPaginated(ctx, {
        includeInactive,
        status,
        search,
        personType,
        page: Number.isFinite(page) ? page : undefined,
        pageSize: Number.isFinite(pageSize) ? pageSize : undefined,
        sortBy,
        sortDir,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/receivables/list', async (req, res, next) => {
    try {
      const customerId =
        typeof req.query.customerId === 'string' ? req.query.customerId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const receivables = await listCustomerReceivables(ctx, { customerId, status });
      res.json({ receivables });
    } catch (err) {
      next(err);
    }
  });

  router.get('/receivables/report', async (req, res, next) => {
    try {
      const customerId =
        typeof req.query.customerId === 'string' ? req.query.customerId : undefined;
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const report = await getReceivablesReport(ctx, { customerId, startDate, endDate });
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  router.post('/receivables/:receivableId/payments', async (req, res, next) => {
    try {
      const parsed = receivablePaymentSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canReceivePayments',
        parsed.operatorId ?? null
      );
      const headerIdempotency = req.header('x-idempotency-key');
      const result = await registerReceivablePayment(ctx, req.params.receivableId, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? null,
        operatorName: actor?.name ?? null,
        idempotencyKey: parsed.idempotencyKey ?? headerIdempotency ?? null,
      });
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/receivables/payments/:paymentId/reverse', async (req, res, next) => {
    try {
      const parsed = receivableReversalSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canReversePayments',
        parsed.operatorId ?? null
      );
      const headerIdempotency = req.header('x-idempotency-key');
      const result = await reverseReceivablePayment(ctx, req.params.paymentId, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? null,
        operatorName: actor?.name ?? null,
        idempotencyKey: parsed.idempotencyKey ?? headerIdempotency ?? null,
      });
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/receivables/renegotiate', async (req, res, next) => {
    try {
      const parsed = receivableRenegotiateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canReversePayments',
        parsed.operatorId ?? null
      );
      const result = await renegotiateCustomerReceivables(ctx, req.params.id, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? null,
        operatorName: actor?.name ?? null,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/crm', async (req, res, next) => {
    try {
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const crm = await getCustomerCrmProfile(ctx, req.params.id, { startDate, endDate });
      res.json(crm);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/interactions', async (req, res, next) => {
    try {
      const interactions = await listCustomerInteractions(ctx, req.params.id);
      res.json({ interactions });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/interactions', async (req, res, next) => {
    try {
      const parsed = customerInteractionCreateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canManageCustomers');
      const interaction = await addCustomerInteraction(ctx, req.params.id, {
        ...parsed,
        operatorId: actor?.id ?? null,
        operatorName: actor?.name ?? null,
      });
      res.status(201).json({ interaction });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/credit-limit', async (req, res, next) => {
    try {
      const parsed = customerCreditLimitUpdateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canAuthorizeCredit',
        parsed.operatorId ?? null
      );
      const customer = await updateCustomerCreditLimit(ctx, req.params.id, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? null,
        operatorName: actor?.name ?? null,
      });
      res.json({ customer });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const detail = await getCustomerById(ctx, req.params.id);
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = customerCreateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(ctx, req, 'canManageCustomers');
      const customer = await createCustomer(ctx, parsed, actor);
      res.status(201).json({ customer });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const parsed = customerUpdateSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        parsed.creditLimitCents !== undefined ? 'canAuthorizeCredit' : 'canManageCustomers'
      );
      const customer = await updateCustomer(ctx, req.params.id, parsed, actor);
      res.json({ customer });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const hard = req.query.hard === 'true';
      const actor = await resolveEffectiveActor(ctx, req, 'canManageCustomers');
      const result = await archiveOrDeleteCustomer(ctx, req.params.id, { hard, actor });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/credit', async (req, res, next) => {
    try {
      const parsed = customerCreditAdjustSchema.parse(req.body);
      const actor = await resolveEffectiveActor(
        ctx,
        req,
        'canAuthorizeCredit',
        parsed.operatorId ?? null
      );
      const result = await adjustCustomerCreditManual(ctx, req.params.id, {
        ...parsed,
        operatorId: actor?.id ?? parsed.operatorId ?? null,
        operatorName: actor?.name ?? null,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

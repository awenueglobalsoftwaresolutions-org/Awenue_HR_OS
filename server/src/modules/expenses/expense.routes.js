import express from 'express';
import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requireAnyPermission, requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import { MAX_BYTES, contentDisposition } from '../documents/document.logic.js';
import * as svc from './expense.service.js';
import * as v from './expense.validation.js';

const router = Router();
router.use(authenticate);
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (error) { next(error); } };
const read = requireAnyPermission('expenses.self', 'expenses.approve', 'expenses.manage');
const self = requirePermission('expenses.self');
const manage = requirePermission('expenses.manage');
const decider = requireAnyPermission('expenses.approve', 'expenses.manage');

router.get('/categories', read, run(async (req, res) => res.json(await svc.listCategories(req.user))));
router.post('/categories', manage, validate(v.categorySchema), run(async (req, res) => res.status(201).json(await svc.createCategory(req.body, req.user, req.ip))));
router.patch('/categories/:id', manage, validate(v.updateCategorySchema), run(async (req, res) => res.json(await svc.updateCategory(req.params.id, req.body, req.user, req.ip))));

router.get('/claims', read, validate(v.claimQuery, 'query'), run(async (req, res) => res.json(await svc.listClaims(req.query, req.user))));
router.post('/claims', self, validate(v.claimCreateSchema), run(async (req, res) => res.status(201).json(await svc.createClaim(req.body, req.user, req.ip))));
router.get('/claims/:id', read, run(async (req, res) => res.json(await svc.getClaim(req.params.id, req.user))));
router.patch('/claims/:id', self, validate(v.claimUpdateSchema), run(async (req, res) => res.json(await svc.updateClaim(req.params.id, req.body, req.user, req.ip))));
router.post('/claims/:id/items', self, validate(v.expenseCreateSchema), run(async (req, res) => res.status(201).json(await svc.addItem(req.params.id, req.body, req.user, req.ip))));
router.patch('/claims/:id/items/:itemId', self, validate(v.expenseUpdateSchema), run(async (req, res) => res.json(await svc.updateItem(req.params.id, req.params.itemId, req.body, req.user, req.ip))));
router.delete('/claims/:id/items/:itemId', self, run(async (req, res) => res.json(await svc.removeItem(req.params.id, req.params.itemId, req.user, req.ip))));
router.post('/claims/:id/items/:itemId/receipt', self, express.raw({ type: () => true, limit: MAX_BYTES }), validate(v.receiptQuery, 'query'), run(async (req, res) => {
  res.status(201).json(await svc.uploadReceipt(req.params.id, req.params.itemId, req.query.fileName, req.body, req.user, req.ip));
}));
router.get('/claims/:id/items/:itemId/receipt', read, run(async (req, res) => {
  const { doc, buffer } = await svc.downloadReceipt(req.params.id, req.params.itemId, req.user, req.ip);
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', contentDisposition(doc.fileName));
  res.setHeader('Content-Length', buffer.length);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(buffer);
}));
router.delete('/claims/:id/items/:itemId/receipt', self, run(async (req, res) => res.json(await svc.removeReceipt(req.params.id, req.params.itemId, req.user, req.ip))));
router.post('/claims/:id/submit', self, run(async (req, res) => res.json(await svc.submitClaim(req.params.id, req.user, req.ip))));
router.post('/claims/:id/cancel', self, run(async (req, res) => res.json(await svc.cancelClaim(req.params.id, req.user, req.ip))));
router.post('/claims/:id/revise', self, run(async (req, res) => res.json(await svc.reviseClaim(req.params.id, req.user, req.ip))));
router.post('/claims/:id/approve', decider, validate(v.approvalSchema), run(async (req, res) => res.json(await svc.decideClaim(req.params.id, 'APPROVED', req.body.note, req.user, req.ip))));
router.post('/claims/:id/reject', decider, validate(v.rejectionSchema), run(async (req, res) => res.json(await svc.decideClaim(req.params.id, 'REJECTED', req.body.note, req.user, req.ip))));
router.post('/claims/:id/paid', manage, validate(v.paymentSchema), run(async (req, res) => res.json(await svc.markPaid(req.params.id, req.body.paymentRef, req.user, req.ip))));

export default router;

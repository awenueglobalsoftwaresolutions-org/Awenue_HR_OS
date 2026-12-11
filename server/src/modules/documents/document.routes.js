import express from 'express';
import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import { MAX_BYTES, contentDisposition } from './document.logic.js';
import * as svc from './document.service.js';
import * as v from './document.validation.js';

const router = Router();
router.use(authenticate);
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const read = requirePermission('documents.read');
const manage = requirePermission('documents.manage');

router.get('/', read, validate(v.listQuery, 'query'), run(async (req, res) => res.json(await svc.list(req.query, req.user))));

// File manager
router.get('/browse', read, validate(v.browseQuery, 'query'), run(async (req, res) => res.json(await svc.browse(req.query, req.user))));
router.get('/folders', read, validate(v.foldersQuery, 'query'), run(async (req, res) => res.json(await svc.allFolders(req.query, req.user))));
router.post('/folders', manage, validate(v.folderCreate), run(async (req, res) => res.status(201).json(await svc.createFolder(req.body, req.user, req.ip))));
router.patch('/folders/:id', manage, validate(v.folderUpdate), run(async (req, res) => res.json(await svc.updateFolder(req.params.id, req.body, req.user, req.ip))));
router.delete('/folders/:id', manage, run(async (req, res) => { await svc.deleteFolder(req.params.id, req.user, req.ip); res.status(204).end(); }));

// Raw binary body (any content type); metadata in the query string.
router.post('/', manage, express.raw({ type: () => true, limit: MAX_BYTES }), validate(v.uploadQuery, 'query'), run(async (req, res) => {
  res.status(201).json(await svc.upload(req.query, req.body, req.user, req.ip));
}));

router.get('/:id/download', read, run(async (req, res) => {
  const { doc, buffer } = await svc.download(req.params.id, req.user, req.ip);
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', contentDisposition(doc.fileName));
  res.setHeader('Content-Length', buffer.length);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(buffer);
}));

router.patch('/:id', manage, validate(v.documentUpdate), run(async (req, res) => res.json(await svc.updateDocument(req.params.id, req.body, req.user, req.ip))));
router.delete('/:id', manage, run(async (req, res) => { await svc.remove(req.params.id, req.user, req.ip); res.status(204).end(); }));

export default router;

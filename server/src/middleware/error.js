import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const notFound = (_req, res) => res.status(404).json({ error: 'Not found' });

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Validation failed', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
  }
  if (err?.code === 'P2002') return res.status(409).json({ error: 'A record with these values already exists' });
  if (err?.code === 'P2003') return res.status(400).json({ error: 'Invalid reference to a related record' });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request was not valid JSON' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'File is too large (maximum 10 MB)' });
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
}

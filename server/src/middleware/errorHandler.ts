import type { ErrorRequestHandler } from 'express';

// Express recognises an error handler by its 4 parameters, so _next must stay.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: { message: 'Internal server error' } });
};

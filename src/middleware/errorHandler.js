const { ZodError } = require('zod');
const { AppError } = require('../utils/errors');
const log = require('../utils/logger');

exports.notFoundHandler = (req, res, next) => next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`));

// One consistent error format: { error: { code, message, details?, correlationId } }
exports.errorHandler = (err, req, res, next) => {
  let status = 500, code = 'INTERNAL_ERROR', message = 'Internal server error', details;
  if (err instanceof AppError) ({ status, code, message, details } = err);
  else if (err instanceof ZodError) {
    status = 400; code = 'VALIDATION_ERROR'; message = 'Invalid input';
    details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  } else if (err.code === 11000) { status = 409; code = 'CONFLICT'; message = 'Duplicate value'; }
  else if (err.name === 'CastError') { status = 400; code = 'VALIDATION_ERROR'; message = 'Invalid identifier'; }
  else if (err.status && err.status < 500) { status = err.status; code = 'BAD_REQUEST'; message = err.message; }
  if (status >= 500) log.error('unhandled_error', { correlationId: req.id, error: err.message, stack: err.stack });
  res.status(status).json({ error: { code, message, details, correlationId: req.id } });
};

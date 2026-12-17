const { randomUUID } = require('node:crypto');
const log = require('../utils/logger');
module.exports = (req, res, next) => {
  req.id = req.headers['x-correlation-id'] || randomUUID();
  res.set('X-Correlation-Id', req.id);
  const start = process.hrtime.bigint();
  res.on('finish', () => log.info('http_request', {
    correlationId: req.id, method: req.method, path: req.originalUrl, status: res.statusCode,
    durationMs: Number(process.hrtime.bigint() - start) / 1e6, tenantId: req.auth?.tenantId, userId: req.auth?.userId,
  }));
  next();
};

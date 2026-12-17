const jwt = require('jsonwebtoken');
const cfg = require('../config');
const { AppError } = require('../utils/errors');
const { als } = require('../utils/tenantContext');

exports.authenticate = (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new AppError(401, 'UNAUTHORIZED', 'Missing bearer token');
  let p;
  try { p = jwt.verify(token, cfg.jwtAccessSecret); } catch { throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token'); }
  if (p.typ !== 'access') throw new AppError(401, 'UNAUTHORIZED', 'Invalid token type');
  req.auth = { userId: p.sub, tenantId: p.tid, role: p.role, name: p.name }; // tenantId ONLY from the token
  als.run({ tenantId: p.tid }, next);   // everything downstream is tenant-scoped
};
exports.requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.auth.role)) throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions');
  next();
};

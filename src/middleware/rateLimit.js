const cache = require('../infra/cache');
const { AppError } = require('../utils/errors');
// 5 login attempts / minute per IP + email (Redis). Fails open when Redis is down.
exports.loginLimiter = async (req, res, next) => {
  const email = String(req.body?.email || '').toLowerCase();
  const { count, ttl } = await cache.hit(`rl:login:${req.ip}:${email}`, 60);
  if (count > 5) {
    res.set('Retry-After', String(ttl));
    throw new AppError(429, 'TOO_MANY_REQUESTS', 'Too many login attempts, try again later');
  }
  next();
};

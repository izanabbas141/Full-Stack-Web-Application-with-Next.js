const cache = require('../infra/cache');
const cfg = require('../config');
// Caches GET JSON responses for 60s. Key = tenant + endpoint + audience scope + full URL (query string).
module.exports = (name) => async (req, res, next) => {
  const scope = req.auth.role === 'customer' ? `u${req.auth.userId}` : 'staff';
  const key = `cache:${req.auth.tenantId}:${name}:${scope}:${req.originalUrl}`;
  const hit = await cache.get(key);
  if (hit) { res.set('X-Cache', 'HIT'); return res.json(JSON.parse(hit)); }
  res.set('X-Cache', 'MISS');
  const json = res.json.bind(res);
  res.json = (body) => { if (res.statusCode === 200) cache.set(key, JSON.stringify(body), cfg.cacheTtl); return json(body); };
  next();
};

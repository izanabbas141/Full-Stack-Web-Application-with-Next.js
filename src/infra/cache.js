// Redis wrapper: every call is fail-safe (no hanging requests when Redis is down).
const { createClient } = require('redis');
const cfg = require('../config');
const log = require('../utils/logger');

const client = createClient({
  url: cfg.redisUrl,
  disableOfflineQueue: true, // commands fail immediately while disconnected
  socket: { connectTimeout: 1500, reconnectStrategy: (r) => Math.min(r * 250, 3000) },
});
let lastErr = 0;
client.on('error', (e) => {
  if (Date.now() - lastErr > 10000) { lastErr = Date.now(); log.warn('redis_error', { error: e.message || String(e.code) }); }
});
client.on('ready', () => log.info('redis_ready'));

const connect = () => { client.connect().catch(() => {}); };
const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms).unref());
async function safe(fn, fallback) {
  if (!client.isReady) return fallback;
  try { return await Promise.race([fn(), timeout(500)]); } catch { return fallback; }
}

module.exports = {
  connect,
  ping: async () => (await safe(() => client.ping(), null)) === 'PONG',
  get: (key) => safe(() => client.get(key), null),
  set: (key, val, ttl) => safe(() => client.set(key, val, { EX: ttl }), null),
  invalidateTenant: (tenantId) => safe(async () => {
    const keys = [];
    for await (const k of client.scanIterator({ MATCH: `cache:${tenantId}:*`, COUNT: 200 })) keys.push(k);
    if (keys.length) await client.del(keys);
  }, null),
  // fixed-window counter; returns { count, ttl }. Fails open (count 0) if Redis is down.
  hit: (key, windowSec) => safe(async () => {
    const count = await client.incr(key);
    let ttl = await client.ttl(key);
    if (count === 1 || ttl < 0) { await client.expire(key, windowSec); ttl = windowSec; }
    return { count, ttl };
  }, { count: 0, ttl: windowSec }),
};

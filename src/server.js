const http = require('node:http');
const mongoose = require('mongoose');
const cfg = require('./config');
const log = require('./utils/logger');
const app = require('./app');
const models = require('./models');
const { connectMongo } = require('./infra/db');
const cache = require('./infra/cache');
const kafka = require('./infra/kafka');
const realtime = require('./realtime');

(async () => {
  await connectMongo();
  await Promise.all(Object.values(models).map((m) => m.init())); // build compound/unique indexes
  cache.connect();        // background; API works without Redis
  kafka.startProducer();  // background; API works without Kafka
  const server = http.createServer(app);
  realtime.init(server);
  server.listen(cfg.port, () => log.info('api_listening', { port: cfg.port }));
  const stop = () => server.close(() => mongoose.disconnect().then(() => process.exit(0)));
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
})().catch((e) => { log.error('startup_failed', { error: e.message }); process.exit(1); });

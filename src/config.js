require('dotenv').config();
const e = process.env;
module.exports = {
  port: +e.PORT || 3000,
  mongoUri: e.MONGO_URI || 'mongodb://localhost:27017/deskflow',
  redisUrl: e.REDIS_URL || 'redis://localhost:6379',
  kafkaBrokers: (e.KAFKA_BROKERS || 'localhost:9092').split(','),
  jwtAccessSecret: e.JWT_ACCESS_SECRET || 'dev-access-secret',
  jwtRefreshSecret: e.JWT_REFRESH_SECRET || 'dev-refresh-secret',
  accessTtl: '15m',
  accessTtlSeconds: 900,
  refreshTtlDays: 7,
  cacheTtl: 60,
};

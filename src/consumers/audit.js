// Consumer group "audit-service" - separate process. Stores every event (idempotent upsert on eventId).
const log = require('../utils/logger');
const kafka = require('../infra/kafka');
const { connectMongo } = require('../infra/db');
const { AuditLog } = require('../models');
const { runWithTenant } = require('../utils/tenantContext');

(async () => {
  await connectMongo();
  await AuditLog.init();
  await kafka.runConsumer('audit-service', (event) =>
    runWithTenant(event.tenantId, async () => {
      await AuditLog.updateOne({ eventId: event.eventId },
        { $setOnInsert: { type: event.type, ticketId: event.ticketId, occurredAt: new Date(event.occurredAt), payload: event.payload } },
        { upsert: true });
      log.info('audit_stored', { eventId: event.eventId, type: event.type });
    }));
})().catch((e) => { log.error('audit_failed', { error: e.message }); process.exit(1); });

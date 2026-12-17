// Re-publishes an already-stored event with the SAME eventId (demonstrates consumer idempotency).
// Usage: npm run replay -- <eventId>
const mongoose = require('mongoose');
const { connectMongo } = require('../src/infra/db');
const { AuditLog } = require('../src/models');
const { runAsSystem } = require('../src/utils/tenantContext');
const kafka = require('../src/infra/kafka');

(async () => {
  const eventId = process.argv[2];
  if (!eventId) throw new Error('Usage: npm run replay -- <eventId>');
  await connectMongo();
  const a = await runAsSystem(() => AuditLog.findOne({ eventId }).lean());
  if (!a) throw new Error('eventId not found in auditLogs');
  const event = { eventId: a.eventId, type: a.type, tenantId: String(a.tenantId), ticketId: a.ticketId, occurredAt: a.occurredAt.toISOString(), payload: a.payload };
  kafka.startProducer(); await kafka.waitReady();
  await kafka.send(kafka.TOPIC, event.ticketId, JSON.stringify(event));
  console.log('Re-sent event', eventId);
  await mongoose.disconnect(); process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });

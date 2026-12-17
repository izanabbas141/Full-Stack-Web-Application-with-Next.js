// Consumer group "notification-service" - separate process.
const log = require('../utils/logger');
const kafka = require('../infra/kafka');
const { connectMongo } = require('../infra/db');
const { ProcessedEvent } = require('../models');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendEmail(event) {
  if (process.env.FAIL_NOTIFY === 'true') throw new Error('FAIL_NOTIFY switch is on (simulated SMTP failure)');
  log.info('email_sent', { eventId: event.eventId, to: event.payload.customerEmail, subject: `[Ticket #${event.payload.number}] ${event.type}`, ticketId: event.ticketId });
}

async function withRetry(fn, retries = 3) {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (e) {
      if (attempt >= retries) throw e;
      const delay = 500 * 2 ** attempt; // 500ms, 1s, 2s
      log.warn('notification_retry', { attempt: attempt + 1, delayMs: delay, error: e.message });
      await sleep(delay);
    }
  }
}

async function handle(event, raw) {
  if (await ProcessedEvent.exists({ eventId: event.eventId })) { // idempotency
    return log.info('duplicate_event_skipped', { eventId: event.eventId });
  }
  const { customerEmail, authorRole } = event.payload || {};
  if (customerEmail && authorRole !== 'customer') {
    try { await withRetry(() => sendEmail(event)); }
    catch (e) {
      await kafka.waitReady(10000);
      await kafka.send(kafka.DLQ, event.ticketId, raw, { error: e.message, eventId: event.eventId, failedAt: new Date().toISOString() });
      log.error('event_sent_to_dlq', { eventId: event.eventId, topic: kafka.DLQ, error: e.message });
    }
  }
  await ProcessedEvent.create({ eventId: event.eventId }).catch((e) => { if (e.code !== 11000) throw e; });
}

(async () => {
  await connectMongo();
  await ProcessedEvent.init();
  kafka.startProducer(); // needed for the DLQ
  await kafka.runConsumer('notification-service', handle);
})().catch((e) => { log.error('notification_failed', { error: e.message }); process.exit(1); });

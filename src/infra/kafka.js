const { Kafka, logLevel } = require('kafkajs');
const crypto = require('node:crypto');
const cfg = require('../config');
const log = require('../utils/logger');

const mk = (retries) => new Kafka({
  clientId: 'deskflow', brokers: cfg.kafkaBrokers, logLevel: logLevel.NOTHING,
  connectionTimeout: 2000, requestTimeout: 3000, retry: { retries, initialRetryTime: 200 },
});
const kafka = mk(2);          // API/producer: fail fast
const kafkaLong = mk(10);     // consumers: patient
const TOPIC = 'ticket.events';
const DLQ = 'ticket.events.dlq';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let producer = null, ready = false, starting = false;

async function ensureTopics(k = kafka) {
  const admin = k.admin();
  await admin.connect();
  try {
    await admin.createTopics({ waitForLeaders: true, topics: [
      { topic: TOPIC, numPartitions: 3 }, { topic: DLQ, numPartitions: 3 }] });
  } finally { await admin.disconnect().catch(() => {}); }
}

// Runs in the background; the API never waits for it.
async function startProducer() {
  if (starting || ready) return;
  starting = true;
  while (!ready) {
    const p = kafka.producer();
    try {
      await p.connect();
      await ensureTopics();
      producer = p; ready = true;
      p.on(p.events.DISCONNECT, () => { ready = false; starting = false; startProducer(); });
      log.info('kafka_producer_ready');
    } catch (e) {
      await p.disconnect().catch(() => {});
      log.warn('kafka_unavailable', { error: e.message });
      await sleep(3000);
    }
  }
  starting = false;
}

async function send(topic, key, value, headers) {
  if (!ready) throw new Error('kafka not ready');
  try {
    await Promise.race([
      producer.send({ topic, messages: [{ key, value, headers }] }),
      sleep(2000).then(() => { throw new Error('kafka send timeout'); }),
    ]);
  } catch (e) {
    ready = false; producer?.disconnect().catch(() => {}); startProducer();
    throw e;
  }
}

async function waitReady(ms = 15000) {
  const end = Date.now() + ms;
  while (!ready && Date.now() < end) await sleep(200);
  if (!ready) throw new Error('kafka not ready');
}

const buildEvent = (type, tenantId, ticketId, payload) => ({
  eventId: crypto.randomUUID(), type, tenantId: String(tenantId), ticketId: String(ticketId),
  occurredAt: new Date().toISOString(), payload,
});

// Fire-and-forget: never throws, so a Kafka outage cannot fail an API request.
const publish = (event) =>
  send(TOPIC, event.ticketId, JSON.stringify(event)).catch((e) =>
    log.warn('event_publish_failed', { eventId: event.eventId, type: event.type, error: e.message }));

async function runConsumer(groupId, onMessage) {
  const consumer = kafkaLong.consumer({ groupId });
  for (;;) {
    try {
      await consumer.connect();
      await ensureTopics(kafkaLong);
      await consumer.subscribe({ topic: TOPIC, fromBeginning: true });
      break;
    } catch (e) { log.warn('kafka_unavailable', { groupId, error: e.message }); await sleep(3000); }
  }
  consumer.on(consumer.events.CRASH, (e) => { log.error('consumer_crash', { groupId, error: e.payload?.error?.message }); process.exit(1); });
  await consumer.run({
    eachMessage: async ({ message }) => {
      const raw = message.value.toString();
      let event;
      try { event = JSON.parse(raw); } catch { log.error('bad_message', { groupId }); return; }
      await onMessage(event, raw);
    },
  });
  log.info('consumer_running', { groupId });
}

module.exports = {
  TOPIC, DLQ, startProducer, send, waitReady, publish, buildEvent, runConsumer,
  isReady: () => ready,
};

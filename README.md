# DeskFlow – multi-tenant support-ticket backend

Node 22 · Express 5 · MongoDB/Mongoose · Socket.IO 4.8 · Redis 7 · Kafka 3.9 (kafkajs) · Docker Compose

## Start in 5 commands
```bash
cp .env.example .env          # 1. configuration
docker compose up -d          # 2. MongoDB, Redis, Kafka
npm install                   # 3. dependencies (versions pinned)
npm run seed                  # 4. tenants Acme + Globex (password: Password123!)
npm run start:all             # 5. API + notification-service + audit-service
```
Socket test page: <http://localhost:3000/socket-test.html> · Readiness: `/health/ready`

Seeded logins (tenant slug `acme` or `globex`): `admin@<slug>.test`, `agent1@…`, `agent2@…`, `customer1@…`, `customer2@…`.

## Architecture
Diagram: `docs/architecture.drawio` (open in draw.io). Layers: `routes → controllers → services → models`.

| Concern | How |
|---|---|
| Tenant isolation | `tenantId` comes only from the verified JWT. `src/models/tenantPlugin.js` injects it into **every** query/aggregate/save via AsyncLocalStorage and throws if no tenant context exists. Cross-tenant access → 404. Unique ticket number per tenant: index `{tenantId, number}`. |
| Auth | bcrypt passwords, 15 min access JWT, rotating single-use refresh JWT stored in MongoDB (reuse revokes the whole family), logout revokes the family. Login = tenant slug + email + password. |
| RBAC | admin (users + everything), agent (all tickets), customer (own tickets only, ownership check → 404). |
| Status workflow | `open → in_progress → resolved → closed`, anything else → **409**. |
| Redis | `GET /tickets`, `GET /stats` cached 60 s (`X-Cache: HIT/MISS`), tenant keys wiped on every write. Login limiter: 5/min per IP+email → 429 + `Retry-After`. Redis down ⇒ commands fail fast (no offline queue, 500 ms cap), cache bypassed, `/health/ready` = `degraded`. |
| Socket.IO | JWT checked in the handshake. Rooms `tenant:<id>`, `ticket:<id>` (+ `user:<id>`, `tenant:<id>:staff/customers`). Customers only get events of their own tickets. `ticket:typing`, `presence:update`. After reconnect/restart the client emits `sync` and the ack returns a fresh snapshot (tickets + online agents) and rejoins ticket rooms. |
| Kafka | Topic `ticket.events` (3 partitions, key = ticketId) with `ticket.created`, `ticket.status_changed`, `comment.added`. Publishing is fire-and-forget – Kafka down never fails a request. |
| notification-service | Separate process, idempotent via unique `eventId`, 3 retries with back-off (0.5/1/2 s), then DLQ `ticket.events.dlq`. |
| audit-service | Separate process, idempotent upsert into `auditLogs`; `GET /api/v1/audit` (admin, tenant-scoped, paginated). |

## Tests / acceptance demo
* `npm run test:tenant` – `tenantTest.js` proves tenant B gets 404 for read/update/status/delete/comments/users of tenant A.
* (1)-(2) Open `socket-test.html` in three tabs (Acme customer, Acme agent, Globex agent). Customer creates a ticket (Postman) → only the Acme agent sees `ticket:created`. Agent `POST /tickets/:id/status` → customer gets `ticket:updated`; notification log shows one `email_sent`.
  Idempotency: copy an `eventId` from `GET /audit` and run `npm run replay -- <eventId>` → log shows `duplicate_event_skipped`.
* (3) `GET /tickets` twice → `MISS`, `HIT`; after any write → `MISS`.
* (4) Globex admin `GET /tickets/<acme id>` → 404 (`npm run test:tenant`).
* (5) Six wrong logins within a minute → 429 + `Retry-After`.
* (6) `docker compose stop redis` → API still 200, `/health/ready` → `"status":"degraded"`.
* (7) Start the consumer with `FAIL_NOTIFY=true npm run start:notify`, change a status → after retries the event lands in `ticket.events.dlq`
  (`docker compose exec kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic ticket.events.dlq --from-beginning`).

## API (all under `/api/v1`, import `postman/DeskFlow.postman_collection.json`)
`POST /tenants` · `POST /auth/login|refresh|logout` · `GET|PATCH /tenants/me` · `/users` CRUD (admin) · `/tickets` (`?status&priority&assignee&page&limit`) · `POST /tickets/:id/status` · `/tickets/:id/comments` · `GET /stats` · `GET /audit`.
Errors always look like `{ "error": { "code", "message", "details?", "correlationId" } }`; every request is logged as JSON with an `X-Correlation-Id`.

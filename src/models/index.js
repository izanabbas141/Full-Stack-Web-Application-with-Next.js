const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenantPlugin');
const OID = Schema.Types.ObjectId;
const tenantic = (schema) => { schema.plugin(tenantPlugin); return schema; };

const Tenant = model('Tenant', new Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
}, { timestamps: true }));

const userSchema = tenantic(new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['admin', 'agent', 'customer'], required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true, toJSON: { transform: (_d, r) => { delete r.passwordHash; delete r.__v; return r; } } }));
userSchema.index({ tenantId: 1, email: 1 }, { unique: true });
const User = model('User', userSchema);

const ticketSchema = tenantic(new Schema({
  number: { type: Number, required: true },
  title: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  status: { type: String, enum: ['open', 'in_progress', 'resolved', 'closed'], default: 'open' },
  assignee: { type: OID, ref: 'User', default: null },
  createdBy: { type: OID, ref: 'User', required: true },
}, { timestamps: true }));
ticketSchema.index({ tenantId: 1, number: 1 }, { unique: true });
ticketSchema.index({ tenantId: 1, status: 1, priority: 1, assignee: 1, createdAt: -1 });
ticketSchema.index({ tenantId: 1, createdBy: 1, createdAt: -1 });
const Ticket = model('Ticket', ticketSchema);

const commentSchema = tenantic(new Schema({
  ticket: { type: OID, ref: 'Ticket', required: true },
  author: { type: OID, ref: 'User', required: true },
  authorRole: String,
  body: { type: String, required: true },
}, { timestamps: true }));
commentSchema.index({ tenantId: 1, ticket: 1, createdAt: 1 });
const Comment = model('Comment', commentSchema);

const counterSchema = tenantic(new Schema({ key: String, seq: { type: Number, default: 0 } }));
counterSchema.index({ tenantId: 1, key: 1 }, { unique: true });
const Counter = model('Counter', counterSchema);

const auditSchema = tenantic(new Schema({
  eventId: { type: String, required: true },
  type: String, ticketId: String, occurredAt: Date, payload: Schema.Types.Mixed,
}, { timestamps: true }));
auditSchema.index({ tenantId: 1, eventId: 1 }, { unique: true });
auditSchema.index({ tenantId: 1, occurredAt: -1 });
const AuditLog = model('AuditLog', auditSchema, 'auditLogs');

const rtSchema = tenantic(new Schema({
  userId: { type: OID, required: true }, jti: { type: String, required: true },
  family: { type: String, required: true }, revoked: { type: Boolean, default: false },
  expiresAt: { type: Date, required: true },
}));
rtSchema.index({ tenantId: 1, jti: 1 }, { unique: true });
rtSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const RefreshToken = model('RefreshToken', rtSchema);

// Idempotency store for the notification consumer (global, not tenant-scoped on purpose).
const ProcessedEvent = model('ProcessedEvent', new Schema({
  eventId: { type: String, required: true, unique: true },
  createdAt: { type: Date, default: Date.now, expires: 7 * 86400 },
}));

module.exports = { Tenant, User, Ticket, Comment, Counter, AuditLog, RefreshToken, ProcessedEvent };

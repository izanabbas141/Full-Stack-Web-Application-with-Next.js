const mongoose = require('mongoose');
const { Ticket, Comment, Counter, User } = require('../models');
const cache = require('../infra/cache');
const realtime = require('../realtime');
const { publish, buildEvent } = require('../infra/kafka');
const { AppError, notFound } = require('../utils/errors');
const { paginate } = require('./user.service');

const FLOW = { open: ['in_progress'], in_progress: ['resolved'], resolved: ['closed'], closed: [] };
const isStaff = (a) => a.role !== 'customer';

async function nextNumber() {
  for (let i = 0; ; i++) {
    try { return (await Counter.findOneAndUpdate({ key: 'ticket' }, { $inc: { seq: 1 } }, { new: true, upsert: true })).seq; }
    catch (e) { if (e.code !== 11000 || i >= 2) throw e; }
  }
}
async function assertAssignable(id) {
  const u = await User.findOne({ _id: id, role: { $in: ['agent', 'admin'] }, active: true });
  if (!u) throw new AppError(400, 'INVALID_ASSIGNEE', 'Assignee must be an active agent or admin of this tenant');
  return u._id;
}
// Ownership check: customers only ever see their own tickets (404 otherwise); tenant scope comes from the plugin.
async function getOwned(auth, id) {
  const filter = { _id: id };
  if (!isStaff(auth)) filter.createdBy = auth.userId;
  return (await Ticket.findOne(filter)) || Promise.reject(notFound('Ticket'));
}

// After every successful write: invalidate cache, push to sockets, publish domain event (non-blocking).
async function commit(auth, ticket, socketEvent, kafkaType, payload = {}, socketPayload) {
  await cache.invalidateTenant(auth.tenantId);
  realtime.emitTicket(socketEvent, auth.tenantId, ticket.createdBy, socketPayload || ticket.toJSON());
  if (!kafkaType) return;
  const creator = await User.findById(ticket.createdBy).select('email').lean();
  publish(buildEvent(kafkaType, auth.tenantId, ticket._id, {
    number: ticket.number, title: ticket.title, customerId: String(ticket.createdBy), customerEmail: creator?.email,
    actorId: auth.userId, actorRole: auth.role, ...payload,
  }));
}

async function list(auth, q) {
  const filter = {};
  if (!isStaff(auth)) filter.createdBy = auth.userId;
  for (const k of ['status', 'priority', 'assignee']) if (q[k]) filter[k] = q[k];
  const r = await paginate(Ticket, filter, q, { createdAt: -1 });
  return r;
}

async function create(auth, body) {
  const assignee = isStaff(auth) && body.assignee ? await assertAssignable(body.assignee) : null;
  const ticket = await Ticket.create({
    number: await nextNumber(), title: body.title, description: body.description,
    priority: body.priority, assignee, createdBy: auth.userId,
  });
  await commit(auth, ticket, 'ticket:created', 'ticket.created', { priority: ticket.priority });
  return ticket;
}

async function update(auth, id, body) {
  const ticket = await getOwned(auth, id);
  if (body.assignee) body.assignee = await assertAssignable(body.assignee);
  Object.assign(ticket, body);
  await ticket.save();
  await commit(auth, ticket, 'ticket:updated', null);
  return ticket;
}

async function changeStatus(auth, id, status) {
  const ticket = await getOwned(auth, id);
  if (!FLOW[ticket.status].includes(status))
    throw new AppError(409, 'INVALID_TRANSITION', `Cannot move ticket from ${ticket.status} to ${status}`, { allowed: FLOW[ticket.status] });
  const from = ticket.status;
  const updated = await Ticket.findOneAndUpdate({ _id: id, status: from }, { status }, { new: true }); // optimistic concurrency
  if (!updated) throw new AppError(409, 'INVALID_TRANSITION', 'Ticket status was changed concurrently');
  await commit(auth, updated, 'ticket:updated', 'ticket.status_changed', { from, to: status });
  return updated;
}

async function remove(auth, id) {
  const ticket = await getOwned(auth, id);
  await Ticket.deleteOne({ _id: id });
  await Comment.deleteMany({ ticket: id });
  await commit(auth, ticket, 'ticket:deleted', null, {}, { _id: ticket._id });
}

async function addComment(auth, id, { body }) {
  const ticket = await getOwned(auth, id);
  const comment = await Comment.create({ ticket: ticket._id, author: auth.userId, authorRole: auth.role, body });
  await commit(auth, ticket, 'comment:added', 'comment.added',
    { commentId: String(comment._id), authorRole: auth.role, excerpt: body.slice(0, 100) },
    { ticketId: ticket._id, comment: comment.toJSON() });
  return comment;
}

async function listComments(auth, id, q) {
  await getOwned(auth, id);
  return paginate(Comment, { ticket: id }, q, { createdAt: 1 });
}

async function stats(auth) {
  const match = isStaff(auth) ? {} : { createdBy: new mongoose.Types.ObjectId(auth.userId) };
  const rows = await Ticket.aggregate([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const out = { open: 0, in_progress: 0, resolved: 0, closed: 0, total: 0 };
  for (const r of rows) { out[r._id] = r.n; out.total += r.n; }
  return out;
}

module.exports = { nextNumber, getOwned, list, create, update, changeStatus, remove, addComment, listComments, stats };

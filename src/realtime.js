const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const cfg = require('./config');
const log = require('./utils/logger');
const { runWithTenant } = require('./utils/tenantContext');

let io = null;
const presence = new Map(); // tenantId -> Map(userId -> { name, count })
const onlineAgents = (t) => [...(presence.get(t) || [])].map(([userId, v]) => ({ userId, name: v.name }));
const broadcastPresence = (t) => io.to(`tenant:${t}`).emit('presence:update', { onlineAgents: onlineAgents(t) });

// Staff (admin/agent) get every tenant event; customers only get events about tickets they own.
function emitTicket(event, tenantId, ownerId, payload) {
  if (!io) return; // consumers / scripts have no socket server
  io.to(`tenant:${tenantId}`).except(`tenant:${tenantId}:customers`).emit(event, payload);
  io.to(`user:${ownerId}`).except(`tenant:${tenantId}:staff`).emit(event, payload);
}

function init(httpServer) {
  io = new Server(httpServer, { cors: { origin: '*' } });

  io.use((socket, next) => { // JWT handshake authentication
    try {
      const p = jwt.verify(socket.handshake.auth?.token, cfg.jwtAccessSecret);
      if (p.typ !== 'access') throw new Error('bad type');
      socket.data = { userId: p.sub, tenantId: p.tid, role: p.role, name: p.name };
      next();
    } catch { next(new Error('unauthorized')); }
  });

  io.on('connection', (socket) => {
    const ts = require('./services/ticket.service'); // lazy: avoids circular import
    const { userId, tenantId: t, role, name } = socket.data;
    const auth = { userId, tenantId: t, role };
    socket.join([`tenant:${t}`, `user:${userId}`, `tenant:${t}:${role === 'customer' ? 'customers' : 'staff'}`]);

    if (role === 'agent') {
      const m = presence.get(t) || presence.set(t, new Map()).get(t);
      const cur = m.get(userId) || { name, count: 0 };
      cur.count++; m.set(userId, cur);
      broadcastPresence(t);
    }
    log.info('socket_connected', { tenantId: t, userId, role });

    // wrapper: tenant context + optional ack(callback) handling
    const on = (evt, fn) => socket.on(evt, (...args) => {
      const ack = typeof args.at(-1) === 'function' ? args.pop() : () => {};
      runWithTenant(t, () => fn(...args)).then((r) => ack({ ok: true, ...r }))
        .catch((e) => ack({ ok: false, error: e.code || e.message }));
    });

    // Fresh snapshot after (re)connect: rejoin ticket rooms + latest tickets + presence, delivered through the ack.
    on('sync', async (payload) => {
      const joined = [];
      for (const id of (payload?.openTickets || []).slice(0, 50)) {
        try { await ts.getOwned(auth, id); socket.join(`ticket:${id}`); joined.push(id); } catch { /* no access */ }
      }
      const snap = await ts.list(auth, { page: 1, limit: 20 });
      return { tickets: snap.data, meta: snap.meta, onlineAgents: onlineAgents(t), joined, serverTime: new Date().toISOString() };
    });
    on('ticket:open', async (id) => {
      const ticket = await ts.getOwned(auth, id);
      socket.join(`ticket:${id}`);
      const comments = await ts.listComments(auth, id, { page: 1, limit: 50 });
      return { ticket, comments: comments.data };
    });
    on('ticket:close', async (id) => { socket.leave(`ticket:${id}`); return {}; });
    socket.on('ticket:typing', (p) => {
      if (p && socket.rooms.has(`ticket:${p.ticketId}`))
        socket.to(`ticket:${p.ticketId}`).emit('ticket:typing', { ticketId: p.ticketId, userId, name, typing: !!p.typing });
    });

    socket.on('disconnect', () => {
      if (role !== 'agent') return;
      const m = presence.get(t), cur = m?.get(userId);
      if (!cur) return;
      if (--cur.count <= 0) m.delete(userId);
      broadcastPresence(t);
    });
  });
  return io;
}

module.exports = { init, emitTicket };

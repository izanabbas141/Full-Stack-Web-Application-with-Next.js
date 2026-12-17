const authS = require('../services/auth.service');
const userS = require('../services/user.service');
const ticketS = require('../services/ticket.service');
const auditS = require('../services/audit.service');
const { Tenant } = require('../models');
const { notFound } = require('../utils/errors');

exports.tenant = {
  register: async (req, res) => res.status(201).json(await authS.register(req.body)),
  me: async (req, res) => res.json((await Tenant.findById(req.auth.tenantId)) || Promise.reject(notFound('Tenant'))),
  update: async (req, res) => res.json(await Tenant.findByIdAndUpdate(req.auth.tenantId, req.body, { new: true })),
};
exports.auth = {
  login: async (req, res) => res.json(await authS.login(req.body)),
  refresh: async (req, res) => res.json(await authS.refresh(req.body.refreshToken)),
  logout: async (req, res) => { await authS.logout(req.body.refreshToken); res.status(204).end(); },
};
exports.user = {
  list: async (req, res) => res.json(await userS.list(req.validQuery)),
  create: async (req, res) => res.status(201).json(await userS.create(req.body)),
  get: async (req, res) => res.json(await userS.get(req.params.id)),
  update: async (req, res) => res.json(await userS.update(req.params.id, req.body)),
  remove: async (req, res) => { await userS.remove(req.auth, req.params.id); res.status(204).end(); },
};
exports.ticket = {
  list: async (req, res) => res.json(await ticketS.list(req.auth, req.validQuery)),
  create: async (req, res) => res.status(201).json(await ticketS.create(req.auth, req.body)),
  get: async (req, res) => res.json(await ticketS.getOwned(req.auth, req.params.id)),
  update: async (req, res) => res.json(await ticketS.update(req.auth, req.params.id, req.body)),
  status: async (req, res) => res.json(await ticketS.changeStatus(req.auth, req.params.id, req.body.status)),
  remove: async (req, res) => { await ticketS.remove(req.auth, req.params.id); res.status(204).end(); },
  stats: async (req, res) => res.json(await ticketS.stats(req.auth)),
};
exports.comment = {
  list: async (req, res) => res.json(await ticketS.listComments(req.auth, req.params.id, req.validQuery)),
  create: async (req, res) => res.status(201).json(await ticketS.addComment(req.auth, req.params.id, req.body)),
};
exports.audit = { list: async (req, res) => res.json(await auditS.list(req.validQuery)) };
exports.health = {
  live: (req, res) => res.json({ status: 'up' }),
  ready: async (req, res) => {
    const mongoose = require('mongoose');
    const mongo = mongoose.connection.readyState === 1;
    const redis = await require('../infra/cache').ping();
    const kafka = require('../infra/kafka').isReady();
    const status = !mongo ? 'down' : redis && kafka ? 'up' : 'degraded'; // Redis/Kafka failure => degraded, not down
    res.status(mongo ? 200 : 503).json({ status, checks: { mongodb: mongo ? 'up' : 'down', redis: redis ? 'up' : 'down', kafka: kafka ? 'up' : 'down' } });
  },
};

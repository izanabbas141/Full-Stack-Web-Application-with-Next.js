const { AuditLog } = require('../models');
const { paginate } = require('./user.service');
exports.list = ({ type, ticketId, ...q }) => paginate(AuditLog, { ...(type && { type }), ...(ticketId && { ticketId }) }, q, { occurredAt: -1 });

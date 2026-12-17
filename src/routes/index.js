const router = require('express').Router();
const c = require('../controllers');
const v = require('../validators');
const validate = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');
const cached = require('../middleware/cacheResponse');
const admin = requireRole('admin'), staff = requireRole('admin', 'agent');

// public
router.post('/tenants', validate(v.register), c.tenant.register);
router.post('/auth/login', loginLimiter, validate(v.login), c.auth.login);
router.post('/auth/refresh', validate(v.refresh), c.auth.refresh);
router.post('/auth/logout', validate(v.refresh), c.auth.logout);

// everything below requires a verified JWT (this also opens the tenant context)
router.use(authenticate);
router.get('/tenants/me', c.tenant.me);
router.patch('/tenants/me', admin, validate(v.tenantUpdate), c.tenant.update);

router.get('/users', staff, validate(v.pageQuery, 'query'), c.user.list);
router.post('/users', admin, validate(v.userCreate), c.user.create);
router.get('/users/:id', admin, validate(v.idParam, 'params'), c.user.get);
router.patch('/users/:id', admin, validate(v.idParam, 'params'), validate(v.userUpdate), c.user.update);
router.delete('/users/:id', admin, validate(v.idParam, 'params'), c.user.remove);

router.get('/tickets', validate(v.ticketQuery, 'query'), cached('tickets'), c.ticket.list);
router.post('/tickets', validate(v.ticketCreate), c.ticket.create);
router.get('/stats', cached('stats'), c.ticket.stats);
router.get('/tickets/:id', validate(v.idParam, 'params'), c.ticket.get);
router.patch('/tickets/:id', staff, validate(v.idParam, 'params'), validate(v.ticketUpdate), c.ticket.update);
router.post('/tickets/:id/status', staff, validate(v.idParam, 'params'), validate(v.ticketStatus), c.ticket.status);
router.delete('/tickets/:id', admin, validate(v.idParam, 'params'), c.ticket.remove);
router.get('/tickets/:id/comments', validate(v.idParam, 'params'), validate(v.pageQuery, 'query'), c.comment.list);
router.post('/tickets/:id/comments', validate(v.idParam, 'params'), validate(v.commentCreate), c.comment.create);

router.get('/audit', admin, validate(v.auditQuery, 'query'), c.audit.list);
module.exports = router;

const { z } = require('zod');
const oid = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const password = z.string().min(8).max(100);
const email = z.string().email().toLowerCase();
const page = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };
const priority = z.enum(['low', 'medium', 'high']);
const status = z.enum(['open', 'in_progress', 'resolved', 'closed']);

module.exports = {
  idParam: z.object({ id: oid }),
  pageQuery: z.object(page),
  register: z.object({
    companyName: z.string().min(2).max(100), slug: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/),
    adminName: z.string().min(2).max(100), email, password,
  }),
  login: z.object({ tenant: z.string().min(2), email, password: z.string().min(1) }),
  refresh: z.object({ refreshToken: z.string().min(10) }),
  tenantUpdate: z.object({ name: z.string().min(2).max(100) }),
  userCreate: z.object({ name: z.string().min(2).max(100), email, password, role: z.enum(['admin', 'agent', 'customer']) }),
  userUpdate: z.object({ name: z.string().min(2).max(100), role: z.enum(['admin', 'agent', 'customer']), active: z.boolean(), password }).partial(),
  ticketCreate: z.object({ title: z.string().min(3).max(200), description: z.string().min(1).max(5000), priority: priority.default('medium'), assignee: oid.optional() }),
  ticketUpdate: z.object({ title: z.string().min(3).max(200), description: z.string().min(1).max(5000), priority, assignee: oid.nullable() }).partial(),
  ticketStatus: z.object({ status }),
  ticketQuery: z.object({ status: status.optional(), priority: priority.optional(), assignee: oid.optional(), ...page }),
  commentCreate: z.object({ body: z.string().min(1).max(5000) }),
  auditQuery: z.object({ type: z.string().optional(), ticketId: oid.optional(), ...page }),
};

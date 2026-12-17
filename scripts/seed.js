// Seeds two tenants (Acme, Globex): 1 admin, 2 agents, 2 customers, 5 tickets each. Password: Password123!
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectMongo } = require('../src/infra/db');
const M = require('../src/models');
const { runWithTenant, runAsSystem } = require('../src/utils/tenantContext');
const { nextNumber } = require('../src/services/ticket.service');

const PASSWORD = 'Password123!';
const TITLES = [['Cannot log in', 'high', 'open'], ['Invoice is wrong', 'medium', 'in_progress'], ['Feature request: dark mode', 'low', 'open'],
  ['App crashes on upload', 'high', 'resolved'], ['Update billing address', 'low', 'closed']];

(async () => {
  await connectMongo();
  await Promise.all(Object.values(M).map((m) => m.init()));
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (const [name, slug] of [['Acme', 'acme'], ['Globex', 'globex']]) {
    await runAsSystem(async () => {
      const old = await M.Tenant.findOne({ slug });
      if (!old) return;
      for (const m of [M.User, M.Ticket, M.Comment, M.Counter, M.AuditLog, M.RefreshToken]) await m.deleteMany({ tenantId: old._id });
      await M.Tenant.deleteOne({ _id: old._id });
    });
    const tenant = await M.Tenant.create({ name, slug });
    await runWithTenant(tenant._id, async () => {
      const mk = (n, role) => M.User.create({ name: `${name} ${n}`, email: `${n.toLowerCase().replace(' ', '')}@${slug}.test`, role, passwordHash: hash });
      const admin = await mk('Admin', 'admin');
      const agents = [await mk('Agent 1', 'agent'), await mk('Agent 2', 'agent')];
      const customers = [await mk('Customer 1', 'customer'), await mk('Customer 2', 'customer')];
      for (const [i, [title, priority, status]] of TITLES.entries()) {
        await M.Ticket.create({ number: await nextNumber(), title, description: `${title} - seeded ticket`, priority, status,
          assignee: agents[i % 2]._id, createdBy: customers[i % 2]._id });
      }
    });
    console.log(`Seeded ${name}: admin@${slug}.test / agent1@${slug}.test / agent2@${slug}.test / customer1@${slug}.test / customer2@${slug}.test  (password ${PASSWORD}, tenant "${slug}")`);
  }
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });

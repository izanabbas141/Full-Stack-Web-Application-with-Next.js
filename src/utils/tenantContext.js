// Request-scoped tenant context (AsyncLocalStorage) used by the Mongoose tenant plugin.
const { AsyncLocalStorage } = require('node:async_hooks');
const als = new AsyncLocalStorage();
module.exports = {
  als,
  getStore: () => als.getStore(),
  runWithTenant: (tenantId, fn) => als.run({ tenantId: String(tenantId) }, fn),
  runAsSystem: (fn) => als.run({ system: true }, fn), // seed / maintenance only
};

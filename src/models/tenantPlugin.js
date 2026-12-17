// Central multi-tenancy enforcement. Every model that uses this plugin:
//  - gets a required, immutable tenantId
//  - has tenantId injected into every query / aggregate from the request context (set from the verified JWT)
//  - refuses to run when no tenant context exists (a developer cannot "forget" the filter)
const mongoose = require('mongoose');
const { getStore } = require('../utils/tenantContext');

const QUERY_OPS = ['find', 'findOne', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace',
  'updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany', 'countDocuments', 'distinct'];

function scope() {
  const s = getStore();
  if (s?.system) return null;
  if (!s?.tenantId) throw new Error('Tenant context missing: refusing to run an unscoped query');
  return s.tenantId;
}

module.exports = function tenantPlugin(schema) {
  schema.add({ tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true } });
  schema.pre(QUERY_OPS, function () { const t = scope(); if (t) this.where({ tenantId: t }); });
  schema.pre('aggregate', function () {
    const t = scope();
    if (t) this.pipeline().unshift({ $match: { tenantId: new mongoose.Types.ObjectId(t) } });
  });
  schema.pre('validate', function () {
    const t = scope();
    if (!t) return;
    if (!this.tenantId) this.tenantId = t;
    else if (String(this.tenantId) !== t) throw new Error('Cross-tenant write blocked');
  });
};

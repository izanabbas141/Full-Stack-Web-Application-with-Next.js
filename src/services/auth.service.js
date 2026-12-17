const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('node:crypto');
const cfg = require('../config');
const { Tenant, User, RefreshToken } = require('../models');
const { AppError } = require('../utils/errors');
const { runWithTenant } = require('../utils/tenantContext');

const unauthorized = (m = 'Invalid credentials') => new AppError(401, 'UNAUTHORIZED', m);

async function issueTokens(user, family = randomUUID()) {
  const jti = randomUUID();
  const sub = String(user._id), tid = String(user.tenantId);
  const accessToken = jwt.sign({ role: user.role, tid, name: user.name, typ: 'access' }, cfg.jwtAccessSecret, { subject: sub, expiresIn: cfg.accessTtl });
  const refreshToken = jwt.sign({ tid, typ: 'refresh', jti, fam: family }, cfg.jwtRefreshSecret, { subject: sub, expiresIn: `${cfg.refreshTtlDays}d` });
  await RefreshToken.create({ userId: user._id, jti, family, expiresAt: new Date(Date.now() + cfg.refreshTtlDays * 864e5) });
  return { accessToken, refreshToken, tokenType: 'Bearer', expiresIn: cfg.accessTtlSeconds };
}

async function register({ companyName, slug, adminName, email, password }) {
  const tenant = await Tenant.create({ name: companyName, slug });
  try {
    return await runWithTenant(tenant._id, async () => {
      const user = await User.create({ name: adminName, email, role: 'admin', passwordHash: await bcrypt.hash(password, 10) });
      return { tenant, user, tokens: await issueTokens(user) };
    });
  } catch (e) { await Tenant.deleteOne({ _id: tenant._id }); throw e; }
}

async function login({ tenant: slug, email, password }) {
  const tenant = await Tenant.findOne({ slug: slug.toLowerCase() });
  if (!tenant) throw unauthorized();
  return runWithTenant(tenant._id, async () => {
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) throw unauthorized();
    return { user, tokens: await issueTokens(user) };
  });
}

function verifyRefresh(token) {
  let p;
  try { p = jwt.verify(token, cfg.jwtRefreshSecret); } catch { throw unauthorized('Invalid refresh token'); }
  if (p.typ !== 'refresh') throw unauthorized('Invalid refresh token');
  return p;
}

// Rotating refresh tokens: each token is single-use; re-use of a spent token revokes the whole family.
async function refresh(token) {
  const p = verifyRefresh(token);
  return runWithTenant(p.tid, async () => {
    const rec = await RefreshToken.findOne({ jti: p.jti });
    if (!rec) throw unauthorized('Invalid refresh token');
    const claimed = !rec.revoked && await RefreshToken.findOneAndUpdate({ jti: p.jti, revoked: false }, { revoked: true });
    if (!claimed) {
      await RefreshToken.updateMany({ family: rec.family }, { revoked: true });
      throw unauthorized('Refresh token reuse detected');
    }
    const user = await User.findById(p.sub);
    if (!user || !user.active) throw unauthorized();
    return issueTokens(user, rec.family);
  });
}

async function logout(token) {
  let p;
  try { p = verifyRefresh(token); } catch { return; }
  await runWithTenant(p.tid, () => RefreshToken.updateMany({ family: p.fam }, { revoked: true }));
}

module.exports = { register, login, refresh, logout };

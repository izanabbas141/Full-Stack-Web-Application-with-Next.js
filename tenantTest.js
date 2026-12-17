// Proves tenant A's data is invisible to tenant B (all cross-tenant access must answer 404).
// Usage: npm run test:tenant   (API must be running)
const BASE = process.env.API_URL || 'http://localhost:3000/api/v1';
const call = async (method, path, token, body) => {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

(async () => {
  const sfx = Date.now().toString(36);
  const reg = async (n) => (await call('POST', '/tenants', null, { companyName: `Tenant ${n}`, slug: `t${n}-${sfx}`, adminName: `Admin ${n}`, email: `admin@${n}-${sfx}.test`, password: 'Password123!' })).body;
  const A = await reg('a'), B = await reg('b');
  const a = A.tokens.accessToken, b = B.tokens.accessToken;
  const ticket = (await call('POST', '/tickets', a, { title: 'Secret A ticket', description: 'only A may see this' })).body;
  const comment = await call('POST', `/tickets/${ticket._id}/comments`, a, { body: 'internal A note' });
  check('A can read its own ticket', (await call('GET', `/tickets/${ticket._id}`, a)).status === 200);

  check('B cannot READ A ticket -> 404', (await call('GET', `/tickets/${ticket._id}`, b)).status === 404);
  check('B cannot UPDATE A ticket -> 404', (await call('PATCH', `/tickets/${ticket._id}`, b, { title: 'hacked' })).status === 404);
  check('B cannot change STATUS of A ticket -> 404', (await call('POST', `/tickets/${ticket._id}/status`, b, { status: 'in_progress' })).status === 404);
  check('B cannot DELETE A ticket -> 404', (await call('DELETE', `/tickets/${ticket._id}`, b)).status === 404);
  check('B cannot read A comments -> 404', (await call('GET', `/tickets/${ticket._id}/comments`, b)).status === 404);
  check('B cannot comment on A ticket -> 404', (await call('POST', `/tickets/${ticket._id}/comments`, b, { body: 'x' })).status === 404);
  check('B cannot read A user -> 404', (await call('GET', `/users/${A.user._id}`, b)).status === 404);
  check('B cannot update A user -> 404', (await call('PATCH', `/users/${A.user._id}`, b, { name: 'x' })).status === 404);
  check('B cannot delete A user -> 404', (await call('DELETE', `/users/${A.user._id}`, b)).status === 404);
  const list = await call('GET', '/tickets', b);
  check('B ticket list contains nothing of A', list.body.data.every((t) => t._id !== ticket._id));
  const spoof = await call('POST', '/tickets', b, { title: 'Spoof attempt', description: 'x', tenantId: A.tenant._id });
  check('tenantId in request body is ignored (ticket lands in B)', spoof.body.tenantId === B.tenant._id);

  const after = (await call('GET', `/tickets/${ticket._id}`, a)).body;
  check('A ticket is untouched after all attacks', after.title === 'Secret A ticket');
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll tenant isolation checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

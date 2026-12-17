const assert = require('node:assert/strict');
const http = require('node:http');

process.env.AUTH_SECRET = 'site-settings-isolated-test-secret';

let tableExists = false;
let storedSettings = null;
const writes = [];
const missingTable = () => Object.assign(new Error('Table is missing.'), { code: 'ER_NO_SUCH_TABLE', errno: 1146 });

async function query(sql, parameters = []) {
  if (sql.includes('FROM users WHERE id =')) {
    return [{ id: parameters[0], role: parameters[0] === 'test-admin' ? 'admin' : 'editor' }];
  }
  if (sql.includes('FROM user_mfa WHERE user_id =')) {
    return [{ user_id: parameters[0], secret_encrypted: 'fixture-already-enrolled', session_version: 1, recovery_codes: '[]' }];
  }
  if (sql.startsWith('SELECT organization_name')) {
    if (!tableExists) throw missingTable();
    return storedSettings ? [{ ...storedSettings }] : [];
  }
  if (sql.startsWith('CREATE TABLE IF NOT EXISTS site_settings')) {
    tableExists = true;
    writes.push(sql);
    return { affectedRows: 0 };
  }
  if (sql.startsWith('INSERT INTO site_settings')) {
    if (!tableExists) throw missingTable();
    const columns = sql.match(/\(id, (.*?)\)\s+VALUES/s)[1].split(', ');
    const inserted = Object.fromEntries(columns.map((column, index) => [column, parameters[index]]));
    const updatedColumns = [...sql.split('ON DUPLICATE KEY UPDATE ')[1].matchAll(/(\w+) = VALUES\(/g)].map((match) => match[1]);
    storedSettings = storedSettings
      ? { ...storedSettings, ...Object.fromEntries(updatedColumns.map((column) => [column, inserted[column]])) }
      : inserted;
    storedSettings.updated_at = '2026-11-11T12:00:00.000Z';
    writes.push(sql);
    return { affectedRows: 1 };
  }
  throw new Error(`Unexpected database call in isolated settings test: ${sql}`);
}

const databaseModule = require.resolve('../server/db.cjs');
require.cache[databaseModule] = { id: databaseModule, filename: databaseModule, loaded: true, exports: { query } };
const { createApp } = require('../server/app.cjs');
const { createSessionToken, sessionCookieName } = require('../server/security.cjs');
const server = http.createServer(createApp);

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  // The settings tests begin with MFA-completed identities. Editor denial must
  // still exercise role authorization, independently of second-factor state.
  const adminCookie = `${sessionCookieName}=${createSessionToken({ id: 'test-admin', role: 'admin' }, { mfa: true, version: 1 })}`;
  const editorCookie = `${sessionCookieName}=${createSessionToken({ id: 'test-editor', role: 'editor' }, { mfa: true, version: 1 })}`;
  const preMfaAdminCookie = `${sessionCookieName}=${createSessionToken({ id: 'test-admin', role: 'admin' })}`;
  const request = async (path, { cookie, method = 'GET', body } = {}) => {
    const response = await fetch(`${origin}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {})
    });
    return { status: response.status, body: await response.json() };
  };

  try {
    const defaults = await request('/api/site-settings');
    assert.equal(defaults.status, 200);
    assert.equal(defaults.body.settings.organizationName, 'REST||ART Integrace');
    assert.equal(defaults.body.settings.updatedAt, null);
    assert.equal(writes.length, 0, 'Public reads must not initialize a database table.');
    assert.equal((await request('/api/admin/site-settings')).status, 403);
    assert.equal((await request('/api/admin/site-settings', { cookie: preMfaAdminCookie })).status, 403);
    assert.equal((await request('/api/admin/site-settings', { cookie: preMfaAdminCookie, method: 'PATCH', body: { organizationName: 'Rejected before MFA' } })).status, 403);
    assert.equal((await request('/api/admin/site-settings', { cookie: editorCookie })).status, 403);
    assert.equal((await request('/api/admin/site-settings', { method: 'PATCH', body: { organizationName: 'Rejected' } })).status, 403);
    assert.equal((await request('/api/admin/site-settings', { cookie: editorCookie, method: 'PATCH', body: { organizationName: 'Rejected' } })).status, 403);
    assert.equal(writes.length, 0);

    const invalidPatches = [
      'invalid JSON', null, [], {},
      { organizationName: '' },
      { organizationName: 4 },
      { seoTitle: 'x'.repeat(221) },
      { seoDescription: 'text\u0000' },
      { twoFactorMode: 'enabled' },
      { publicContact: null },
      { publicContact: { email: 'invalid' } },
      { publicContact: { phone: '123' } },
      { publicContact: { phone: '+420<script>' } },
      { publicContact: { phoneDisplay: '+420 123 456 789' } }
    ];
    for (const body of invalidPatches) {
      const rejected = await request('/api/admin/site-settings', { cookie: adminCookie, method: 'PATCH', body });
      assert.equal(rejected.status, 400, JSON.stringify(body));
    }
    assert.equal(writes.length, 0, 'Invalid patches must not write or initialize the table.');

    const saved = await request('/api/admin/site-settings', {
      cookie: adminCookie,
      method: 'PATCH',
      body: { organizationName: 'Uložená organizace', publicContact: { email: 'kontakt@example.test', phone: '+420 777 111 222' } }
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.settings.organizationName, 'Uložená organizace');
    assert.deepEqual(saved.body.settings.publicContact, { email: 'kontakt@example.test', phone: '+420777111222', phoneDisplay: '+420 777 111 222' });
    assert.equal(saved.body.settings.seoTitle, defaults.body.settings.seoTitle);
    assert.equal(writes.filter((sql) => sql.startsWith('CREATE TABLE')).length, 1);
    assert.equal(Object.hasOwn(saved.body.settings, 'updatedBy'), false);

    await Promise.all([
      request('/api/admin/site-settings', { cookie: adminCookie, method: 'PATCH', body: { seoTitle: 'Nový titulek' } }),
      request('/api/admin/site-settings', { cookie: adminCookie, method: 'PATCH', body: { seoDescription: 'Nový\npopis webu' } })
    ]);
    const published = await request('/api/site-settings');
    assert.equal(published.body.settings.seoTitle, 'Nový titulek');
    assert.equal(published.body.settings.seoDescription, 'Nový popis webu');
    assert.equal(published.body.settings.organizationName, 'Uložená organizace');
    assert.equal(published.body.settings.publicContact.email, 'kontakt@example.test');
    assert.deepEqual((await request('/api/admin/site-settings', { cookie: adminCookie })).body, published.body);
    assert.equal(writes.filter((sql) => sql.startsWith('CREATE TABLE')).length, 1);
    console.log('Site settings validation passed with an isolated in-memory database.');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

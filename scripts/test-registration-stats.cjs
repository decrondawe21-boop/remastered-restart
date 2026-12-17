const assert = require('node:assert/strict');
const http = require('node:http');

process.env.AUTH_SECRET = 'registration-stats-isolated-test-secret';

const portalRoles = ['applicant', 'client', 'volunteer', 'investor', 'patron', 'contributor', 'donor', 'user'];
const expectedSql = `SELECT COUNT(*) AS count FROM users WHERE is_active = 1 AND role IN (${portalRoles.map(() => '?').join(', ')})`;
const queries = [];
let users = [];
let rowsOverride = null;
let databaseFailure = null;
let queryAssertion = null;

async function query(sql, parameters = []) {
  queries.push({ sql, parameters });
  try {
    assert.equal(sql.replace(/\s+/g, ' ').trim(), expectedSql, 'Only an unlimited aggregate of active portal accounts may be queried.');
    assert.deepEqual(parameters, portalRoles, 'The public count must include every portal role and exclude staff.');
  } catch (error) {
    queryAssertion = error;
    throw error;
  }
  if (databaseFailure) throw databaseFailure;
  if (rowsOverride !== null) return rowsOverride;
  return [{ count: users.filter((user) => user.isActive && parameters.includes(user.role)).length }];
}

const databaseModule = require.resolve('../server/db.cjs');
require.cache[databaseModule] = { id: databaseModule, filename: databaseModule, loaded: true, exports: { query } };
const { createApp } = require('../server/app.cjs');
const server = http.createServer(createApp);

const fixtureUser = (id, role, isActive = true) => ({
  id,
  role,
  isActive,
  name: `Private fixture ${id}`,
  email: `${id}@example.test`,
  phone: 'fixture-private-phone',
  password_hash: 'fixture-private-password-hash'
});

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = async () => {
    const before = Date.now();
    const callsBefore = queries.length;
    const response = await fetch(`${origin}/api/public/registration-stats`, { headers: { accept: 'application/json' } });
    const body = await response.json();
    if (queryAssertion) throw queryAssertion;
    assert.equal(queries.length - callsBefore, 1, 'An anonymous read must use a single aggregate query.');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('content-type'), /^application\/json\b/);
    assert.equal(response.headers.get('set-cookie'), null, 'Reading public statistics must not create a session.');
    return { status: response.status, body, before, after: Date.now() };
  };

  const expectCount = async (expected, message) => {
    const result = await request();
    assert.equal(result.status, 200, message);
    assert.deepEqual(Object.keys(result.body), ['stats']);
    assert.deepEqual(Object.keys(result.body.stats).sort(), ['registeredUsers', 'updatedAt']);
    assert.equal(result.body.stats.registeredUsers, expected, message);
    assert.equal(typeof result.body.stats.registeredUsers, 'number');
    assert.equal(Number.isSafeInteger(result.body.stats.registeredUsers), true);
    const timestamp = Date.parse(result.body.stats.updatedAt);
    assert.equal(Number.isFinite(timestamp), true, 'The calculation time must be an ISO timestamp.');
    assert.equal(new Date(timestamp).toISOString(), result.body.stats.updatedAt);
    assert.ok(timestamp >= result.before && timestamp <= result.after, 'Each response must identify the current calculation time.');
    const serialized = JSON.stringify(result.body);
    for (const user of users) {
      for (const field of ['id', 'name', 'email', 'phone', 'password_hash']) {
        assert.equal(serialized.includes(user[field]), false, `The aggregate must not expose ${field}.`);
      }
    }
    return result;
  };

  const expectUnavailable = async (message, forbiddenValue = '') => {
    const result = await request();
    assert.equal(result.status, 503, message);
    assert.deepEqual(Object.keys(result.body), ['error'], 'Unavailable statistics must not contain a fabricated count.');
    assert.equal(typeof result.body.error, 'string');
    assert.ok(result.body.error.length > 0);
    if (forbiddenValue) assert.equal(JSON.stringify(result.body).includes(forbiddenValue), false, 'Database details must remain private.');
  };

  try {
    await expectCount(0, 'An empty database must return a real zero without authentication.');

    users = [fixtureUser('staff-admin', 'admin'), fixtureUser('staff-editor', 'editor')];
    await expectCount(0, 'Staff accounts must not contribute to public registrations.');

    users.push(...portalRoles.map((role) => fixtureUser(`active-${role}`, role)));
    users.push(...portalRoles.map((role) => fixtureUser(`inactive-${role}`, role, false)));
    await expectCount(portalRoles.length, 'Every active portal role must count once; inactive accounts must be excluded.');

    users.find((user) => user.id === 'active-applicant').role = 'client';
    await expectCount(portalRoles.length, 'Approving an applicant as a client must not double-count the account.');

    users.push(fixtureUser('new-registration', 'applicant'));
    await expectCount(portalRoles.length + 1, 'A new active registration must immediately increase the count.');
    users.find((user) => user.id === 'new-registration').isActive = false;
    await expectCount(portalRoles.length, 'Deactivating an account must immediately decrease the count.');
    users.find((user) => user.id === 'new-registration').isActive = true;
    await expectCount(portalRoles.length + 1, 'Reactivating an account must immediately restore the count.');
    users = users.filter((user) => user.id !== 'new-registration');
    await expectCount(portalRoles.length, 'Deleting an active account must immediately decrease the count.');

    users = Array.from({ length: 402 }, (_, index) => fixtureUser(`large-fixture-${index}`, portalRoles[index % portalRoles.length]));
    users.push(fixtureUser('large-staff-admin', 'admin'), fixtureUser('large-inactive-client', 'client', false));
    await expectCount(402, 'The aggregate must cover accounts beyond the 300-row administration limit.');

    rowsOverride = [{ count: '402' }];
    await expectCount(402, 'A numeric count returned as a database string must be normalized.');
    rowsOverride = [{ count: '0' }];
    await expectCount(0, 'A zero returned as a database string must remain valid.');
    rowsOverride = null;

    const privateDatabaseDetail = 'synthetic-private-database-error-fixture';
    databaseFailure = new Error(privateDatabaseDetail);
    await expectUnavailable('A database failure must return unavailable statistics, never a fallback zero.', privateDatabaseDetail);
    databaseFailure = null;
    await expectCount(402, 'A successful read must recover after a database failure.');

    const invalidCounts = [
      undefined, null, '', '   ', -1, '-1', 1.5, '1.5', NaN, 'NaN', Infinity, 'Infinity',
      Number.MAX_SAFE_INTEGER + 1, String(Number.MAX_SAFE_INTEGER + 1), {}, [], true, false
    ];
    for (const count of invalidCounts) {
      rowsOverride = [{ count }];
      await expectUnavailable(`Invalid database count ${String(count)} must be unavailable instead of a fabricated number.`);
    }
    rowsOverride = [];
    await expectUnavailable('A missing aggregate row must be unavailable instead of a fabricated zero.');
    rowsOverride = [{}];
    await expectUnavailable('A missing aggregate field must be unavailable instead of a fabricated zero.');
    rowsOverride = null;
    await expectCount(402, 'A successful read must recover after an invalid database result.');

    console.log('Registration statistics validation passed with an isolated in-memory database.');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

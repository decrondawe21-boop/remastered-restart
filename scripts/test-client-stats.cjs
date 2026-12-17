const assert = require('node:assert/strict');
const http = require('node:http');

process.env.AUTH_SECRET = 'client-stats-isolated-test-secret';

const expectedSql = 'SELECT COUNT(DISTINCT id) AS count FROM clients';
const queries = [];
let clients = [];
let rowsOverride = null;
let databaseFailure = null;
let queryAssertion = null;
let unavailableBody;

async function query(sql, parameters = []) {
  queries.push({ sql, parameters });
  try {
    assert.equal(sql, expectedSql, 'Public client statistics must count distinct client-card IDs without filters, joins, or a limit.');
    assert.deepEqual(parameters, [], 'Counting client cards must not depend on account roles or other parameters.');
  } catch (error) {
    queryAssertion = error;
    throw error;
  }
  if (databaseFailure) throw databaseFailure;
  if (rowsOverride !== null) return rowsOverride;
  return [{ count: new Set(clients.map((client) => client.id)).size }];
}

const databaseModule = require.resolve('../server/db.cjs');
require.cache[databaseModule] = { id: databaseModule, filename: databaseModule, loaded: true, exports: { query } };
const { createApp } = require('../server/app.cjs');
const server = http.createServer(createApp);

const fixtureClient = (id) => ({
  id,
  name: `Private client fixture ${id}`,
  phone: `fixture-private-phone-${id}`,
  address: `fixture-private-address-${id}`
});

const unrelatedRecords = {
  users: [
    { id: 'private-admin-user', role: 'admin', email: 'private-admin@example.test' },
    { id: 'private-portal-user', role: 'applicant', email: 'private-portal@example.test' },
    { id: 'private-volunteer-user', role: 'volunteer', email: 'private-volunteer@example.test' }
  ],
  documents: [{ id: 'private-document', client_id: 1003, title: 'Private client document' }]
};

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = async () => {
    const before = Date.now();
    const callsBefore = queries.length;
    const response = await fetch(`${origin}/api/public/client-stats`, { headers: { accept: 'application/json' } });
    const body = await response.json();
    if (queryAssertion) throw queryAssertion;
    assert.equal(queries.length - callsBefore, 1, 'An anonymous read must use exactly one client aggregate query.');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('content-type'), /^application\/json\b/);
    assert.equal(response.headers.get('set-cookie'), null, 'Reading public statistics must not create a session.');
    return { status: response.status, body, before, after: Date.now() };
  };

  const expectCount = async (expected, message) => {
    const result = await request();
    assert.equal(result.status, 200, message);
    assert.deepEqual(Object.keys(result.body), ['stats']);
    assert.deepEqual(Object.keys(result.body.stats).sort(), ['registeredClients', 'updatedAt']);
    assert.equal(result.body.stats.registeredClients, expected, message);
    assert.equal(typeof result.body.stats.registeredClients, 'number');
    assert.equal(Number.isSafeInteger(result.body.stats.registeredClients), true);
    const timestamp = Date.parse(result.body.stats.updatedAt);
    assert.equal(Number.isFinite(timestamp), true, 'The calculation time must be an ISO timestamp.');
    assert.equal(new Date(timestamp).toISOString(), result.body.stats.updatedAt);
    assert.ok(timestamp >= result.before && timestamp <= result.after, 'Each response must identify the current calculation time.');
    const serialized = JSON.stringify(result.body);
    for (const client of clients) {
      for (const field of ['name', 'phone', 'address', 'email']) {
        if (typeof client[field] === 'string') {
          assert.equal(serialized.includes(client[field]), false, `The aggregate must not expose client ${field}.`);
        }
      }
    }
    for (const record of [...unrelatedRecords.users, ...unrelatedRecords.documents]) {
      for (const value of Object.values(record)) {
        if (typeof value === 'string' && value.startsWith('private-')) {
          assert.equal(serialized.includes(value), false, 'The aggregate must not expose unrelated account or document records.');
        }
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
    if (unavailableBody === undefined) unavailableBody = result.body;
    assert.deepEqual(result.body, unavailableBody, 'Every unavailable result must return the same generic error.');
    if (forbiddenValue) assert.equal(JSON.stringify(result.body).includes(forbiddenValue), false, 'Database details must remain private.');
  };

  try {
    await expectCount(0, 'An empty client table must return a real zero without authentication.');

    const sparseIds = [1003, 1011, 1027, 1053, 1081, 1109, 1151, 1201, 1259, 1303, 1373, 1451, 1523, 1601, 1723];
    clients = sparseIds.map(fixtureClient);
    assert.equal(clients.every((client) => !('user_id' in client) && !('email' in client) && !('operational_id' in client)), true);
    await expectCount(15, 'All 15 administration client cards must count even without a web account, email, or operational ID.');
    assert.notEqual(Math.max(...sparseIds), 15, 'Sparse IDs must distinguish the client count from the maximum ID.');

    unrelatedRecords.users.push({ id: 'private-new-donor', role: 'donor', email: 'private-new-donor@example.test' });
    unrelatedRecords.documents.push({ id: 'private-second-document', client_id: 1003, title: 'Private second document' });
    await expectCount(15, 'Adding web users of another role or client documents must not change the number of client cards.');

    clients.push(fixtureClient(1901));
    await expectCount(16, 'Creating a client card must immediately increase the count.');
    clients = clients.filter((client) => client.id !== 1901);
    await expectCount(15, 'Deleting a client card must immediately decrease the count despite gaps in IDs.');

    clients.push({ ...clients[0] });
    await expectCount(15, 'The aggregate must count a client ID only once.');
    clients.pop();

    rowsOverride = [{ count: '15' }];
    await expectCount(15, 'A numeric count returned as a MySQL string must be normalized.');
    rowsOverride = [{ count: '0' }];
    await expectCount(0, 'A zero returned as a MySQL string must remain valid.');
    rowsOverride = null;

    const privateDatabaseDetail = 'synthetic-private-client-database-error';
    databaseFailure = new Error(privateDatabaseDetail);
    await expectUnavailable('A database failure must return unavailable statistics instead of a fallback zero.', privateDatabaseDetail);
    databaseFailure = null;
    await expectCount(15, 'A successful client read must recover after a database failure.');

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
    await expectCount(15, 'A successful client read must recover after an invalid database result.');

    clients = [];
    await expectCount(0, 'Deleting every client card must return a real zero even when web users and documents remain.');

    console.log('Client statistics validation passed with an isolated in-memory database.');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

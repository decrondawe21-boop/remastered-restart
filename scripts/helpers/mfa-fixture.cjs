/* Local MariaDB MFA test harness. Explicitly refuses production destinations.
 * No dotenv loader is imported. Every test-owned user is removed on cleanup.
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

function installMfaFixture() {
  assert.equal(process.env.ALLOW_MFA_LOCAL_DB_TESTS, '1', 'Opt in with ALLOW_MFA_LOCAL_DB_TESTS=1.');
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST), 'MFA tests require an explicit loopback DB host.');
  assert.equal(process.env.DB_PORT, '43306', 'MFA tests require the isolated local MariaDB port 43306.');
  assert.match(process.env.DB_NAME || '', /^mfa_local_[a-zA-Z\d_]+$/, 'MFA tests require an mfa_local_* database.');
  assert.ok(process.env.DB_USER, 'An explicit local database user is required.');
  const environment = { ...process.env };
  const originalNow = Date.now;
  let clock = Math.floor(originalNow() / 30000) * 30000 + 5000;
  Date.now = () => clock;
  process.env.AUTH_SECRET = 'mfa-isolated-local-test-auth-secret-only';
  process.env.MFA_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
  process.env.NODE_ENV = 'test';
  process.env.COOKIE_SECURE = '0';
  process.env.GOOGLE_OAUTH_CLIENT_ID = 'mfa-fixture-google-client';
  process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'mfa-fixture-google-secret';
  for (const key of ['APP_BASE_URL', 'PUBLIC_BASE_URL', 'GOOGLE_OAUTH_REDIRECT_URI', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) delete process.env[key];

  const pool = mysql.createPool({
    host: process.env.DB_HOST, port: 43306, database: process.env.DB_NAME,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD || '',
    charset: 'utf8mb4', timezone: 'Z', connectionLimit: 8, multipleStatements: true
  });
  const failures = [];
  const ownedUsers = [];
  const password = 'Only-local-MFA-fixture-2026!';
  const { hashPassword } = require('../../server/security.cjs');

  async function execute(connection, method, sql, values) {
    try {
      // Align SQL's UTC_TIMESTAMP with the test's process clock, so expirations
      // and TOTP windows can be exercised without sleeping or changing the host.
      await connection.query("SET time_zone = '+00:00'");
      await connection.query(`SET timestamp = ${clock / 1000}`);
      return await connection[method](sql, values);
    } catch (error) {
      failures.push({ code: error.code, message: error.message });
      throw error;
    }
  }
  async function query(sql, values = []) {
    const connection = await pool.getConnection();
    try { return (await execute(connection, 'execute', sql, values))[0]; }
    finally { connection.release(); }
  }
  const wrappedPool = {
    async getConnection() {
      const connection = await pool.getConnection();
      return {
        execute: (sql, values = []) => execute(connection, 'execute', sql, values),
        query: (sql, values = []) => execute(connection, 'query', sql, values),
        beginTransaction: () => connection.beginTransaction(), commit: () => connection.commit(),
        rollback: () => connection.rollback(), release: () => connection.release()
      };
    }
  };
  const databaseModule = require.resolve('../../server/db.cjs');
  const previousDbModule = require.cache[databaseModule];
  require.cache[databaseModule] = { id: databaseModule, filename: databaseModule, loaded: true, exports: { query, getPool: () => wrappedPool } };

  const fixture = {
    password,
    googleUser: null,
    now: () => clock,
    advance(milliseconds) { assert.ok(Number.isSafeInteger(milliseconds) && milliseconds > 0); clock += milliseconds; },
    async bootstrap() {
      const schema = fs.readFileSync(path.resolve(__dirname, '../../db/schema.sql'), 'utf8');
      for (const table of ['users', 'password_resets']) {
        const statement = schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\([\\s\\S]*?;`));
        assert.ok(statement, `Missing bootstrap schema for ${table}`);
        await pool.query(statement[0]);
      }
      await pool.query(fs.readFileSync(path.resolve(__dirname, '../../db/mfa.sql'), 'utf8'));
      const [sqlClock] = await query('SELECT UNIX_TIMESTAMP(UTC_TIMESTAMP(3)) AS seconds');
      assert.ok(Math.abs(Number(sqlClock.seconds) * 1000 - clock) < 2, 'MariaDB test timestamp must match the TOTP clock.');
    },
    async addUser(role = 'admin') {
      const id = crypto.randomUUID();
      const user = { id, role, name: `MFA fixture ${role}`, email: `mfa-${id}@example.test`, phone: '', is_active: 1, created_at: new Date(clock).toISOString() };
      await query('INSERT INTO users (id, role, name, email, phone, password_hash, password_algo, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
        [id, role, user.name, user.email, '', hashPassword(password), 'scrypt']);
      ownedUsers.push(id);
      return user;
    },
    assertNoDatabaseErrors() {
      if (failures.length) throw new Error(`Unexpected local test database error: ${failures[0].code}: ${failures[0].message}`);
    },
    async assertSecretsProtected(userId, secret, codes) {
      const rows = await query('SELECT secret_encrypted, recovery_codes, pending_secret_encrypted FROM user_mfa WHERE user_id = ?', [userId]);
      assert.equal(rows.length, 1);
      assert.match(rows[0].secret_encrypted, /^v1\./);
      assert.equal(rows[0].pending_secret_encrypted, null);
      assert.ok(!JSON.stringify(rows[0]).includes(secret), 'The TOTP secret is encrypted at rest.');
      const hashes = JSON.parse(rows[0].recovery_codes);
      assert.equal(hashes.length, codes.length);
      assert.ok(hashes.every((hash) => /^[a-f\d]{64}$/.test(hash)), 'Recovery codes are hashed at rest.');
      for (const code of codes) assert.ok(!JSON.stringify(rows[0]).includes(code), 'Plain recovery codes are not stored.');
    },
    async restore() {
      try { for (const id of ownedUsers) await pool.execute('DELETE FROM users WHERE id = ?', [id]); }
      finally {
        await pool.end();
        Date.now = originalNow;
        if (previousDbModule) require.cache[databaseModule] = previousDbModule;
        else delete require.cache[databaseModule];
        for (const key of Object.keys(process.env)) if (!(key in environment)) delete process.env[key];
        Object.assign(process.env, environment);
      }
    }
  };

  const oauthModule = require.resolve('google-auth-library');
  const previousOAuthModule = require.cache[oauthModule];
  require.cache[oauthModule] = {
    id: oauthModule, filename: oauthModule, loaded: true, exports: {
      OAuth2Client: class {
        generateAuthUrl(options) { return `https://identity-provider.example.test/authorize?state=${encodeURIComponent(options.state)}`; }
        async getToken() { return { tokens: { id_token: 'fixture-token' } }; }
        async verifyIdToken() {
          assert.ok(fixture.googleUser, 'A fixture Google identity must be selected.');
          return { getPayload: () => ({ email: fixture.googleUser.email, email_verified: true, name: fixture.googleUser.name }) };
        }
      }
    }
  };
  const restore = fixture.restore;
  fixture.restore = async () => {
    try { await restore(); }
    finally {
      if (previousOAuthModule) require.cache[oauthModule] = previousOAuthModule;
      else delete require.cache[oauthModule];
    }
  };
  return fixture;
}

module.exports = { installMfaFixture };

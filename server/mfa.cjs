const crypto = require('node:crypto');
const OTPAuth = require('otpauth');
const { getPool, query } = require('./db.cjs');
const { buildCookie, getAuthSecret, parseCookies, readSessionToken, sessionCookieName } = require('./security.cjs');

const challengeCookieName = 'restart_mfa';
const challengeLifetime = 10 * 60;
const maximumFailures = 5;
const requiredRoles = new Set(['admin', 'editor']);

class MfaError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function encryptionKey() {
  const configured = String(process.env.MFA_ENCRYPTION_KEY || '').trim();
  if (configured) {
    const key = /^[a-f\d]{64}$/i.test(configured) ? Buffer.from(configured, 'hex') : Buffer.from(configured, 'base64');
    if (key.length !== 32) throw new Error('Invalid MFA encryption configuration.');
    return key;
  }
  // Domain-separated fallback keeps existing installations deployable. Changing
  // AUTH_SECRET also changes this key, so retain it or configure a stable key.
  return Buffer.from(crypto.hkdfSync('sha256', getAuthSecret(), 'restart-mfa-v1', 'totp-secret-at-rest', 32));
}

function encryptSecret(secret, userId) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(userId));
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

function decryptSecret(value, userId) {
  const [version, iv, tag, encrypted] = String(value || '').split('.');
  if (version !== 'v1' || !iv || !tag || !encrypted) throw new Error('Invalid encrypted MFA secret.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8');
}

function totpFor(secret, email) {
  return new OTPAuth.TOTP({ issuer: 'REST||ART Integrace', label: email, algorithm: 'SHA1', digits: 6, period: 30, secret });
}

function recoveryHash(userId, code) {
  return sha256(`${userId}\0${code.replace(/[\s-]/g, '').toUpperCase()}`);
}

function newRecoveryCodes(userId) {
  const codes = Array.from({ length: 10 }, () => crypto.randomBytes(12).toString('hex').toUpperCase().match(/.{6}/g).join('-'));
  return { codes, hashes: codes.map((code) => recoveryHash(userId, code)) };
}

function recoveryHashes(state) {
  const hashes = JSON.parse(state.recovery_codes || '[]');
  if (!Array.isArray(hashes) || hashes.some((value) => typeof value !== 'string' || !/^[a-f\d]{64}$/.test(value))) {
    throw new Error('Invalid MFA recovery state.');
  }
  return hashes;
}

async function stateFor(userId) {
  const rows = await query('SELECT *, CAST(pending_expires_at AS CHAR) AS pending_expires_at, CAST(locked_until AS CHAR) AS locked_until FROM user_mfa WHERE user_id = ? LIMIT 1', [userId]);
  return rows[0] || { user_id: userId, session_version: 0, last_counter: -1, failed_attempts: 0 };
}

function sessionMatches(user, payload, state) {
  if (!payload || payload.id !== user.id || Number(payload.sv || 0) !== Number(state.session_version)) return false;
  if (state.secret_encrypted) return payload.mfa === true;
  return !requiredRoles.has(user.role);
}

async function sessionAllowed(user, payload) {
  return sessionMatches(user, payload, await stateFor(user.id));
}

function clearChallengeCookie() {
  return buildCookie(challengeCookieName, '', 0);
}

function challengeCookie(token) {
  return buildCookie(challengeCookieName, token, challengeLifetime);
}

async function beginPrimaryAuthentication(user) {
  const state = await stateFor(user.id);
  const authAt = Math.floor(Date.now() / 1000);
  if (!requiredRoles.has(user.role) && !state.secret_encrypted) {
    return { authentication: { version: Number(state.session_version), mfa: false, authAt } };
  }
  const token = crypto.randomBytes(32).toString('base64url');
  await query('DELETE FROM auth_mfa_challenges WHERE expires_at <= UTC_TIMESTAMP(3)');
  await query(
    `INSERT INTO auth_mfa_challenges (token_hash, user_id, session_version, primary_verified_at, expires_at)
     VALUES (?, ?, ?, UTC_TIMESTAMP(3), DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE))`,
    [sha256(token), user.id, Number(state.session_version)]
  );
  return { challengeToken: token, mfa: { required: true, enrollmentRequired: !state.secret_encrypted } };
}

async function contextFor(request) {
  const cookies = parseCookies(request.headers.cookie || '');
  const challengeToken = cookies[challengeCookieName];
  if (challengeToken && /^[A-Za-z\d_-]{43}$/.test(challengeToken)) {
    const rows = await query(
      `SELECT challenges.user_id, challenges.session_version, CAST(challenges.primary_verified_at AS CHAR) AS primary_verified_at,
              users.id, users.role, users.name, users.email, users.phone, users.is_active, users.created_at
       FROM auth_mfa_challenges challenges JOIN users ON users.id = challenges.user_id
       WHERE challenges.token_hash = ? AND challenges.expires_at > UTC_TIMESTAMP(3) AND users.is_active = 1 LIMIT 1`,
      [sha256(challengeToken)]
    );
    if (rows[0]) {
      const user = rows[0];
      const state = await stateFor(user.id);
      if (Number(user.session_version) === Number(state.session_version)) {
        return { user, state, pending: true, challengeHash: sha256(challengeToken), primaryAt: dateMilliseconds(user.primary_verified_at) };
      }
    }
  }
  const payload = readSessionToken(cookies[sessionCookieName]);
  if (!payload) return null;
  const rows = await query('SELECT id, role, name, email, phone, is_active, created_at FROM users WHERE id = ? AND is_active = 1 LIMIT 1', [payload.id]);
  if (!rows[0]) return null;
  const user = rows[0];
  const state = await stateFor(user.id);
  if (!sessionMatches(user, payload, state)) return null;
  return { user, state, pending: false, payload, primaryAt: Number(payload.authAt || 0) * 1000 };
}

function dateMilliseconds(value) {
  if (value instanceof Date) return value.getTime();
  return Date.parse(`${String(value).replace(' ', 'T').replace(/Z$/, '')}Z`);
}

function requireContext(context) {
  if (!context) throw new MfaError(401, 'Přihlaste se znovu a pokračujte v nastavení zabezpečení.');
  return context;
}

function requireFreshPrimary(context) {
  const age = Date.now() - context.primaryAt;
  if (!Number.isFinite(age) || age < -30000 || age > challengeLifetime * 1000) {
    throw new MfaError(401, 'Pro nastavení zabezpečení se nejprve znovu přihlaste.');
  }
}

function assertSameOrigin(request) {
  if (request.headers['sec-fetch-site'] === 'cross-site') throw new MfaError(403, 'Požadavek musí pocházet z tohoto webu.');
  const protocol = String(request.headers['x-forwarded-proto'] || (process.env.NODE_ENV === 'production' ? 'https' : 'http')).split(',')[0].trim();
  const host = String(request.headers['x-forwarded-host'] || request.headers.host || '').split(',')[0].trim();
  const expected = String(process.env.APP_BASE_URL || process.env.PUBLIC_BASE_URL || `${protocol}://${host}`);
  const supplied = request.headers.origin || request.headers.referer;
  try {
    if (!supplied || new URL(supplied).origin !== new URL(expected).origin) throw new Error('Origin mismatch.');
  } catch {
    throw new MfaError(403, 'Požadavek musí pocházet z tohoto webu.');
  }
}

async function lockedState(userId, operation) {
  const connection = await getPool().getConnection();
  let committed = false;
  try {
    await connection.beginTransaction();
    await connection.execute('INSERT IGNORE INTO user_mfa (user_id) VALUES (?)', [userId]);
    const [rows] = await connection.execute('SELECT *, CAST(pending_expires_at AS CHAR) AS pending_expires_at, CAST(locked_until AS CHAR) AS locked_until FROM user_mfa WHERE user_id = ? FOR UPDATE', [userId]);
    const result = await operation(connection, rows[0]);
    await connection.commit();
    committed = true;
    // Failed attempts must commit their counter before the HTTP error is raised.
    if (result?.failure) throw new MfaError(result.failure.status, result.failure.message);
    return result;
  } catch (error) {
    if (!committed) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function assertLockedContext(connection, context, state) {
  const [users] = await connection.execute('SELECT id, role, name, email, phone, is_active, created_at FROM users WHERE id = ? AND is_active = 1 LIMIT 1', [context.user.id]);
  if (!users[0]) throw new MfaError(401, 'Účet není aktivní. Přihlaste se znovu.');
  context.user = users[0];
  if (context.pending) {
    const [challenges] = await connection.execute(
      'SELECT token_hash FROM auth_mfa_challenges WHERE token_hash = ? AND user_id = ? AND session_version = ? AND expires_at > UTC_TIMESTAMP(3) FOR UPDATE',
      [context.challengeHash, context.user.id, Number(state.session_version)]
    );
    if (!challenges[0]) throw new MfaError(401, 'Ověření vypršelo. Přihlaste se znovu.');
  } else if (!sessionMatches(context.user, context.payload, state)) {
    throw new MfaError(401, 'Přihlášení už není platné. Přihlaste se znovu.');
  }
}

function assertNotLocked(state) {
  if (state.locked_until && dateMilliseconds(state.locked_until) > Date.now()) {
    throw new MfaError(429, 'Příliš mnoho chybných kódů. Zkuste to znovu za 15 minut.');
  }
}

async function failedCode(connection, state) {
  const oldFailures = state.locked_until && dateMilliseconds(state.locked_until) <= Date.now() ? 0 : Number(state.failed_attempts || 0);
  const failures = oldFailures + 1;
  await connection.execute(
    'UPDATE user_mfa SET failed_attempts = ?, locked_until = CASE WHEN ? >= 5 THEN DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 15 MINUTE) ELSE NULL END WHERE user_id = ?',
    [failures, failures, state.user_id]
  );
  return { failure: { status: failures >= maximumFailures ? 429 : 400, message: failures >= maximumFailures ? 'Příliš mnoho chybných kódů. Zkuste to znovu za 15 minut.' : 'Kód není platný nebo už byl použit. Zkuste nový kód nebo záložní kód.' } };
}

function matchCode(state, code, encryptedSecret, allowRecovery) {
  const token = String(code || '').trim();
  if (/^\d{6}$/.test(token)) {
    const timestamp = Date.now();
    const delta = totpFor(decryptSecret(encryptedSecret, state.user_id), '').validate({ token, timestamp, window: 1 });
    const counter = Math.floor(timestamp / 30000) + Number(delta);
    if (delta !== null && counter > Number(state.last_counter)) return { counter };
  } else if (allowRecovery && /^[A-F\d]{24}$/i.test(token.replace(/[\s-]/g, ''))) {
    const hashes = recoveryHashes(state);
    const candidate = Buffer.from(recoveryHash(state.user_id, token));
    const index = hashes.findIndex((hash) => crypto.timingSafeEqual(Buffer.from(hash), candidate));
    if (index !== -1) return { recoveryHashes: hashes.filter((_, position) => position !== index) };
  }
  return null;
}

async function persistMatch(connection, state, match) {
  await connection.execute(
    'UPDATE user_mfa SET last_counter = ?, recovery_codes = ?, failed_attempts = 0, locked_until = NULL WHERE user_id = ?',
    [match.counter === undefined ? Number(state.last_counter) : match.counter, JSON.stringify(match.recoveryHashes || recoveryHashes(state)), state.user_id]
  );
}

function authenticationFor(state, context, mfa = true) {
  return { version: Number(state.session_version), mfa, authAt: Math.floor(context.primaryAt / 1000) };
}

async function status(request) {
  const context = requireContext(await contextFor(request));
  const enabled = Boolean(context.state.secret_encrypted);
  const required = requiredRoles.has(context.user.role);
  return { enabled, required, pending: context.pending, enrollmentRequired: required && !enabled, recoveryCodesRemaining: recoveryHashes(context.state).length };
}

async function pending(request) {
  const context = await contextFor(request);
  return context?.pending ? { required: true, enrollmentRequired: !context.state.secret_encrypted } : null;
}

async function setup(request) {
  assertSameOrigin(request);
  const context = requireContext(await contextFor(request));
  requireFreshPrimary(context);
  return lockedState(context.user.id, async (connection, state) => {
    await assertLockedContext(connection, context, state);
    assertNotLocked(state);
    if (state.secret_encrypted) throw new MfaError(409, 'Dvoufázové ověření už je zapnuté.');
    let secret;
    if (state.pending_secret_encrypted && dateMilliseconds(state.pending_expires_at) > Date.now()) {
      secret = decryptSecret(state.pending_secret_encrypted, context.user.id);
    } else {
      secret = new OTPAuth.Secret({ size: 20 }).base32;
      await connection.execute(
        'UPDATE user_mfa SET pending_secret_encrypted = ?, pending_expires_at = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE) WHERE user_id = ?',
        [encryptSecret(secret, context.user.id), context.user.id]
      );
    }
    return { secret, otpauthUri: totpFor(secret, context.user.email).toString() };
  });
}

async function enable(request, code) {
  assertSameOrigin(request);
  const context = requireContext(await contextFor(request));
  requireFreshPrimary(context);
  return lockedState(context.user.id, async (connection, state) => {
    await assertLockedContext(connection, context, state);
    assertNotLocked(state);
    if (state.secret_encrypted) throw new MfaError(409, 'Dvoufázové ověření už je zapnuté.');
    if (!state.pending_secret_encrypted || dateMilliseconds(state.pending_expires_at) <= Date.now()) throw new MfaError(400, 'Nastavení vypršelo. Načtěte nový QR kód.');
    const match = matchCode(state, code, state.pending_secret_encrypted, false);
    if (!match) return failedCode(connection, state);
    const recovery = newRecoveryCodes(state.user_id);
    const version = Number(state.session_version) + 1;
    await connection.execute(
      `UPDATE user_mfa SET secret_encrypted = pending_secret_encrypted, pending_secret_encrypted = NULL,
       pending_expires_at = NULL, enabled_at = UTC_TIMESTAMP(3), recovery_codes = ?, session_version = ?,
       last_counter = ?, failed_attempts = 0, locked_until = NULL WHERE user_id = ?`,
      [JSON.stringify(recovery.hashes), version, match.counter, state.user_id]
    );
    await connection.execute('DELETE FROM auth_mfa_challenges WHERE user_id = ?', [state.user_id]);
    return { user: context.user, recoveryCodes: recovery.codes, authentication: authenticationFor({ session_version: version }, context) };
  });
}

async function verify(request, code) {
  assertSameOrigin(request);
  const context = requireContext(await contextFor(request));
  if (!context.pending) throw new MfaError(400, 'Nejprve zahajte přihlášení.');
  return lockedState(context.user.id, async (connection, state) => {
    await assertLockedContext(connection, context, state);
    assertNotLocked(state);
    if (!state.secret_encrypted) throw new MfaError(400, 'Nejprve dokončete nastavení ověřovací aplikace.');
    const match = matchCode(state, code, state.secret_encrypted, true);
    if (!match) return failedCode(connection, state);
    await persistMatch(connection, state, match);
    await connection.execute('DELETE FROM auth_mfa_challenges WHERE token_hash = ?', [context.challengeHash]);
    return { user: context.user, authentication: authenticationFor(state, context) };
  });
}

async function changeProtection(request, code, disable) {
  assertSameOrigin(request);
  const context = requireContext(await contextFor(request));
  if (context.pending) throw new MfaError(403, 'Nejprve dokončete přihlášení.');
  return lockedState(context.user.id, async (connection, state) => {
    await assertLockedContext(connection, context, state);
    assertNotLocked(state);
    if (!state.secret_encrypted) throw new MfaError(400, 'Dvoufázové ověření není zapnuté.');
    if (disable && requiredRoles.has(context.user.role)) throw new MfaError(403, 'Pro správce a redaktory je dvoufázové ověření povinné.');
    const match = matchCode(state, code, state.secret_encrypted, true);
    if (!match) return failedCode(connection, state);
    if (disable) {
      const version = Number(state.session_version) + 1;
      await connection.execute(
        `UPDATE user_mfa SET secret_encrypted = NULL, pending_secret_encrypted = NULL, pending_expires_at = NULL,
         enabled_at = NULL, recovery_codes = NULL, session_version = ?, last_counter = -1, failed_attempts = 0,
         locked_until = NULL WHERE user_id = ?`, [version, state.user_id]
      );
      await connection.execute('DELETE FROM auth_mfa_challenges WHERE user_id = ?', [state.user_id]);
      return { user: context.user, authentication: authenticationFor({ session_version: version }, context, false) };
    }
    const recovery = newRecoveryCodes(state.user_id);
    await persistMatch(connection, state, { ...match, recoveryHashes: recovery.hashes });
    return { user: context.user, recoveryCodes: recovery.codes };
  });
}

async function cancel(request) {
  assertSameOrigin(request);
  const cookies = parseCookies(request.headers.cookie || '');
  if (cookies[challengeCookieName]) await query('DELETE FROM auth_mfa_challenges WHERE token_hash = ?', [sha256(cookies[challengeCookieName])]);
}

async function revokeSessions(userId) {
  await lockedState(userId, async (connection, state) => {
    await connection.execute('UPDATE user_mfa SET session_version = session_version + 1 WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM auth_mfa_challenges WHERE user_id = ?', [userId]);
  });
}

function safe(operation) {
  return async (...args) => {
    try { return await operation(...args); }
    catch (error) {
      if (error instanceof MfaError) throw error;
      throw new MfaError(503, 'Zabezpečené přihlášení je dočasně nedostupné. Zkuste to znovu.');
    }
  };
}

module.exports = {
  MfaError, challengeCookieName, challengeCookie, clearChallengeCookie,
  sessionAllowed: safe(sessionAllowed), beginPrimaryAuthentication: safe(beginPrimaryAuthentication),
  pending: safe(pending), status: safe(status), setup: safe(setup), enable: safe(enable), verify: safe(verify),
  disable: safe((request, code) => changeProtection(request, code, true)),
  rotateRecoveryCodes: safe((request, code) => changeProtection(request, code, false)),
  cancel: safe(cancel), revokeSessions: safe(revokeSessions)
};

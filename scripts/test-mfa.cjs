/* Isolated MFA integration checks. Only an explicitly opted-in localhost
 * MariaDB mfa_local_* fixture is mutated. No .env or identity-provider requests.
 */
const assert = require('node:assert/strict');
const http = require('node:http');
const OTPAuth = require('otpauth');
const { installMfaFixture } = require('./helpers/mfa-fixture.cjs');

const fixture = installMfaFixture();
const { createApp } = require('../server/app.cjs');
const { createSessionToken, sessionCookie, sessionCookieName } = require('../server/security.cjs');
const server = http.createServer(createApp);

function totp(secret, timestamp = fixture.now()) {
  return new OTPAuth.TOTP({ issuer: 'REST||ART Integrace', label: 'fixture@example.test', algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secret) }).generate({ timestamp });
}

async function main() {
  const priorVercelEnvironment = process.env.VERCEL_ENV;
  try {
    process.env.VERCEL_ENV = 'production';
    assert.match(sessionCookie('local-cookie-test'), /; Secure(?:;|$)/, 'Production Vercel sessions must always use Secure cookies.');
  } finally {
    if (priorVercelEnvironment === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = priorVercelEnvironment;
  }
  await fixture.bootstrap();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  function client(cookie = '') {
    const jar = new Map(cookie ? cookie.split('; ').map((part) => part.split(/=(.*)/s).slice(0, 2)) : []);
    return {
      jar,
      async request(path, options = {}) {
        const { method = 'GET', body, headers = {} } = options;
        const response = await fetch(`${origin}${path}`, {
          method, redirect: 'manual', headers: {
            accept: 'application/json', 'content-type': 'application/json', origin,
            cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '), ...headers
          }, ...(body === undefined ? {} : { body: JSON.stringify(body) })
        });
        const setCookies = response.headers.getSetCookie();
        for (const cookieLine of setCookies) {
          const [name, value] = cookieLine.split(';')[0].split(/=(.*)/s);
          if (!value || /Max-Age=0(?:;|$)/i.test(cookieLine)) jar.delete(name);
          else jar.set(name, value);
        }
        const text = await response.text();
        let json = null;
        if (text) { try { json = JSON.parse(text); } catch {} }
        fixture.assertNoDatabaseErrors();
        return { status: response.status, body: json, headers: response.headers, setCookies, text };
      },
      post(path, body = {}, headers = {}) { return this.request(path, { method: 'POST', body, headers }); },
      login(user, password = fixture.password) { return this.post('/api/auth/login', { email: user.email, password, role: user.role }); }
    };
  }
  const expectStatus = (result, status, label) => assert.equal(result.status, status, `${label}: ${result.status} ${JSON.stringify(result.body)}`);
  const noAccess = async (browser, label) => {
    const me = await browser.request('/api/auth/me');
    expectStatus(me, 200, `${label}: session check`);
    assert.equal(me.body.user, null, `${label}: no full identity before MFA`);
    const admin = await browser.request('/api/admin/users');
    assert.ok([401, 403].includes(admin.status), `${label}: protected API denied`);
  };
  const loginPending = async (browser, user, enrollmentRequired) => {
    const result = await browser.login(user);
    expectStatus(result, 200, 'Primary authentication');
    assert.equal(result.body.user ?? null, null, 'Primary factor alone does not return an authenticated user.');
    assert.deepEqual(result.body.mfa, { required: true, enrollmentRequired });
    assert.ok(result.setCookies.some((value) => /HttpOnly/i.test(value)), 'MFA challenge uses an HttpOnly cookie.');
    await noAccess(browser, 'Pending MFA');
    return result;
  };
  const setup = async (browser) => {
    const result = await browser.post('/api/auth/mfa/setup');
    expectStatus(result, 200, 'Enrollment setup');
    assert.match(result.body.secret, /^[A-Z2-7]{20,}$/);
    assert.match(result.body.otpauthUri, /^otpauth:\/\/totp\//);
    assert.equal(new URL(result.body.otpauthUri).searchParams.get('secret'), result.body.secret);
    return result.body.secret;
  };
  const nextCode = (secret) => { fixture.advance(31_000); return totp(secret); };

  const admin = await fixture.addUser('admin');
  const adminBrowser = client();
  await loginPending(adminBrowser, admin, true);
  let status = await adminBrowser.request('/api/auth/mfa/status');
  expectStatus(status, 200, 'Initial MFA status');
  assert.equal(status.body.required, true);
  assert.equal(status.body.enabled, false);
  assert.equal(status.body.enrollmentRequired, true);
  const adminSecret = await setup(adminBrowser);
  assert.equal(await setup(adminBrowser), adminSecret, 'Refreshing enrollment preserves the pending authenticator pairing.');
  let rejected = await adminBrowser.post('/api/auth/mfa/enable', { code: 'invalid' });
  assert.ok([400, 401].includes(rejected.status), 'Invalid enrollment code is rejected.');
  await noAccess(adminBrowser, 'Unconfirmed enrollment');
  const enabled = await adminBrowser.post('/api/auth/mfa/enable', { code: totp(adminSecret) });
  expectStatus(enabled, 200, 'Confirmed enrollment');
  assert.equal(enabled.body.user.id, admin.id);
  assert.ok(enabled.body.recoveryCodes.length >= 8);
  assert.equal(new Set(enabled.body.recoveryCodes).size, enabled.body.recoveryCodes.length);
  const adminCodes = enabled.body.recoveryCodes;
  await fixture.assertSecretsProtected(admin.id, adminSecret, adminCodes);
  status = await adminBrowser.request('/api/auth/mfa/status');
  assert.equal(status.body.enabled, true);
  assert.equal(status.body.enrollmentRequired, false);
  assert.equal(status.body.recoveryCodesRemaining, adminCodes.length);
  assert.equal((await adminBrowser.request('/api/auth/me')).body.user.id, admin.id);
  expectStatus(await adminBrowser.request('/api/admin/users'), 200, 'MFA grants protected API access');
  const disableAdmin = await adminBrowser.post('/api/auth/mfa/disable', { code: nextCode(adminSecret) });
  assert.ok([403, 409].includes(disableAdmin.status), 'Required roles cannot disable MFA.');

  const legacy = client(`${sessionCookieName}=${createSessionToken(admin)}`);
  await noAccess(legacy, 'Old/pre-MFA session is invalid after enrollment');
  const replay = client();
  await loginPending(replay, admin, false);
  rejected = await replay.post('/api/auth/mfa/verify', { code: totp(adminSecret, fixture.now() - 31_000) });
  assert.ok([400, 401].includes(rejected.status), 'Already accepted TOTP cannot be reused.');
  expectStatus(await replay.post('/api/auth/mfa/verify', { code: nextCode(adminSecret) }), 200, 'New TOTP authenticates');
  await noAccess(client(), 'Anonymous session');

  const recoveryA = client();
  const recoveryB = client();
  await loginPending(recoveryA, admin, false);
  await loginPending(recoveryB, admin, false);
  const concurrent = await Promise.all([
    recoveryA.post('/api/auth/mfa/verify', { code: adminCodes[0] }),
    recoveryB.post('/api/auth/mfa/verify', { code: adminCodes[0] })
  ]);
  assert.equal(concurrent.filter((result) => result.status === 200).length, 1, 'A recovery code authenticates once under concurrent requests.');
  assert.ok(concurrent.some((result) => [400, 401].includes(result.status)), 'Concurrent recovery replay is rejected.');
  status = await replay.request('/api/auth/mfa/status');
  assert.equal(status.body.recoveryCodesRemaining, adminCodes.length - 1);
  const rotation = await replay.post('/api/auth/mfa/recovery-codes', { code: nextCode(adminSecret) });
  expectStatus(rotation, 200, 'Recovery-code rotation');
  assert.ok(rotation.body.recoveryCodes.every((code) => !adminCodes.includes(code)));
  const oldRecovery = client();
  await loginPending(oldRecovery, admin, false);
  rejected = await oldRecovery.post('/api/auth/mfa/verify', { code: adminCodes[1] });
  assert.ok([400, 401].includes(rejected.status), 'Rotation invalidates remaining old recovery codes.');

  const optional = await fixture.addUser('client');
  const optionalBrowser = client();
  const optionalLogin = await optionalBrowser.login(optional);
  expectStatus(optionalLogin, 200, 'Optional role primary login');
  assert.equal(optionalLogin.body.user.id, optional.id);
  const beforeOptionalCookie = [...optionalBrowser.jar].map(([key, value]) => `${key}=${value}`).join('; ');
  status = await optionalBrowser.request('/api/auth/mfa/status');
  assert.equal(status.body.required, false);
  const optionalSecret = await setup(optionalBrowser);
  expectStatus(await optionalBrowser.post('/api/auth/mfa/enable', { code: totp(optionalSecret) }), 200, 'Optional enrollment');
  assert.equal((await client(beforeOptionalCookie).request('/api/auth/me')).body.user, null, 'Enabling optional MFA revokes old sessions.');
  const optionalNewLogin = client();
  await loginPending(optionalNewLogin, optional, false);
  expectStatus(await optionalNewLogin.post('/api/auth/mfa/verify', { code: nextCode(optionalSecret) }), 200, 'Optional MFA enforced after opt-in');
  expectStatus(await optionalNewLogin.post('/api/auth/mfa/disable', { code: nextCode(optionalSecret) }), 200, 'Optional MFA can be disabled after verification');
  const afterDisable = client();
  assert.equal((await afterDisable.login(optional)).body.user.id, optional.id);

  const csrf = client();
  const csrfUser = await fixture.addUser('editor');
  await loginPending(csrf, csrfUser, true);
  rejected = await csrf.post('/api/auth/mfa/setup', {}, { origin: 'https://attacker.example', 'sec-fetch-site': 'cross-site' });
  expectStatus(rejected, 403, 'Cross-site enrollment rejected');
  const expired = client();
  await loginPending(expired, await fixture.addUser('editor'), true);
  fixture.advance(16 * 60_000);
  rejected = await expired.post('/api/auth/mfa/setup');
  assert.ok([401, 403].includes(rejected.status), 'Expired primary challenge cannot enroll.');

  const throttledUser = await fixture.addUser('editor');
  let throttled = client();
  await loginPending(throttled, throttledUser, true);
  const throttleSecret = await setup(throttled);
  let throttleReached = false;
  for (let index = 0; index < 12; index += 1) {
    const result = await throttled.post('/api/auth/mfa/enable', { code: 'invalid' });
    if (result.status === 429) { throttleReached = true; break; }
  }
  assert.equal(throttleReached, true, 'Repeated wrong factor attempts are throttled.');
  const loginAgain = await throttled.login(throttledUser);
  assert.ok([200, 429].includes(loginAgain.status));
  const afterNewLogin = await throttled.post('/api/auth/mfa/enable', { code: totp(throttleSecret) });
  assert.equal(afterNewLogin.status, 429, 'A new primary login does not reset factor throttling.');
  const afterNewSetup = await throttled.post('/api/auth/mfa/setup');
  assert.equal(afterNewSetup.status, 429, 'Restarting setup does not reset factor throttling.');

  fixture.advance(16 * 60_000);
  const google = client();
  const start = await google.request('/api/auth/google/start?role=admin');
  assert.ok([302, 303].includes(start.status));
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  fixture.googleUser = admin;
  const callback = await google.request(`/api/auth/google/callback?code=fixture-code&state=${encodeURIComponent(state)}`);
  assert.ok([302, 303].includes(callback.status));
  assert.match(callback.headers.get('location'), /auth=mfa/);
  await noAccess(google, 'Google primary factor is also gated by MFA');
  const googleVerified = await google.post('/api/auth/mfa/verify', { code: totp(adminSecret) });
  expectStatus(googleVerified, 200, 'Google login completes through same MFA check');

  const reset = await google.post('/api/auth/reset', { email: admin.email });
  expectStatus(reset, 200, 'Password reset request');
  assert.ok(reset.body.resetToken, 'Only the test environment exposes the fixture reset token.');
  const newPassword = 'Changed-local-MFA-fixture-password!';
  expectStatus(await google.post('/api/auth/reset/confirm', { token: reset.body.resetToken, password: newPassword }), 200, 'Password reset confirmation');
  assert.equal((await google.request('/api/auth/me')).body.user, null, 'A password reset revokes existing MFA sessions.');
  const afterReset = client();
  expectStatus(await afterReset.login(admin), 401, 'Old password is invalid after reset');
  const newPrimary = await afterReset.login(admin, newPassword);
  expectStatus(newPrimary, 200, 'New password authenticates primary factor');
  assert.deepEqual(newPrimary.body.mfa, { required: true, enrollmentRequired: false }, 'Password reset preserves the configured second factor.');
  await noAccess(afterReset, 'Password reset does not bypass MFA');
  expectStatus(await afterReset.post('/api/auth/mfa/verify', { code: nextCode(adminSecret) }), 200, 'Existing authenticator still works after password reset');

  const stalePrimary = client();
  const staleUser = await fixture.addUser('client');
  expectStatus(await stalePrimary.login(staleUser), 200, 'Fresh optional session');
  fixture.advance(11 * 60_000);
  expectStatus(await stalePrimary.post('/api/auth/mfa/setup'), 401, 'Old primary authentication cannot enroll a new factor');

  const cancelled = client();
  await loginPending(cancelled, await fixture.addUser('editor'), true);
  expectStatus(await cancelled.post('/api/auth/mfa/cancel'), 200, 'Cancel pending authentication');
  const cancelledSetup = await cancelled.post('/api/auth/mfa/setup');
  assert.ok([401, 403].includes(cancelledSetup.status));

  console.log('MFA isolated HTTP checks passed: enrollment, role policy, session gates, replay, recovery concurrency/rotation, optional accounts, expiry, CSRF, throttling, Google and password-reset preservation.');
}

main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; }).finally(async () => {
  await new Promise((resolve) => server.close(resolve));
  await fixture.restore();
});

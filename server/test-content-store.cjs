/* Isolated API/store regression checks. Replaces db.cjs before loading the app;
 * never loads credentials, opens a database connection, or makes HTTP requests.
 * Run explicitly after the complete admin feature batch is ready:
 *   node server/test-content-store.cjs
 */
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');

process.env.AUTH_SECRET = 'content-store-isolated-test-secret';
const originalNow = Date.now;
const originalFetch = global.fetch;
let clock = Date.parse('2030-01-01T12:00:00.000Z');
Date.now = () => clock;
global.fetch = async () => ({
  ok: true,
  text: async () => '<!doctype html><html><head><title>Test</title></head><body><div id="root"></div><script src="/assets/test.js"></script></body></html>'
});

let state = { news: new Map(), home_slides: new Map(), homepage_content: new Map(), content_revisions: new Map(), news_likes: new Map(), news_comments: new Map() };
let failNextRevision = false;
const migrationSql = [];
const constraints = new Set(['news_likes_news_fk', 'news_comments_news_fk']);
const users = new Map([
  ['test-admin', { id: 'test-admin', role: 'admin', name: 'Test Admin', email: 'admin@example.invalid', is_active: 1 }],
  ['test-client', { id: 'test-client', role: 'client', name: 'Test Client', email: 'client@example.invalid', is_active: 1 }]
]);
const iso = (value) => value ? new Date(String(value).includes('T') ? value : `${String(value).replace(' ', 'T')}Z`).toISOString() : null;
const selected = (row) => ({ ...row, createdAt: iso(row.created_at), updatedAt: iso(row.updated_at), publishAt: iso(row.published_at) });

async function execute(sql, parameters = []) {
  const normalized = sql.replace(/\s+/g, ' ').trim();
  if (normalized.includes('GET_LOCK(')) return [{ acquired: 1 }];
  if (normalized.includes('RELEASE_LOCK(')) return [{ released: 1 }];
  if (normalized.includes('FROM information_schema.COLUMNS')) {
    const result = [];
    for (const tableName of ['news', 'home_slides', 'homepage_content', 'news_likes', 'news_comments']) {
      const columns = tableName === 'news'
        ? ['id', 'title', 'status', 'published_at', 'created_at', 'updated_at']
        : ['news_likes', 'news_comments'].includes(tableName) ? ['news_id'] : ['id', 'created_at', 'updated_at'];
      for (const columnName of columns) result.push({ tableName, columnName, maxLength: 36, precisionValue: 0, nullable: 'NO', defaultValue: columnName === 'status' ? "'published'" : null });
    }
    return result;
  }
  if (normalized.includes('FROM information_schema.TABLE_CONSTRAINTS')) return [...constraints].map((name) => ({ name }));
  if (/^(CREATE|ALTER) TABLE/.test(normalized)) {
    migrationSql.push(normalized);
    const drop = normalized.match(/DROP FOREIGN KEY IF EXISTS (\w+)/);
    const add = normalized.match(/ADD CONSTRAINT (\w+)/);
    if (drop) constraints.delete(drop[1]);
    if (add) constraints.add(add[1]);
    return { affectedRows: 0 };
  }
  if (normalized.startsWith('SELECT DATE_FORMAT(UTC_TIMESTAMP(3)')) return [{ nowValue: new Date(clock).toISOString() }];
  if (normalized.includes('FROM users WHERE id =')) return users.has(parameters[0]) ? [users.get(parameters[0])] : [];
  if (normalized.includes('FROM user_mfa WHERE user_id =')) {
    const user = users.get(parameters[0]);
    return user?.role === 'admin' ? [{ user_id: user.id, secret_encrypted: 'fixture-already-enrolled', session_version: 1, recovery_codes: '[]' }] : [];
  }
  if (normalized.startsWith('INSERT INTO notifications')) return { affectedRows: 1 };
  if (normalized.startsWith('SELECT news_id FROM news_likes')) {
    const row = state.news_likes.get(`${parameters[0]}:${parameters[1]}`);
    return row ? [row] : [];
  }
  if (normalized.startsWith('DELETE FROM news_likes')) {
    state.news_likes.delete(`${parameters[0]}:${parameters[1]}`);
    return { affectedRows: 1 };
  }
  if (normalized.includes('FROM news_likes') && normalized.startsWith('SELECT')) {
    const grouped = new Map();
    for (const row of state.news_likes.values()) {
      if (normalized.includes('WHERE news_id =') && row.news_id !== parameters[1]) continue;
      const aggregate = grouped.get(row.news_id) || { newsId: row.news_id, count: 0, likedByMe: 0 };
      aggregate.count += 1;
      aggregate.likedByMe += Number(row.user_id === parameters[0]);
      grouped.set(row.news_id, aggregate);
    }
    return [...grouped.values()];
  }
  if (normalized.includes('FROM news_comments comments')) {
    return [...state.news_comments.values()].filter((row) => !normalized.includes('WHERE comments.id =') || row.id === parameters[0]).map((row) => ({
      id: row.id, newsId: row.news_id, parentId: row.parent_id, authorId: row.author_id,
      authorName: users.get(row.author_id)?.name, authorRole: users.get(row.author_id)?.role,
      body: row.body, createdAt: iso(row.created_at), updatedAt: iso(row.updated_at)
    }));
  }
  if (normalized.startsWith('SELECT MAX(version)')) {
    const versions = [...state.content_revisions.values()].filter((row) => row.entity_type === parameters[0] && row.entity_id === parameters[1]).map((row) => row.version);
    return [{ latest: versions.length ? Math.max(...versions) : null }];
  }
  if (normalized.startsWith('SELECT entity_type, entity_id, data_json FROM content_revisions')) {
    const row = state.content_revisions.get(parameters[0]);
    return row ? [{ ...row }] : [];
  }
  if (normalized.includes('FROM content_revisions') && normalized.startsWith('SELECT')) {
    return [...state.content_revisions.values()].filter((row) => row.entity_type === parameters[0] && row.entity_id === parameters[1])
      .sort((a, b) => b.version - a.version).slice(0, 100).map((row) => ({ ...row, createdAt: iso(row.created_at) }));
  }
  if (normalized === 'SELECT id FROM news') return [...state.news.keys()].map((id) => ({ id }));
  if (normalized.startsWith('SELECT id, slug, published_content FROM news')) {
    return [...state.news.values()].filter((row) => row.id !== parameters[0] && !row.deleted_at).map((row) => ({ ...row }));
  }
  if (normalized.startsWith('SELECT *,')) {
    const table = normalized.match(/ FROM (news|home_slides|homepage_content)\b/)?.[1];
    if (table) {
      const rows = normalized.includes('WHERE id =') ? [state[table].get(parameters[0])].filter(Boolean) : [...state[table].values()];
      return rows.map(selected);
    }
  }
  if (normalized.startsWith("UPDATE news SET status = 'draft'")) {
    const row = state.news.get(parameters[1]);
    Object.assign(row, { status: 'draft', published_content: null, deleted_at: new Date(clock).toISOString(), updated_at: new Date(clock).toISOString(), content_version: row.content_version + 1, author_id: parameters[0] });
    return { affectedRows: 1 };
  }
  const update = normalized.match(/^UPDATE (news|home_slides|homepage_content) SET (.+) WHERE id = \?$/);
  if (update) {
    const row = state[update[1]].get(parameters.at(-1));
    const columns = update[2].split(', ').map((part) => part.split(' = ')[0]);
    columns.forEach((column, index) => { row[column] = parameters[index]; });
    return { affectedRows: 1 };
  }
  const insert = normalized.match(/^INSERT(?: IGNORE)? INTO (\w+) \(([^)]+)\) VALUES \((.+)\)$/);
  if (insert && state[insert[1]]) {
    const table = insert[1];
    if (table === 'content_revisions' && failNextRevision) {
      failNextRevision = false;
      throw new Error('Injected revision failure');
    }
    const columns = insert[2].split(', ');
    let parameterIndex = 0;
    const values = insert[3].split(', ').map((token) => token === '?' ? parameters[parameterIndex++]
      : token === 'NULL' ? null : token === 'UTC_TIMESTAMP(3)' ? new Date(clock).toISOString()
        : token.startsWith("'") ? token.slice(1, -1) : Number(token));
    const row = Object.fromEntries(columns.map((column, index) => [column, values[index]]));
    if (table === 'news_likes') row.id = `${row.news_id}:${row.user_id}`;
    const duplicate = state[table].has(row.id) || (table === 'content_revisions' && [...state[table].values()].some((other) => other.entity_type === row.entity_type && other.entity_id === row.entity_id && other.version === row.version));
    if (duplicate) {
      if (normalized.startsWith('INSERT IGNORE')) return { affectedRows: 0 };
      throw Object.assign(new Error('Duplicate record'), { code: 'ER_DUP_ENTRY' });
    }
    row.created_at ||= new Date(clock).toISOString();
    row.updated_at ||= new Date(clock).toISOString();
    state[table].set(row.id, row);
    return { affectedRows: 1 };
  }
  throw new Error(`Unexpected isolated database call: ${normalized}`);
}

function connection() {
  let snapshot;
  return {
    execute: async (...args) => [await execute(...args)],
    query: async (...args) => [await execute(...args)],
    beginTransaction: async () => { snapshot = structuredClone(state); },
    commit: async () => { snapshot = undefined; },
    rollback: async () => { if (snapshot) state = snapshot; snapshot = undefined; },
    release() {}
  };
}

const databaseModule = require.resolve('./db.cjs');
require.cache[databaseModule] = { id: databaseModule, filename: databaseModule, loaded: true, exports: {
  query: execute, getPool: () => ({ getConnection: async () => connection() })
} };
const { createApp } = require('./app.cjs');
const { createSessionToken, sessionCookieName } = require('./security.cjs');
// These content scenarios start after the separately tested MFA ceremony.
const fixtureAuthentication = (user) => user.role === 'admin' ? { mfa: true, version: 1 } : {};
const cookies = Object.fromEntries([...users.values()].map((user) => [user.role, `${sessionCookieName}=${createSessionToken(user, fixtureAuthentication(user))}`]));
cookies['pre-mfa-admin'] = `${sessionCookieName}=${createSessionToken(users.get('test-admin'))}`;

async function request(url, { method = 'GET', body, role } = {}) {
  const req = Readable.from(body === undefined ? [] : [typeof body === 'string' ? body : JSON.stringify(body)]);
  Object.assign(req, { url, method, headers: { host: 'localhost', ...(role ? { cookie: cookies[role] } : {}) } });
  let status;
  let headers;
  let raw = '';
  const response = {
    writeHead(code, value) { status = code; headers = value; },
    end(value = '') { raw = String(value); }
  };
  await createApp(req, response);
  return { status, headers, raw, body: headers?.['content-type']?.includes('application/json') ? JSON.parse(raw) : null };
}

async function save(url, body, key) {
  const response = await request(url, { method: 'POST', body, role: 'admin' });
  assert.equal(response.status, 200, response.raw);
  return response.body[key];
}
const publicItem = async (id) => request(`/api/news/${encodeURIComponent(id)}`);
const history = async (entityType, entityId) => {
  const result = await request(`/api/admin/revisions?entityType=${entityType}&entityId=${entityId}`, { role: 'admin' });
  assert.equal(result.status, 200, result.raw);
  return result.body.revisions;
};

async function run() {
  for (const role of [undefined, 'client', 'pre-mfa-admin']) {
    assert.equal((await request('/api/admin/news', { role })).status, 403);
    assert.equal((await request('/api/admin/revisions?entityType=news&entityId=test', { role })).status, 403);
    assert.equal((await request('/api/admin/revisions/missing/restore', { method: 'POST', body: {}, role })).status, 403);
    assert.equal((await request('/api/news', { method: 'POST', body: { title: 'Unauthorized' }, role })).status, 403);
  }
  assert.equal(state.news.size, 0, 'Rejected writes must leave content unchanged.');
  let article = await save('/api/news', { id: 'test-working-copy', title: 'Draft title', excerpt: '', body: '', imageUrl: '', updatedAt: '' }, 'news');
  assert.equal(article.status, 'draft');
  assert.equal(article.version, 1);
  assert.equal((await publicItem(article.id)).status, 404);
  const list = await request('/api/admin/news', { role: 'admin' });
  assert.ok(list.body.news.some((item) => item.id === article.id && item.status === 'draft'));
  assert.ok(migrationSql.some((sql) => sql.includes('news MODIFY id VARCHAR(120)')));
  assert.ok(migrationSql.some((sql) => sql.includes('ADD COLUMN published_content')));
  assert.deepEqual([...constraints].sort(), ['news_comments_news_fk', 'news_likes_news_fk']);

  article = await save('/api/news', { ...article, title: 'Public original', slug: 'live-address', excerpt: 'Public excerpt', body: '<p>Live body</p>', status: 'published', publishAt: new Date(clock - 60_000).toISOString() }, 'news');
  const firstPublished = article;
  assert.equal((await publicItem(article.id)).body.news.title, 'Public original');
  article = await save('/api/news', { ...article, title: 'Private edited copy', slug: 'edited-address', body: '<p>Private body</p>', status: 'draft' }, 'news');
  assert.equal(article.hasPublishedVersion, true);
  const liveAfterDraft = (await publicItem(article.id)).body.news;
  assert.equal(liveAfterDraft.title, 'Public original');
  assert.equal(liveAfterDraft.slug, 'live-address');
  assert.equal(liveAfterDraft.body, '<p>Live body</p>');
  assert.equal((await request(`/api/news/${article.id}/like`, { method: 'POST', role: 'client' })).status, 200);
  assert.equal((await request(`/api/news/${article.id}/comments`, { method: 'POST', role: 'client', body: { body: 'Comment on the live snapshot' } })).status, 201);
  const discussion = await request('/api/news/discussion');
  assert.ok(discussion.body.likes.some((item) => item.newsId === article.id));
  assert.ok(discussion.body.comments.some((item) => item.newsId === article.id));
  const other = await save('/api/news', { id: 'test-other', title: 'Another', slug: 'live-address' }, 'news');
  assert.equal(other.slug, 'live-address-2', 'A draft edit must retain its live slug reservation.');
  assert.equal((await request(`/api/news/${other.id}/like`, { method: 'POST', role: 'client' })).status, 404);
  assert.equal((await request(`/api/news/${other.id}/comments`, { method: 'POST', role: 'client', body: { body: 'Hidden draft comment' } })).status, 404);
  const stale = await request('/api/news', { method: 'POST', body: { ...article, title: 'Lost edit', version: firstPublished.version }, role: 'admin' });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'CONTENT_CONFLICT');
  assert.equal(stale.body.current.title, 'Private edited copy');
  const wrongTimestamp = await request('/api/news', { method: 'POST', body: { ...article, updatedAt: firstPublished.updatedAt }, role: 'admin' });
  assert.equal(wrongTimestamp.status, 409);

  const scheduledAt = new Date(clock + 60_000).toISOString();
  article = await save('/api/news', { ...article, title: 'Scheduled edit', status: 'scheduled', publishAt: scheduledAt }, 'news');
  let scheduledNew = await save('/api/news', { id: 'test-scheduled-new', title: 'Scheduled new', excerpt: 'Future', status: 'scheduled', publishAt: scheduledAt }, 'news');
  assert.equal((await publicItem(article.id)).body.news.title, 'Public original');
  assert.equal((await publicItem(scheduledNew.id)).status, 404);
  const sitemapBefore = await request('/api/sitemap/news.xml');
  assert.equal(sitemapBefore.headers['cache-control'], 'no-store');
  assert.ok(sitemapBefore.raw.includes('live-address'));
  assert.ok(!sitemapBefore.raw.includes('scheduled-new'));
  const hiddenSeo = await request('/api/seo/news-page?publicPath=aktuality-projektu/scheduled-new');
  assert.equal(hiddenSeo.status, 404);
  assert.equal(hiddenSeo.headers['cache-control'], 'no-store');
  assert.ok(!hiddenSeo.raw.includes('<h1>Scheduled new</h1>'));
  clock += 61_000;
  assert.equal((await publicItem(article.id)).body.news.title, 'Scheduled edit');
  assert.equal((await publicItem(scheduledNew.id)).body.news.status, 'published');
  assert.equal((await request(`/api/news/${scheduledNew.id}/like`, { method: 'POST', role: 'client' })).status, 200);
  const liveSeo = await request('/api/seo/news-page?publicPath=aktuality-projektu/scheduled-new');
  assert.equal(liveSeo.status, 200);
  assert.equal(liveSeo.headers['cache-control'], 'no-store');
  const { status: omittedStatus, ...scheduledWithoutStatus } = scheduledNew;
  scheduledNew = await save('/api/news', scheduledWithoutStatus, 'news');
  assert.equal(scheduledNew.status, 'published', 'A due scheduled record without explicit status remains public.');

  const revisions = await history('news', article.id);
  assert.equal(revisions.length, article.version);
  assert.ok(revisions.every((revision) => revision.author?.id === 'test-admin' && revision.createdAt && revision.data.version === revision.version));
  const publishedRevision = revisions.find((revision) => revision.version === firstPublished.version);
  const restored = await request(`/api/admin/revisions/${publishedRevision.id}/restore`, { method: 'POST', role: 'admin', body: { version: article.version, updatedAt: article.updatedAt } });
  assert.equal(restored.status, 200, restored.raw);
  article = restored.body.record;
  assert.equal(article.status, 'draft');
  assert.equal(article.title, 'Public original');
  assert.equal((await publicItem(article.id)).body.news.title, 'Scheduled edit', 'History restore must not replace live content.');
  assert.equal((await history('news', article.id))[0].action, 'restore');
  const beforeFailure = structuredClone(state);
  failNextRevision = true;
  const failedSave = await request('/api/news', { method: 'POST', role: 'admin', body: { ...article, title: 'Must roll back' } });
  assert.equal(failedSave.status, 500);
  assert.deepEqual(state, beforeFailure, 'Content and revisions must commit atomically.');
  for (const patch of [
    { status: 'scheduled', publishAt: new Date(clock - 1).toISOString() },
    { status: 'published', publishAt: new Date(clock + 60_000).toISOString() },
    { status: 'scheduled', publishAt: '2030-02-30T12:00:00Z' },
    { status: 'published', excerpt: '' },
    { status: 'draft', excerpt: '😀'.repeat(17000) }
  ]) assert.equal((await request('/api/news', { method: 'POST', role: 'admin', body: { ...article, ...patch } })).status, 400);
  const unpublished = await request(`/api/news/${article.id}`, { method: 'DELETE', role: 'admin', body: { version: article.version } });
  assert.equal(unpublished.status, 200, unpublished.raw);
  assert.equal((await publicItem(article.id)).status, 404);
  const removedDiscussion = await request('/api/news/discussion');
  assert.ok(!removedDiscussion.body.likes.some((item) => item.newsId === article.id));
  assert.ok(!removedDiscussion.body.comments.some((item) => item.newsId === article.id));
  const builtinId = 'story-petr-s-druha-sance';
  assert.equal((await request(`/api/news/${builtinId}`, { method: 'DELETE', role: 'admin' })).status, 200);
  assert.equal((await publicItem(builtinId)).status, 404, 'Deleted built-in articles must not reappear from fallback.');

  let slide = await save('/api/slides', { id: 'test-slide', title: 'Slide one', subtitle: 'Subtitle', imageUrl: '/image.jpg', sortOrder: 1, isActive: true }, 'slide');
  const firstSlide = slide;
  slide = await save('/api/slides', { ...slide, title: 'Slide two' }, 'slide');
  const slideHistory = await history('slide', slide.id);
  const oldSlide = slideHistory.find((revision) => revision.version === firstSlide.version);
  const restoredSlide = await request(`/api/admin/revisions/${oldSlide.id}/restore`, { method: 'POST', role: 'admin', body: { version: slide.version } });
  assert.equal(restoredSlide.status, 200, restoredSlide.raw);
  assert.equal(restoredSlide.body.record.title, 'Slide one');
  assert.equal(restoredSlide.body.record.version, 3);

  const section = await save('/api/homepage-content', { id: 'test-section', contentType: 'section', title: 'Section', body: 'Visible settings record', isActive: false, updatedAt: '' }, 'item');
  const config = await save('/api/homepage-content', { id: 'particle-text', contentType: 'config', title: 'Particles', body: JSON.stringify({ word: 'DRUHÁ ŠANCE', appearance: 'light', enabled: false, pulse: false, height: null }), isActive: true, updatedAt: '' }, 'item');
  assert.equal(config.isActive, false);
  let gallery = await save('/api/homepage-content', { id: 'test-gallery', contentType: 'gallery', title: 'Hidden upload', body: '', imageUrl: '/image.jpg', isActive: false, sortOrder: 2147483647, updatedAt: '' }, 'item');
  const homepage = await request('/api/homepage-content');
  assert.ok(homepage.body.items.some((item) => item.id === section.id && item.isActive === false));
  assert.ok(homepage.body.items.some((item) => item.id === config.id && item.isActive === false));
  assert.ok(!homepage.body.items.some((item) => item.id === gallery.id));
  assert.equal((await request('/api/homepage-content', { method: 'POST', role: 'admin', body: { ...gallery, isActive: true } })).status, 400);
  gallery = await save('/api/homepage-content', { ...gallery, body: 'Accessible photo description', isActive: true, sortOrder: 10 }, 'item');
  assert.ok((await request('/api/homepage-content')).body.items.some((item) => item.id === gallery.id));
  assert.equal((await history('homepage', gallery.id)).length, 2);
  assert.equal((await request('/api/homepage-content', { method: 'POST', role: 'admin', body: { id: 'economy-cards', contentType: 'config', title: 'Economy', body: '{"enabled":true,"cards":[]}' } })).status, 400);
  for (const [season, publishAt, date] of [
    ['winter', '2030-12-31T23:00:00.000Z', '2031-01-01'],
    ['summer', '2031-06-30T22:00:00.000Z', '2031-07-01']
  ]) {
    clock = Date.parse(publishAt) - 60_000;
    cookies.admin = `${sessionCookieName}=${createSessionToken(users.get('test-admin'), fixtureAuthentication(users.get('test-admin')))}`;
    let boundary = await save('/api/news', { id: `test-midnight-${season}`, title: `Midnight ${season}`, excerpt: 'Prague midnight', status: 'scheduled', publishAt }, 'news');
    assert.equal(boundary.date, date, 'The save response must use the Prague calendar day.');
    assert.equal(boundary.publishAt, publishAt, 'The exact UTC publication time must be preserved.');
    const adminBoundary = (await request('/api/admin/news', { role: 'admin' })).body.news.find((item) => item.id === boundary.id);
    assert.equal(adminBoundary.date, date, 'Admin reads must use the Prague calendar day.');
    assert.equal((await publicItem(boundary.id)).status, 404);
    clock = Date.parse(publishAt);
    let publicBoundary = (await publicItem(boundary.id)).body.news;
    assert.equal(publicBoundary.date, date, 'A due scheduled article must display the Prague date.');
    assert.equal(publicBoundary.publishAt, publishAt);
    boundary = await save('/api/news', { ...boundary, status: 'draft', title: `Private midnight ${season}` }, 'news');
    assert.equal(boundary.date, date);
    const stored = state.news.get(boundary.id);
    stored.published_content = JSON.stringify({ ...JSON.parse(stored.published_content), date: publishAt.slice(0, 10) });
    publicBoundary = (await publicItem(boundary.id)).body.news;
    assert.equal(publicBoundary.date, date, 'Legacy live snapshots must also normalize the Prague date.');
    assert.equal(publicBoundary.title, `Midnight ${season}`);
    assert.equal(publicBoundary.publishAt, publishAt);
  }
  console.log('PASS isolated content API: auth, migrations, drafts/live snapshots, slug reservation, scheduling, Prague midnight in winter/summer, conflicts, atomic revisions/restore, deletion and homepage visibility. No external database or network was used.');
}

run().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  Date.now = originalNow;
  global.fetch = originalFetch;
});

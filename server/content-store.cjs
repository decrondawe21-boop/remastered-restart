const { getPool, query } = require('./db.cjs');
const { randomId } = require('./security.cjs');

const tables = { news: 'news', slide: 'home_slides', homepage: 'homepage_content' };
const homepageBlocks = ['hero', 'particle-text', 'gallery', 'streetwise', 'stats', 'green-band', 'reveal', 'reality', 'economy-cards', 'solution', 'impact', 'seo', 'video', 'particle-heart', 'links', 'news'];
const configIds = ['particle-text', 'particle-heart', 'economy-cards', 'homepage-layout'];
const economyIcons = ['building', 'hand-heart', 'trending-up', 'users', 'briefcase', 'home', 'shield', 'heart'];
const revisionSchema = `CREATE TABLE IF NOT EXISTS content_revisions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  entity_type VARCHAR(16) NOT NULL,
  entity_id VARCHAR(120) NOT NULL,
  version BIGINT UNSIGNED NOT NULL,
  action VARCHAR(16) NOT NULL,
  restored_from_id CHAR(36) NULL,
  author_id CHAR(36) NULL,
  author_name VARCHAR(180) NULL,
  author_email VARCHAR(190) NULL,
  data_json MEDIUMTEXT NOT NULL,
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY content_revisions_entity_version (entity_type, entity_id, version),
  KEY content_revisions_entity_created (entity_type, entity_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

let schemaPromise;

function contentError(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

async function ensureContentSchema() {
  if (!schemaPromise) schemaPromise = migrateContentSchema().catch((error) => {
    schemaPromise = undefined;
    throw error;
  });
  return schemaPromise;
}

async function migrateContentSchema() {
  const connection = await getPool().getConnection();
  let locked = false;
  try {
    const [locks] = await connection.execute("SELECT GET_LOCK('restart-content-schema-v1', 15) AS acquired");
    if (Number(locks[0]?.acquired) !== 1) throw contentError(503, 'Databáze právě připravuje správu obsahu. Zkuste uložení znovu.');
    locked = true;
    await connection.query(revisionSchema);
    const [columns] = await connection.execute(
      `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName, CHARACTER_MAXIMUM_LENGTH AS maxLength, DATA_TYPE AS dataType,
         DATETIME_PRECISION AS precisionValue, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS defaultValue
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('news', 'home_slides', 'homepage_content', 'news_likes', 'news_comments')`
    );
    for (const table of Object.values(tables)) {
      const existing = columns.filter((column) => column.tableName === table);
      if (!existing.length) throw contentError(503, 'Chybí tabulky obsahu. Nejprve použijte databázové schéma projektu.');
      const changes = [];
      if (!existing.some((column) => column.columnName === 'content_version')) changes.push('ADD COLUMN content_version BIGINT UNSIGNED NOT NULL DEFAULT 0');
      if (Number(existing.find((column) => column.columnName === 'updated_at')?.precisionValue) < 3) {
        changes.push('MODIFY updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)');
      }
      if (table === 'news') {
        for (const [columnName, definition] of [['slug', 'VARCHAR(220) NULL'], ['tag', 'VARCHAR(80) NULL'], ['image_url', 'VARCHAR(500) NULL']]) {
          if (!existing.some((column) => column.columnName === columnName)) changes.push(`ADD COLUMN ${columnName} ${definition}`);
        }
        if (!existing.some((column) => column.columnName === 'published_content')) changes.push('ADD COLUMN published_content MEDIUMTEXT NULL');
        if (!existing.some((column) => column.columnName === 'deleted_at')) changes.push('ADD COLUMN deleted_at DATETIME(3) NULL');
        const published = existing.find((column) => column.columnName === 'published_at');
        if (published?.nullable !== 'YES' || Number(published?.precisionValue) < 3) changes.push('MODIFY published_at DATETIME(3) NULL DEFAULT NULL');
        const statusColumn = existing.find((column) => column.columnName === 'status');
        if (['enum', 'set'].includes(statusColumn?.dataType) || String(statusColumn?.defaultValue).replace(/^'|'$/g, '') !== 'draft') {
          changes.push("MODIFY status VARCHAR(40) NOT NULL DEFAULT 'draft'");
        }
      }
      if (changes.length) await connection.query(`ALTER TABLE ${table} ${changes.join(', ')}`);
    }
    if ([['news', 'id'], ['news_likes', 'news_id'], ['news_comments', 'news_id']].some(([table, field]) => Number(columns.find((column) => column.tableName === table && column.columnName === field)?.maxLength) < 120)) {
      await connection.query('ALTER TABLE news_likes DROP FOREIGN KEY IF EXISTS news_likes_news_fk');
      await connection.query('ALTER TABLE news_comments DROP FOREIGN KEY IF EXISTS news_comments_news_fk');
      await connection.query('ALTER TABLE news MODIFY id VARCHAR(120) NOT NULL');
      await connection.query('ALTER TABLE news_likes MODIFY news_id VARCHAR(120) NOT NULL');
      await connection.query('ALTER TABLE news_comments MODIFY news_id VARCHAR(120) NOT NULL');
    }
    const [constraints] = await connection.execute(
      `SELECT CONSTRAINT_NAME AS name FROM information_schema.TABLE_CONSTRAINTS
       WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME IN ('news_likes_news_fk', 'news_comments_news_fk')`
    );
    if (!constraints.some((constraint) => constraint.name === 'news_likes_news_fk')) {
      await connection.query('ALTER TABLE news_likes ADD CONSTRAINT news_likes_news_fk FOREIGN KEY (news_id) REFERENCES news (id) ON DELETE CASCADE');
    }
    if (!constraints.some((constraint) => constraint.name === 'news_comments_news_fk')) {
      await connection.query('ALTER TABLE news_comments ADD CONSTRAINT news_comments_news_fk FOREIGN KEY (news_id) REFERENCES news (id) ON DELETE CASCADE');
    }
  } finally {
    if (locked) await connection.execute("SELECT RELEASE_LOCK('restart-content-schema-v1')").catch(() => undefined);
    connection.release();
  }
}

function isoTime(value) {
  if (!value) return null;
  return new Date(value).toISOString();
}

const newsDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Prague', calendar: 'gregory', numberingSystem: 'latn',
  year: 'numeric', month: '2-digit', day: '2-digit'
});

function newsCalendarDate(value) {
  if (!value) return '';
  const parts = Object.fromEntries(newsDateFormatter.formatToParts(new Date(value)).map(({ type, value: part }) => [type, part]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function sqlTime(value) {
  return value ? new Date(value).toISOString().replace('T', ' ').replace('Z', '') : null;
}

function selectContentSql(type) {
  const table = tables[type];
  if (!table) throw contentError(400, 'Neznámý druh obsahu.');
  return `SELECT *, DATE_FORMAT(updated_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS updatedAt,
    DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt${type === 'news' ? ", DATE_FORMAT(published_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS publishAt" : ''}
    FROM ${table}`;
}

function contentRecord(type, row) {
  if (!row) return null;
  const metadata = { version: Number(row.content_version ?? row.version ?? 0), updatedAt: isoTime(row.updatedAt), createdAt: isoTime(row.createdAt) };
  if (type === 'news') {
    const publishAt = isoTime(row.publishAt);
    return {
      id: row.id, title: row.title, slug: row.slug || '', tag: row.tag || '', imageUrl: row.image_url ?? row.imageUrl ?? '',
      excerpt: row.excerpt || '', body: row.body || '', date: newsCalendarDate(publishAt || metadata.createdAt),
      status: row.status || 'published', publishAt,
      hasPublishedVersion: Boolean(row.published_content || (['published', 'scheduled'].includes(row.status) && publishAt && Date.parse(publishAt) <= Date.now())),
      ...metadata
    };
  }
  const shared = {
    id: row.id, title: row.title, imageUrl: row.image_url ?? row.imageUrl ?? '', ctaLabel: row.cta_label ?? row.ctaLabel ?? '',
    ctaHref: row.cta_href ?? row.ctaHref ?? '', sortOrder: Number(row.sort_order ?? row.sortOrder ?? 0),
    isActive: Boolean(row.is_active ?? row.isActive), ...metadata
  };
  if (type === 'slide') return { ...shared, subtitle: row.subtitle || '' };
  return { ...shared, contentType: row.content_type ?? row.contentType, label: row.label || '', body: row.body || '' };
}

function publishedNewsRecord(row, now = Date.now()) {
  if (!row || row.deleted_at) return null;
  const record = contentRecord('news', row);
  if (['published', 'scheduled'].includes(record.status) && record.publishAt && Date.parse(record.publishAt) <= now) {
    return { ...record, status: 'published', hasPublishedVersion: true };
  }
  if (!row.published_content) return null;
  const published = typeof row.published_content === 'string' ? JSON.parse(row.published_content) : row.published_content;
  if (!published.publishAt || Date.parse(published.publishAt) > now) return null;
  return { ...published, date: newsCalendarDate(published.publishAt), status: 'published', hasPublishedVersion: true };
}

function textValue(value, field, limit, required = false) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string' || value.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw contentError(400, `${field} musí být text do ${limit} znaků.`);
  }
  const text = value.trim();
  if (required && !text) throw contentError(400, `Doplňte ${field}.`);
  return text;
}

function databaseText(value, field, limit, required = false) {
  const text = textValue(value, field, limit, required);
  if (Buffer.byteLength(text, 'utf8') > limit) throw contentError(400, `${field} je příliš dlouhý.`);
  return text;
}

function publicUrl(value, field, required = false) {
  const url = textValue(value, field, 500, required);
  if (url && !/^(?:\/(?!\/)|https?:\/\/|#|mailto:|tel:)/i.test(url)) throw contentError(400, `${field} obsahuje nepodporovanou adresu.`);
  return url;
}

function publicationTime(value) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw contentError(400, 'publishAt musí být datum ISO s časovým pásmem.');
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/);
  if (!match) throw contentError(400, 'publishAt musí být datum ISO s časovým pásmem.');
  const [, year, month, day, hour, minute, second = '0'] = match;
  const calendar = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const parsed = new Date(value);
  if (calendar.getUTCFullYear() !== Number(year) || calendar.getUTCMonth() !== Number(month) - 1 || calendar.getUTCDate() !== Number(day) || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59 || !Number.isFinite(parsed.getTime())) {
    throw contentError(400, 'publishAt obsahuje neplatné datum nebo čas.');
  }
  return parsed.toISOString();
}

function normalizeNews(body, existing, now, restoring) {
  const existingStatus = existing?.status === 'scheduled' && existing.publishAt && Date.parse(existing.publishAt) <= Date.parse(now) ? 'published' : existing?.status;
  const status = body.status === undefined ? existingStatus || 'draft' : body.status;
  if (!['draft', 'published', 'scheduled'].includes(status)) throw contentError(400, 'Vyberte koncept, publikaci nebo plánované zveřejnění.');
  let publishAt;
  if (body.publishAt !== undefined) publishAt = publicationTime(body.publishAt);
  else if (body.date && body.date !== existing?.date) publishAt = publicationTime(`${body.date}T00:00:00.000Z`);
  else publishAt = existing?.publishAt || (status === 'published' ? now : null);
  let normalizedStatus = status;
  if (status === 'scheduled' && (!publishAt || Date.parse(publishAt) <= Date.parse(now))) {
    if (restoring && publishAt) normalizedStatus = 'published';
    else throw contentError(400, 'Plánované zveřejnění musí mít budoucí datum a čas.');
  }
  if (status === 'published' && publishAt && Date.parse(publishAt) > Date.parse(now)) throw contentError(400, 'Pro budoucí datum vyberte plánované zveřejnění.');
  if (normalizedStatus === 'published' && !publishAt) publishAt = now;
  return {
    id: body.id, title: textValue(body.title, 'nadpis', 220, true), slug: textValue(body.slug, 'slug', 220),
    tag: textValue(body.tag, 'rubriku', 80), imageUrl: publicUrl(body.imageUrl, 'obrázek'),
    excerpt: databaseText(body.excerpt, 'perex', 65535, normalizedStatus !== 'draft'), body: textValue(body.body, 'obsah', 2_000_000),
    date: newsCalendarDate(publishAt || now), publishAt, status: normalizedStatus
  };
}

function exactKeys(object, allowed) {
  if (!object || typeof object !== 'object' || Array.isArray(object) || Object.keys(object).some((key) => !allowed.includes(key))) {
    throw contentError(400, 'Konfigurace obsahuje nepodporovaná pole.');
  }
}

function booleanValue(value, field) {
  if (typeof value !== 'boolean') throw contentError(400, `${field} musí být zapnuto nebo vypnuto.`);
  return value;
}

function normalizeHomepageConfig(id, body) {
  let config;
  try { config = JSON.parse(body); } catch { throw contentError(400, 'Konfigurace musí obsahovat platný JSON.'); }
  if (id === 'particle-text' || id === 'particle-heart') {
    exactKeys(config, ['word', 'appearance', 'enabled', 'pulse', 'height']);
    if (!['light', 'dark'].includes(config.appearance)) throw contentError(400, 'Neplatný vzhled částic.');
    if (config.height !== null && (typeof config.height !== 'number' || !Number.isFinite(config.height) || config.height < 96 || config.height > 480)) throw contentError(400, 'Výška částic musí být null nebo číslo od 96 do 480.');
    return { word: textValue(config.word, 'text částic', 24, true), appearance: config.appearance, enabled: booleanValue(config.enabled, 'enabled'), pulse: booleanValue(config.pulse, 'pulse'), height: config.height };
  }
  if (id === 'economy-cards') {
    exactKeys(config, ['enabled', 'cards']);
    if (!Array.isArray(config.cards) || config.cards.length < 1 || config.cards.length > 12) throw contentError(400, 'Ekonomika musí obsahovat 1 až 12 karet.');
    const ids = new Set();
    const cards = config.cards.map((card) => {
      exactKeys(card, ['id', 'value', 'title', 'description', 'icon']);
      const cardId = textValue(card.id, 'ID karty', 120, true);
      if (ids.has(cardId) || !economyIcons.includes(card.icon)) throw contentError(400, 'Karty musí mít jedinečné ID a podporovanou ikonu.');
      ids.add(cardId);
      return { id: cardId, value: textValue(card.value, 'hodnotu karty', 100, true), title: textValue(card.title, 'nadpis karty', 180, true), description: textValue(card.description, 'popis karty', 2000, true), icon: card.icon };
    });
    return { enabled: booleanValue(config.enabled, 'enabled'), cards };
  }
  exactKeys(config, ['order', 'hidden']);
  for (const key of ['order', 'hidden']) {
    if (!Array.isArray(config[key]) || new Set(config[key]).size !== config[key].length || config[key].some((value) => !homepageBlocks.includes(value))) throw contentError(400, 'Pořadí homepage obsahuje neplatné nebo opakované sekce.');
  }
  if (config.order.length !== homepageBlocks.length) throw contentError(400, 'Pořadí musí obsahovat všechny sekce homepage.');
  return { order: config.order, hidden: config.hidden };
}

function normalizeContent(type, body, existing, now, restoring = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw contentError(400, 'Obsah musí být JSON objekt.');
  const id = textValue(body.id, 'ID obsahu', type === 'slide' ? 36 : 120, true);
  if (type === 'news') return normalizeNews({ ...body, id }, existing, now, restoring);
  const sortOrder = Number(body.sortOrder ?? 0);
  if (!Number.isSafeInteger(sortOrder) || sortOrder < -2147483648 || sortOrder > 2147483647) throw contentError(400, 'Pořadí musí být celé číslo.');
  let isActive = body.isActive === undefined ? true : booleanValue(body.isActive, 'isActive');
  const base = {
    id, title: textValue(body.title, 'nadpis', type === 'slide' ? 220 : 255, true), imageUrl: publicUrl(body.imageUrl, 'obrázek', type === 'slide'),
    ctaLabel: textValue(body.ctaLabel, 'popisek odkazu', 120), ctaHref: publicUrl(body.ctaHref, 'odkaz'), sortOrder, isActive
  };
  if (base.ctaHref.length > 220) throw contentError(400, 'Odkaz smí mít nejvýše 220 znaků.');
  if (type === 'slide') return { ...base, subtitle: databaseText(body.subtitle, 'podtitulek', 65535, true) };
  if (!['section', 'gallery', 'config'].includes(body.contentType)) throw contentError(400, 'Nepodporovaný typ obsahu homepage.');
  if (configIds.includes(id) !== (body.contentType === 'config')) throw contentError(400, 'Konfigurace musí používat vyhrazené ID a typ config.');
  let text = textValue(body.body, 'obsah', 60000, body.contentType !== 'gallery' || isActive);
  if (body.contentType === 'gallery' && !base.imageUrl) throw contentError(400, 'Vyberte obrázek galerie.');
  if (body.contentType === 'config') {
    const config = normalizeHomepageConfig(id, text);
    text = JSON.stringify(config);
    if (config.enabled !== undefined) isActive = config.enabled;
  }
  if (Buffer.byteLength(text, 'utf8') > 65535) throw contentError(400, 'Obsah homepage je příliš dlouhý.');
  return { ...base, contentType: body.contentType, label: textValue(body.label, 'označení', 160), body: text, isActive };
}

function assertContentVersion(body, current) {
  if (body.version !== undefined && (!Number.isSafeInteger(body.version) || body.version < 0)) throw contentError(400, 'Verze obsahu musí být nezáporné celé číslo.');
  const hasUpdatedAt = body.updatedAt !== undefined && body.updatedAt !== null && body.updatedAt !== '';
  if (hasUpdatedAt && (typeof body.updatedAt !== 'string' || !Number.isFinite(Date.parse(body.updatedAt)))) throw contentError(400, 'updatedAt musí být platné datum.');
  const versionChanged = body.version !== undefined && body.version !== (current?.version || 0);
  const timeChanged = hasUpdatedAt && isoTime(body.updatedAt) !== current?.updatedAt;
  if (versionChanged || timeChanged) throw contentError(409, 'Obsah mezitím upravil jiný administrátor. Načtěte aktuální verzi.', { code: 'CONTENT_CONFLICT', current });
}

async function contentRows(type) {
  await ensureContentSchema();
  return query(`${selectContentSql(type)} ORDER BY created_at DESC, id ASC`);
}

async function contentRow(type, id) {
  await ensureContentSchema();
  const rows = await query(`${selectContentSql(type)} WHERE id = ? LIMIT 1`, [id]);
  return rows[0] || null;
}

async function writeRevision(connection, type, record, user, action, restoredFromId = null) {
  await connection.execute(
    `${action === 'baseline' ? 'INSERT IGNORE' : 'INSERT'} INTO content_revisions (id, entity_type, entity_id, version, action, restored_from_id, author_id, author_name, author_email, data_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [randomId(), type, record.id, record.version, action, restoredFromId, user?.id || null, user?.name || null, user?.email || null, JSON.stringify(record), sqlTime(record.updatedAt)]
  );
}

async function saveContent(type, input, user, { fallbackRecord = null, fallbackRecords = [], restoring = false, restoredFromId = null, slugify } = {}) {
  if (!tables[type]) throw contentError(400, 'Neznámý druh obsahu.');
  await ensureContentSchema();
  const body = { ...input, id: input.id || randomId() };
  const id = textValue(body.id, 'ID obsahu', type === 'slide' ? 36 : 120, true);
  const connection = await getPool().getConnection();
  const lockName = type === 'news' ? 'restart-content-news' : `restart-content-${type}-${require('node:crypto').createHash('sha256').update(id).digest('hex').slice(0, 32)}`;
  let locked = false;
  let current = null;
  try {
    const [locks] = await connection.execute('SELECT GET_LOCK(?, 10) AS acquired', [lockName]);
    if (Number(locks[0]?.acquired) !== 1) throw contentError(409, 'Obsah právě ukládá jiný požadavek. Zkuste to znovu.', { code: 'CONTENT_CONFLICT' });
    locked = true;
    await connection.beginTransaction();
    const [rows] = await connection.execute(`${selectContentSql(type)} WHERE id = ? FOR UPDATE`, [id]);
    const row = rows[0];
    current = contentRecord(type, row) || fallbackRecord;
    assertContentVersion(body, current);
    const [clock] = await connection.execute("SELECT DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%fZ') AS nowValue");
    const now = new Date(Math.max(Date.parse(clock[0].nowValue), Date.parse(current?.updatedAt || '') + 1 || 0)).toISOString();
    const record = normalizeContent(type, { ...body, id }, current, now, restoring);
    if (type === 'news') {
      const [savedNews] = await connection.execute('SELECT id, slug, published_content FROM news WHERE id <> ? AND deleted_at IS NULL', [id]);
      const [allNewsIds] = await connection.execute('SELECT id FROM news');
      const savedIds = new Set(allNewsIds.map((item) => item.id));
      const occupied = new Set();
      for (const other of savedNews) {
        if (other.slug) occupied.add(slugify(other.slug));
        if (other.published_content) {
          const published = typeof other.published_content === 'string' ? JSON.parse(other.published_content) : other.published_content;
          occupied.add(slugify(published.slug || published.title || published.id));
        }
      }
      for (const fallback of fallbackRecords) {
        if (fallback.id !== id && !savedIds.has(fallback.id)) occupied.add(slugify(fallback.slug || fallback.title || fallback.id));
      }
      const baseSlug = slugify(record.slug || record.title).slice(0, 220);
      record.slug = baseSlug;
      let suffix = 2;
      while (occupied.has(record.slug)) {
        const tail = `-${suffix++}`;
        record.slug = `${baseSlug.slice(0, 220 - tail.length)}${tail}`;
      }
    }
    const [versions] = await connection.execute('SELECT MAX(version) AS latest FROM content_revisions WHERE entity_type = ? AND entity_id = ?', [type, id]);
    record.version = Math.max(current?.version || 0, Number(versions[0]?.latest || 0)) + 1;
    record.updatedAt = now;
    record.createdAt = current?.createdAt || now;
    if (current) await writeRevision(connection, type, current, null, 'baseline');
    let columns;
    let values;
    if (type === 'news') {
      const previousPublic = row ? publishedNewsRecord(row, Date.parse(now)) : fallbackRecord?.hasPublishedVersion ? fallbackRecord : null;
      record.hasPublishedVersion = record.status === 'published' || Boolean(previousPublic);
      const publishedContent = record.status === 'published' ? record : previousPublic;
      columns = ['title', 'slug', 'tag', 'image_url', 'excerpt', 'body', 'published_at', 'status', 'author_id', 'published_content', 'deleted_at'];
      values = [record.title, record.slug, record.tag || null, record.imageUrl || null, record.excerpt, record.body || null, sqlTime(record.publishAt), record.status, user.id, publishedContent ? JSON.stringify(publishedContent) : null, null];
    } else {
      columns = ['title', 'image_url', 'cta_label', 'cta_href', 'sort_order', 'is_active'];
      values = [record.title, record.imageUrl, record.ctaLabel, record.ctaHref, record.sortOrder, record.isActive ? 1 : 0];
      if (type === 'slide') { columns.push('subtitle'); values.push(record.subtitle); }
      else { columns.push('content_type', 'label', 'body'); values.push(record.contentType, record.label, record.body); }
    }
    columns.push('content_version', 'updated_at');
    values.push(record.version, sqlTime(now));
    if (row) {
      await connection.execute(`UPDATE ${tables[type]} SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`, [...values, id]);
    } else {
      await connection.execute(`INSERT INTO ${tables[type]} (id, ${columns.join(', ')}, created_at) VALUES (?, ${values.map(() => '?').join(', ')}, ?)`, [id, ...values, sqlTime(record.createdAt)]);
    }
    await writeRevision(connection, type, record, user, restoring ? 'restore' : 'save', restoredFromId);
    await connection.commit();
    return record;
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    if (['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT', 'ER_DUP_ENTRY'].includes(error.code)) {
      throw contentError(409, 'Obsah mezitím změnil jiný požadavek. Načtěte aktuální verzi.', { code: 'CONTENT_CONFLICT', current });
    }
    throw error;
  } finally {
    if (locked) await connection.execute('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => undefined);
    connection.release();
  }
}

async function listRevisions(type, id) {
  if (!tables[type] || typeof id !== 'string' || !id.trim() || id.length > 120) throw contentError(400, 'Vyberte platný obsah pro historii.');
  await ensureContentSchema();
  const rows = await query(
    `SELECT *, DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS createdAt FROM content_revisions
     WHERE entity_type = ? AND entity_id = ? ORDER BY version DESC LIMIT 100`, [type, id]
  );
  return rows.map((row) => ({
    id: row.id, entityType: row.entity_type, entityId: row.entity_id, version: Number(row.version), action: row.action,
    restoredFromId: row.restored_from_id || null, createdAt: isoTime(row.createdAt),
    author: row.author_id ? { id: row.author_id, name: row.author_name || '', email: row.author_email || '' } : null,
    data: JSON.parse(row.data_json)
  }));
}

async function restoreRevision(id, body, user, options = {}) {
  await ensureContentSchema();
  const rows = await query('SELECT entity_type, entity_id, data_json FROM content_revisions WHERE id = ? LIMIT 1', [id]);
  if (!rows.length) throw contentError(404, 'Požadovaná revize nebyla nalezena.');
  const revision = rows[0];
  const data = JSON.parse(revision.data_json);
  if (revision.entity_type === 'news') data.status = 'draft';
  const record = await saveContent(revision.entity_type, { ...data, id: revision.entity_id, version: body.version, updatedAt: body.updatedAt }, user, { ...options, restoring: true, restoredFromId: id });
  return { entityType: revision.entity_type, record };
}

async function deleteNewsContent(id, user, expected = {}, fallbackRecord = null) {
  await ensureContentSchema();
  const connection = await getPool().getConnection();
  let locked = false;
  try {
    const [locks] = await connection.execute("SELECT GET_LOCK('restart-content-news', 10) AS acquired");
    if (Number(locks[0]?.acquired) !== 1) throw contentError(409, 'Obsah právě ukládá jiný požadavek.', { code: 'CONTENT_CONFLICT' });
    locked = true;
    await connection.beginTransaction();
    const [rows] = await connection.execute(`${selectContentSql('news')} WHERE id = ? FOR UPDATE`, [id]);
    const row = rows[0];
    const record = contentRecord('news', row) || fallbackRecord;
    if (!record || row?.deleted_at) throw contentError(404, 'Aktualita nebyla nalezena.');
    assertContentVersion(expected, record);
    await writeRevision(connection, 'news', record, null, 'baseline');
    if (row) {
      await connection.execute("UPDATE news SET status = 'draft', published_content = NULL, deleted_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3), content_version = content_version + 1, author_id = ? WHERE id = ?", [user.id, id]);
    } else {
      await connection.execute(
        `INSERT INTO news (id, title, slug, tag, image_url, excerpt, body, published_at, status, author_id, content_version, deleted_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [id, record.title, record.slug, record.tag || null, record.imageUrl || null, record.excerpt || '', record.body || null, sqlTime(record.publishAt), user.id]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    if (locked) await connection.execute("SELECT RELEASE_LOCK('restart-content-news')").catch(() => undefined);
    connection.release();
  }
}

module.exports = { contentError, contentRecord, contentRow, contentRows, deleteNewsContent, ensureContentSchema, publishedNewsRecord, saveContent, listRevisions, restoreRevision };

const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const { buildSync } = require('esbuild');

const root = path.resolve(__dirname, '..');
const compiled = buildSync({
  entryPoints: [path.join(root, 'src/homepageFeatures.ts')],
  platform: 'node', format: 'cjs', bundle: true, packages: 'external', write: false
}).outputFiles[0].text;
const loaded = new Module(path.join(root, 'src/homepage-features-test.cjs'), module);
loaded.filename = path.join(root, 'src/homepage-features-test.cjs');
loaded.paths = Module._nodeModulePaths(path.join(root, 'src'));
loaded._compile(compiled, loaded.filename);
const { defaultHomepageFeatures, getHomepageFeatures, getHomepageLayout, isHomepageBlockVisible, createHomepageConfigRecord, homepageBlockDefinitions } = loaded.exports;

const defaults = defaultHomepageFeatures();
assert.deepEqual(defaults.economy.cards.map((card) => card.value), ['600 000 Kč', '50 000 Kč', '550 000 Kč']);
assert.equal(getHomepageFeatures().text.word, 'DRUHÁ ŠANCE');
assert.equal(getHomepageFeatures().heart.appearance, 'light');

const text = createHomepageConfigRecord('particle-text', { ...defaults.text, word: 'NOVÝ ZAČÁTEK', enabled: false, height: 120 });
assert.equal(getHomepageFeatures([text]).text.word, 'NOVÝ ZAČÁTEK');
assert.equal(isHomepageBlockVisible('particle-text', [text]), false);
assert.equal(getHomepageFeatures([text]).text.height, 120);
assert.equal(getHomepageFeatures([text]).heart.enabled, true);

const economy = createHomepageConfigRecord('economy-cards', { enabled: true, cards: [
  { id: 'custom', value: '12 Kč', title: 'Původní význam', description: 'Celý zachovaný popis.', icon: 'users' }
] });
assert.deepEqual(getHomepageFeatures([economy]).economy.cards, JSON.parse(economy.body).cards);

const allIds = homepageBlockDefinitions.map((block) => block.id);
const layout = createHomepageConfigRecord('homepage-layout', { order: [...allIds].reverse(), hidden: ['impact'] });
assert.deepEqual(getHomepageLayout([layout]).order, [...allIds].reverse());
assert.equal(isHomepageBlockVisible('impact', [layout]), false);
assert.equal(isHomepageBlockVisible('solution', [layout]), true);
assert.equal(isHomepageBlockVisible('economy-cards', [{ ...economy, isActive: false }]), false);

const inactiveSection = { id: 'impact', contentType: 'section', isActive: false };
assert.equal(isHomepageBlockVisible('impact', [inactiveSection]), false);

const damaged = { ...text, body: '{not-json', isActive: true };
assert.equal(getHomepageFeatures([damaged]).text.word, defaults.text.word);
const foreignOrder = { ...layout, body: JSON.stringify({ order: ['unknown', 'news', 'news'], hidden: ['unknown'] }) };
const normalized = getHomepageLayout([foreignOrder]);
assert.equal(normalized.order[0], 'news');
assert.equal(normalized.order.length, allIds.length);
assert.equal(new Set(normalized.order).size, allIds.length);
assert.deepEqual(normalized.hidden, []);

const previous = { ...text, version: 7, updatedAt: '2026-11-12T10:00:00.000Z' };
const before = JSON.stringify(previous);
const updated = createHomepageConfigRecord('particle-text', { ...defaults.text, word: 'DRUHÁ ŠANCE' }, previous);
assert.equal(updated.version, 7);
assert.equal(updated.updatedAt, previous.updatedAt);
assert.equal(JSON.stringify(previous), before);
assert.deepEqual(defaultHomepageFeatures(), defaults);
console.log('Homepage configuration checks passed: defaults, content preservation, visibility, ordering, malformed input and version metadata.');

const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { withPreviewServer } = require('./e2e-preview-server.cjs');

(async () => withPreviewServer(async (baseUrl) => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const account = { id: 'workspace-admin', role: 'admin', name: 'Test administrace', email: 'admin@workspace.test', phone: '', createdAt: '2026-11-11' };
    let settings = {
      organizationName: 'REST||ART Integrace', seoTitle: 'REST||ART Integrace', seoDescription: 'Projekt druhých šancí.',
      publicContact: { email: 'restart@workspace.test', phone: '+420608694620', phoneDisplay: '+420 608 694 620' }, updatedAt: null
    };
    let news = Array.from({ length: 13 }, (_, index) => ({
      id: `news-${index}`, title: `Ověřovací zpráva ${index + 1}`, slug: `overovaci-zprava-${index + 1}`,
      date: '2026-11-11', excerpt: 'Text zprávy pro ověření administrace.', body: '<p>Obsah zprávy.</p>', tag: 'Aktuality projektu'
    }));
    let clients = Array.from({ length: 18 }, (_, index) => ({
      id: `client-${index}`, firstName: `Klient ${index + 1}`, lastName: 'Test', program: 'JAILBREAK',
      status: 'Nový kontakt', email: `client-${index}@workspace.test`, createdAt: '2026-11-11', operationalId: ''
    }));
    const media = Array.from({ length: 19 }, (_, index) => ({
      id: `media-${index}`, title: `Médium ${index + 1}`, fileName: `media-${index}.png`, fileUrl: '/images/brand/restart-integrace-mark.png',
      mimeType: 'image/png', category: index % 2 ? 'visual' : 'document', altText: '', fileSize: 1000, createdAt: '2026-11-11'
    }));
    const users = [account, ...Array.from({ length: 17 }, (_, index) => ({ ...account, id: `user-${index}`, name: `Uživatel ${index + 1}`, email: `user-${index}@workspace.test`, role: 'client', isActive: true }))];
    const notifications = Array.from({ length: 20 }, (_, index) => ({
      id: `notification-${index}`, title: `Upozornění ${index + 1}`, body: 'Ověření seznamu.', tone: 'info', category: 'Systém',
      recipientId: account.id, linkHref: '', readAt: index > 9 ? '2026-11-11T10:00:00Z' : null, createdAt: '2026-11-11T09:00:00Z'
    }));
    let failNewsSave = false;
    let newsWrites = 0;
    let failLogout = true;
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === '/api/auth/me') return route.fulfill({ json: { user: account } });
      if (path === '/api/auth/logout') return route.fulfill(failLogout
        ? { status: 500, json: { error: 'Ověřovací chyba odhlášení' } }
        : { json: { ok: true } });
      if (path === '/api/site-settings') return route.fulfill({ json: { settings } });
      if (path === '/api/admin/site-settings' && request.method() === 'PATCH') {
        const patch = request.postDataJSON();
        settings = { ...settings, ...patch, publicContact: { ...settings.publicContact, ...patch.publicContact }, updatedAt: '2026-11-11T10:00:00Z' };
        settings.publicContact.phoneDisplay = settings.publicContact.phone;
        settings.publicContact.phone = settings.publicContact.phone.replace(/\s/g, '');
        return route.fulfill({ json: { settings } });
      }
      if (path === '/api/news' && request.method() === 'POST') {
        newsWrites += 1;
        if (failNewsSave) return route.fulfill({ status: 500, json: { error: 'Ověřovací chyba ukládání' } });
        const item = request.postDataJSON();
        news = [item, ...news.filter((current) => current.id !== item.id)];
        return route.fulfill({ json: { news: item } });
      }
      if (path.startsWith('/api/news/') && request.method() === 'DELETE') {
        news = news.filter((item) => item.id !== path.split('/').pop());
        return route.fulfill({ json: { ok: true } });
      }
      if (path === '/api/clients' && request.method() === 'POST') {
        const client = { ...request.postDataJSON(), createdAt: '2026-11-11' };
        clients = [client, ...clients.filter((current) => current.id !== client.id)];
        return route.fulfill({ json: { client } });
      }
      const responses = {
        '/api/news': { news }, '/api/news/discussion': { likes: [], comments: [] }, '/api/clients': { clients },
        '/api/slides': { slides: [] }, '/api/homepage-content': { items: [] }, '/api/forms/templates': { templates: [] },
        '/api/media': { media }, '/api/admin/users': { users }, '/api/admin/applications': { applications: [] },
        '/api/documents': { documents: [] }, '/api/notifications': { notifications },
        '/api/admin/material-offers': { offers: [] }, '/api/admin/email-templates': { templates: [] }
      };
      return route.fulfill({ json: responses[path] || {} });
    });
    await page.goto(`${baseUrl}/admin?tab=news`, { waitUntil: 'networkidle' });
    await page.getByRole('complementary', { name: 'Admin menu' }).waitFor();
    assert.equal(await page.locator('.site-header, .site-footer, .weather-leaves').count(), 0, 'Admin should render its own application frame.');
    assert.equal(await page.locator('.news-admin-row').count(), 4);
    const sidebar = page.getByRole('complementary', { name: 'Admin menu' });
    await sidebar.getByRole('button', { name: 'Oblast Klienti', exact: true }).click();
    assert.match(page.url(), /tab=clients/);
    assert.equal(await page.locator('.client-list > button').count(), 8);
    assert.equal(await page.locator('.client-editor').count(), 0);
    const registryBounds = await page.locator('.clients-admin-grid > .admin-card').first().boundingBox();
    const clientDetailBounds = await page.locator('.client-detail-card').boundingBox();
    assert.ok(Math.abs(registryBounds.y - clientDetailBounds.y) < 2, 'The selected client detail should sit alongside the registry.');
    await page.locator('.workspace-topbar').getByRole('button', { name: 'Nový klient', exact: true }).click();
    await page.locator('.client-editor').getByLabel('Jméno', { exact: true }).fill('Nový');
    await page.locator('.client-editor').getByLabel('Příjmení', { exact: true }).fill('Klient');
    await page.getByRole('button', { name: 'Uložit klienta', exact: true }).click();
    await page.locator('.client-editor').waitFor({ state: 'hidden' });
    assert.equal(clients[0].firstName, 'Nový');
    await sidebar.getByRole('button', { name: 'Oblast Obsah webu', exact: true }).click();
    await sidebar.getByRole('button', { name: 'Galerie webu', exact: true }).click();
    assert.match(page.url(), /content=gallery/);
    await page.reload({ waitUntil: 'networkidle' });
    assert.ok(await page.getByRole('heading', { name: 'Fotografie v galerii', exact: true }).isVisible());
    await sidebar.getByRole('button', { name: /Aktuality Publikace a archiv/ }).click();
    await page.goBack();
    assert.ok(await page.getByRole('heading', { name: 'Fotografie v galerii', exact: true }).isVisible());
    await page.goForward();
    await page.getByRole('button', { name: 'Nová aktualita', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Editor aktuality' });
    await editor.getByLabel('Nadpis', { exact: true }).fill('Nová zpráva');
    await editor.getByLabel('Krátký text', { exact: true }).fill('Ověření bezpečného uložení.');
    failNewsSave = true;
    await editor.getByRole('button', { name: 'Uložit aktualitu', exact: true }).click();
    await page.getByText('Ověřovací chyba ukládání', { exact: true }).waitFor();
    assert.ok(await editor.isVisible(), 'Failed saves should preserve the editor.');
    assert.equal(news.length, 13);
    failNewsSave = false;
    await editor.getByRole('button', { name: 'Uložit aktualitu', exact: true }).dblclick();
    await editor.waitFor({ state: 'hidden' });
    assert.equal(news.length, 14);
    assert.equal(newsWrites, 2, 'Repeated submit should create a single successful write.');
    await sidebar.getByRole('button', { name: /Média Obrázky a dokumenty/ }).click();
    assert.equal(await page.locator('.media-table > div').count(), 8);
    await page.getByLabel('Vyhledat médium', { exact: true }).fill('Médium 19');
    assert.equal(await page.locator('.media-table > div').count(), 1);
    await page.route('https://restart-designsystem.dk-i.cz/**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><html lang="cs"><meta charset="utf-8"><title>Test knihovny</title><h1>Živá knihovna</h1></html>' }));
    await sidebar.getByRole('button', { name: /Design systém Vizuální knihovna a pravidla/ }).click();
    assert.equal(new URL(page.url()).searchParams.get('tab'), 'designSystem');
    assert.equal(await page.locator('.design-library-links a').count(), 4);
    await page.locator('.ri-features1').waitFor();
    assert.equal(await page.locator('.ri-features1-card').count(), 6, 'Features1 should include its complete default content.');
    await page.getByRole('button', { name: 'Kód komponenty', exact: true }).click();
    assert.ok((await page.locator('.design-component-code pre').innerText()).includes('import { Users }'));
    await page.getByLabel('Typ kódu', { exact: true }).selectOption('source');
    assert.ok((await page.locator('.design-component-code pre').innerText()).includes('export function Features1'));
    await page.getByLabel('Typ kódu', { exact: true }).selectOption('styles');
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('Clipboard unavailable'); } } }));
    await page.getByRole('button', { name: 'Kopírovat kód', exact: true }).click();
    await page.getByText('Kopírování není dostupné. Kód můžete označit a zkopírovat ručně.', { exact: true }).waitFor();
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.__copiedComponentCode = text; } } }));
    await page.getByRole('button', { name: 'Kopírovat kód', exact: true }).click();
    assert.ok((await page.evaluate(() => window.__copiedComponentCode)).includes('.ri-features1'));
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => new Promise((resolve) => { window.__finishComponentCopy = resolve; }) } }));
    await page.getByRole('button', { name: 'Kopírovat kód', exact: true }).click();
    await page.getByLabel('Typ kódu', { exact: true }).selectOption('source');
    await page.evaluate(async () => { window.__finishComponentCopy(); await Promise.resolve(); });
    assert.equal(await page.locator('.design-component-code [role="status"]').innerText(), '', 'A previous copy request must not label newly selected code as copied.');
    await page.getByLabel('Komponenta', { exact: true }).selectOption('particles');
    await page.getByRole('button', { name: 'Náhled komponenty', exact: true }).click();
    await page.getByLabel('Vlastní slovo', { exact: true }).fill('NOVÝ ZAČÁTEK');
    await page.getByRole('img', { name: /NOVÝ ZAČÁTEK/ }).waitFor();
    await page.getByRole('button', { name: 'Světlá neon', exact: true }).click();
    assert.equal(await page.locator('.ri-particle-morph').getAttribute('data-appearance'), 'light');
    assert.equal(await page.getByLabel('Vlastní slovo', { exact: true }).inputValue(), 'NOVÝ ZAČÁTEK', 'Appearance changes should preserve the chosen text.');
    assert.ok(await page.locator('.ri-particle-morph__glow').isVisible());
    await page.getByRole('button', { name: 'Srdce', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Srdce', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent.trim() === 'Přehrát' && button.disabled));
    await page.getByRole('button', { name: 'Tmavá', exact: true }).click();
    assert.equal(await page.locator('.ri-particle-morph').getAttribute('data-appearance'), 'dark');
    assert.equal(await page.getByRole('button', { name: 'Srdce', exact: true }).getAttribute('aria-pressed'), 'true', 'Switching appearance should preserve the selected shape.');
    assert.equal(await page.locator('.ri-particle-morph__glow').isVisible(), false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.getByLabel('Komponenta', { exact: true }).selectOption('features');
    assert.equal(await page.locator('.ri-features1-card').count(), 6);
    assert.equal(await page.locator('.design-library-preview iframe').count(), 0, 'The external library should load only when requested.');
    await page.getByRole('button', { name: 'Zobrazit živý náhled' }).click();
    await page.locator('.design-library-preview iframe').scrollIntoViewIfNeeded();
    await page.frameLocator('iframe[title="Živá knihovna REST||ART"]').getByRole('heading', { name: 'Živá knihovna' }).waitFor();
    await page.getByLabel('Část knihovny').selectOption('komponenty');
    assert.equal(await page.locator('.design-library-preview iframe').getAttribute('src'), 'https://restart-designsystem.dk-i.cz/komponenty');
    assert.equal(await page.getByRole('link', { name: 'Otevřít samostatně' }).getAttribute('href'), 'https://restart-designsystem.dk-i.cz/komponenty');
    await page.getByRole('button', { name: 'Skrýt náhled' }).click();
    await page.reload({ waitUntil: 'networkidle' });
    assert.ok(await page.getByRole('heading', { name: 'Design systém', exact: true, level: 1 }).isVisible(), 'The design library should support direct links and reload.');
    assert.equal(await page.locator('.design-library-preview iframe').count(), 0);
    await sidebar.getByRole('button', { name: 'Oblast Správa', exact: true }).click();
    await sidebar.getByRole('button', { name: /Nastavení Branding, SEO/ }).click();
    await page.getByRole('button', { name: 'Upravit profil organizace', exact: true }).click();
    const settingsDialog = page.getByRole('dialog', { name: 'Nastavení administrace' });
    await settingsDialog.getByLabel('Veřejný e-mail', { exact: true }).fill('novy@workspace.test');
    await settingsDialog.getByRole('button', { name: 'Uložit nastavení', exact: true }).click();
    await settingsDialog.waitFor({ state: 'hidden' });
    await page.reload({ waitUntil: 'networkidle' });
    assert.ok(await page.getByText('novy@workspace.test', { exact: true }).isVisible());
    await page.goto(`${baseUrl}/kontakt`, { waitUntil: 'networkidle' });
    assert.ok(await page.locator('a[href="mailto:novy@workspace.test"]').first().isVisible());
    await page.goto(`${baseUrl}/#/admin?tab=content&content=gallery`, { waitUntil: 'networkidle' });
    assert.ok(await page.getByRole('heading', { name: 'Fotografie v galerii', exact: true }).isVisible());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Menu administrace', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'Menu administrace', exact: true });
    await menu.getByRole('button', { name: 'Oblast Správa', exact: true }).click();
    await menu.getByRole('button', { name: /Uživatelé a role Admin, editor, user/ }).click();
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await page.getByRole('heading', { name: 'Uživatelé a role', exact: true, level: 1 }).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
    await page.getByRole('button', { name: 'Menu administrace', exact: true }).click();
    await menu.getByRole('button', { name: 'Odhlásit', exact: true }).click();
    await page.getByText('Ověřovací chyba odhlášení', { exact: true }).waitFor({ state: 'attached' });
    assert.equal(await page.locator('.admin-app-shell').count(), 1, 'Failed server logout should preserve the current session.');
    failLogout = false;
    await menu.getByRole('button', { name: 'Odhlásit', exact: true }).click();
    await page.getByRole('heading', { name: 'Přihlášení do administrace', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('Admin workspace validation passed with mocked API and no external writes.');
  } finally {
    await browser.close();
  }
}))().catch((error) => { console.error(error); process.exitCode = 1; });

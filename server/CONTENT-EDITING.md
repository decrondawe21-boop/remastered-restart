# Redakční správa obsahu

Aktuality mají stav `draft`, `scheduled` nebo `published`. Uložení nového záznamu bez stavu vytváří koncept. U existujícího záznamu se bez výslovné změny stav zachová.

- `GET /api/news` a detail `/api/news/:id` vracejí pouze aktuálně veřejný obsah.
- `GET /api/admin/news` vrací pracovní verze po ověření role administrátora.
- `POST /api/news` ukládá koncept, publikaci nebo plán podle `status` a `publishAt`.
- `publishAt` je datum ISO s časovým pásmem. Ukládá se v UTC. Plánovaný obsah se zpřístupní při načtení po termínu; nepotřebuje cron.
- Při úpravě zveřejněné aktuality zůstává předchozí veřejná verze v `published_content`. Koncept ji nepřepíše. Totéž platí pro čekající plánovanou změnu.
- Obnova aktuality z historie vytváří koncept; zveřejnění je samostatná akce.

Veřejný výpis, detail, diskuse, SEO a sitemap používají stejnou volbu veřejné verze. Záznamy v databázi mají přednost před statickým výchozím obsahem, včetně skrytých a smazaných záznamů.

## Koncepty v prohlížeči

`useAdminDraft` ukládá rozepsaný veřejný obsah do místního úložiště po účtech a záznamech. Nejde o publikaci ani serverovou zálohu. Po otevření editor nabídne obnovu nebo zahození nalezené kopie. Pokud se mezitím změnila serverová verze, obnova vyžaduje výslovné potvrzení. Místní koncepty se nepoužívají pro klientské osobní údaje.

## Úvodní stránka

Nastavení používá `homepage_content` s typem `config`. Pole `body` obsahuje validovaný JSON. Vyhrazená ID jsou `particle-text`, `particle-heart`, `economy-cards` a `homepage-layout`.

Sdílený modul `src/homepageFeatures.ts` určuje výchozí obsah i výklad konfigurace pro editor a veřejnou stránku. Neaktivní sekce a konfigurace se vracejí i veřejnému klientu, aby je při slučování s výchozími hodnotami znovu nezapnul. Neaktivní snímky galerie zůstávají dostupné pouze přihlášené správě.

Náhled stránky používá stejnou veřejnou šablonu v iframe `/?adminPreview=1`. Rozpracovaná data přijme pouze v přihlášené administrátorské relaci, od rodičovského okna stejného původu. Data náhledu nepřepisují veřejnou místní cache a neukládají se přes API.

## Historie a souběžné změny

`GET /api/admin/revisions?entityType=news|slide|homepage&entityId=...` vrací historii. `POST /api/admin/revisions/:id/restore` obnoví zvolenou verzi. Oba endpointy vyžadují administrátora.

Zápisy posílají očekávané `version` nebo `updatedAt`. Při souběžné změně server vrací `409 CONTENT_CONFLICT` s aktuálním záznamem. Uložení a záznam revize probíhají v jedné transakci. Obnova banneru nebo sekce se projeví veřejně stejně jako jejich běžné uložení.

## Databázové schéma a ověření

`server/content-store.cjs` připraví chybějící redakční sloupce a tabulku `content_revisions` při prvním přístupu k obsahu pod společným databázovým zámkem. Nové schéma je také v `db/schema.sql`. Databázový účet při prvním přístupu potřebuje oprávnění pro příslušné změny schématu. Migrace rozšiřuje také ID aktualit a návazné cizí klíče pro starší delší identifikátory.

```powershell
npm run test:content
npm run build
npm run test:copy
npm run test:prerender
```

`test:content` ověřuje skutečné API a ukládací logiku s izolovanou náhradou databáze a pravidla sdílené konfigurace. Nepřipojuje se k produkční databázi. Průchod konkrétního existujícího schématu MariaDB je samostatné ověření před nasazením.

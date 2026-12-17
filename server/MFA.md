# Dvoufázové ověření účtů

Web používá TOTP (6 číslic, 30 sekund) v běžné ověřovací aplikaci. Správci a redaktoři musí při prvním novém přihlášení nastavit druhý faktor. Ostatní role jej mohou zapnout v nastavení účtu. Klientská evidence je nezávislá na webových účtech.

## První použití

1. Přihlásit se heslem nebo přes Google.
2. Připravit ověřovací aplikaci, naskenovat QR nebo opsat ruční klíč.
3. Potvrdit aktuálním kódem z aplikace. Teprve tím se faktor aktivuje.
4. Uložit deset jednorázových záložních kódů a potvrdit jejich uložení.

Při dalších přihlášeních se zadává kód z aplikace nebo jeden záložní kód. Aplikace může vytvářet kódy i bez internetu. Nová sada záložních kódů okamžitě nahrazuje předchozí sadu. UI ani server neukládají jejich původní znění do místního úložiště či databáze.

Správce najde stav v administraci → Nastavení. Ostatní účty jej mají v nastavení klientské zóny. Redaktor má vlastní omezenou stránku zabezpečení; přidání 2FA mu nerozšiřuje oprávnění k administraci.

## Server a nasazení

- Před první verzí kódu spustit `npm run db:migrate-mfa`. Samostatná migrace vytváří pouze `user_mfa` a `auth_mfa_challenges`; nemění klientská data ani hesla. Standardní `npm run db:migrate` zahrnuje také tyto tabulky.
- Staré privilegované relace vyžadují nové přihlášení. První faktor vytváří jen omezenou desetiminutovou výzvu bez přístupu k chráněným API. Heslo i Google používají stejnou kontrolu.
- Tajemství TOTP jsou šifrovaná AES-256-GCM s vazbou na ID účtu. Volitelný `MFA_ENCRYPTION_KEY` musí být stabilní 32bajtový klíč (64 hex znaků nebo base64). Uchovávat jej v serverovém prostředí a v bezpečné záloze, nikdy ve frontendových proměnných `VITE_*`.
- Není-li samostatný klíč nastaven, používá se doménově oddělený klíč odvozený z `AUTH_SECRET`. V takovém případě změna `AUTH_SECRET` mění i šifrovací klíč. Klíče po zavedení faktorů neměnit bez migrace šifrovaných tajemství či řízené obnovy faktorů. Prostředí sdílející databázi musí používat stejný šifrovací klíč.
- Po pěti chybných kódech platí patnáctiminutové omezení na úrovni účtu, uložené v databázi. Nové přihlášení či opakování nastavení omezení neresetuje. TOTP i záložní kódy chrání transakce a zámek řádku před opakovaným souběžným použitím.
- Zapnutí, vypnutí a nouzový reset odvolávají staré relace. Vypnutí vyžaduje druhý faktor a je dostupné jen rolím, pro které je 2FA dobrovolné. Emailový reset hesla druhý faktor zachovává a odvolává staré relace.
- Změny faktorů vyžadují stejný origin; nastavení nového faktoru navíc čerstvé primární přihlášení. MFA odpovědi jsou `no-store`, cookies HttpOnly a v produkci Secure.
- Při zapnutí, vypnutí a nahrazení záložních kódů se přes stávající SMTP odesílá oznámení bez tajemství a kódů. Selhání doručení neruší úspěšnou změnu.

## Ztráta telefonu

Použít jeden uložený záložní kód, přihlásit se a bezpečně řešit nové párování. Pokud nezbývá žádný druhý faktor, oprávněný operátor nejprve ověří totožnost člověka zavedeným osobním postupem. Samotný email s žádostí o reset nestačí.

Nouzový příkaz standardně pouze ukáže zamýšlenou změnu:

```powershell
node scripts/reset-mfa.cjs --user-id UUID
```

Provedení vyžaduje explicitní `--execute --confirm-user-id UUID` se stejným ID. Operátor má provedení a důvod zaznamenat do provozního záznamu. Příkaz odstraní faktor a záložní kódy pouze daného účtu a odvolá jeho relace; heslo, role ani klientské karty nemění. Správce či redaktor musí při dalším přihlášení znovu projít nastavením. Příkaz není veřejné API.

## Ověření

`npm run test:mfa` vyžaduje výslovné `ALLOW_MFA_LOCAL_DB_TESTS=1`, host `127.0.0.1`/`localhost`, port `43306` a databázi `mfa_local_*`. Testovací helper nenačítá `.env`, odmítne jinou databázi a odstraňuje pouze vlastní dočasné účty. Testuje skutečné HTTP, SQL transakce, souběh a OAuth callback s místní náhradou poskytovatele identity. Žádné produkční účty se k ověření nepoužívají.

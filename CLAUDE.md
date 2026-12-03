# Projekttérkép – Telefonické objednávky (nakolace.sk)

Mi hol van, mi mivel kapcsolódik, és milyen tanulságokat vontunk le. A funkcionális követelmények a `SPECIFIKACIO.md`-ben vannak; ez a fájl a működés és a környezet leírása.
Utolsó frissítés: 2026-12-03.

## Munkaszabályok (a tulajdonos kérése)
- Magyarul, tegezve, tömören. Találgatni tilos: ha valami nem biztos, kérdezni kell, vagy elsődleges forrásból ellenőrizni.
- **Egy üzenet = egy lépés**, böngészős kattintásnál is. Utána meg kell várni a választ.
- Minden terminálos lépésnél meg kell adni a **gépet** és a **teljes mappa-útvonalat**, a parancs után pedig egyszerű magyarázatot is (mit csinál, mit jelentenek a rövidítések).
- Mindig a legjobban működő megoldás kell, nem a legegyszerűbb.
- A GitHub-repókat a tulajdonos maga hozza létre a github.com-on.
- Az app felülete szlovák nyelvű.

## Gépek és mappák
| Gép | Projektmappa | Megjegyzés |
|---|---|---|
| Mac mini (`mikimini2`, Peters-Mac-mini) | `/Users/mikimini2/NaKolace-OffLineObj` | Fő fejlesztőgép. Node 26. A git HTTPS-belépés működik. A git név/e-mail nincs beállítva (TODO). |
| MacBook Pro (`admin`) | `/Users/admin/NaKolace-OffLineObj` | Node 22.15, Homebrew. A GitHub-belépés `gh auth login`-nal van beállítva (2026-10-30). |

- Új terminálablak mindig a home mappában (`~`) nyílik, ezért a parancsok elején legyen `cd <teljes út> &&`.
- Dev szerver: `npm run dev`, a cím: `http://localhost:5173`. Külön ablakban fut, Ctrl+C-vel áll le.
- Új csomag érkezése után (`git pull` / `git switch` után) futtatni kell: `npm install`.

## Kód és verziókezelés
- Repó: **AlexejFelix/NaKolace-OffLineObj** (privát), a `main` a stabil ág.
- **Munkamenet:** Claude a kódot egy `claude/<téma>` ágra tölti fel, a tulajdonos lehúzza (`git fetch origin && git switch <ág>`), kipróbálja, utána Claude előretekeri a `main`-t (fast-forward), a gépeken pedig `git pull` következik.
  - Ehhez a Claude GitHub-app telepítve van, de csak erre a repóra.
- **Hosszú kódot nem illesztünk be a terminálba** (heredoc). Elvágódik, és `heredoc>` állapotban marad. Ha mégis muszáj: legfeljebb kb. 150 sor egy darabban, és a végén `shasum -a 256` ellenőrzés.
- Ellenőrzés commit előtt: `npm run build` (tsc + vite). Az `npm run lint` jelenleg 1 régi hibát jelez az `src/lib/auth.tsx`-ben (react-refresh/only-export-components); ez ismert, és nem blokkol.
- A weboldal (nakolace.sk, Payload CMS) forráskódja: **AlexejFelix/NaKolace-sk**. A rendelések és termékek gyűjteményének neve (slug) és az olvasási jogosultság még nincs ellenőrizve.

## Frontend (Vite 8 + React 19 + TypeScript, react-router-dom 7)
| Fájl | Szerep |
|---|---|
| `src/main.tsx` | Betöltés: Source Serif 4 betűtípus (fontsource), `index.css`, `ui.css` |
| `src/index.css` | Színek és betűk (`--brand #860f7a`, `--accent #19caf2` stb.) |
| `src/ui.css` | Közös osztályok: `.btn*`, `.card`, `.field`, `.input`, `.seg`, `.choice`, `.tag`, `.alg`, `.notice*` |
| `src/App.tsx` | Útvonalak: `/prihlasenie`; védett: `/` (napi nézet), `/nova` (csak admin), `/upravit/:id` (admin és editor), `/kalendar` és `/tlac` (még üres) |
| `src/components/Layout.*` | Oldalsáv (desktop), alsó sáv + „+” gomb (mobil, ≤760px) |
| `src/lib/supabase.ts` | Supabase kliens a `.env.local`-ból (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`) |
| `src/lib/auth.tsx` | `useAuth()`: session, profil, `isAdmin`, `isEditor`, `mozeUpravovat` (admin vagy editor), kijelentkezés |
| `src/pages/Prihlasenie.*` | Belépés két módon: „E-mail a heslo” vagy „Prihlásenie PIN-om” (név + 6 számjegyű PIN) |
| `src/lib/model.ts` | Allergének (EU 14), fizetési módok, státuszok, szállítás: 5,40 €, 70 €-tól ingyenes |
| `src/lib/objednavky.ts` | ±30 perces ütközésellenőrzés, mentés `create_order` RPC-vel |
| `src/lib/den.ts` | Egy nap rendeléseinek betöltése, segédfüggvények, szlovák számalakok (`tvar`) |
| `src/lib/detail.ts` | Egy rendelés részletei + napló + elküldött üzenetek; státuszműveletek; üzenetsablonok; WhatsApp-link; `odosliEmail` |
| `src/pages/NovaObjednavka.*` | Új rendelés űrlapja |
| `src/pages/Objednavky.*` | Napi Kanban-nézet. A `?d=YYYY-MM-DD` választja a napot, a `?o=<id>` nyitja meg a részletek panelt. Élő frissítés Supabase Realtime-mal. |
| `src/components/KatalogPicker.*`, `src/lib/katalog.ts` | Termékválasztó a katalógusból |
| `src/components/DetailPanel.*` | Részletek oldalpanel, e-mail-ablak (előnézet + küldés) |

- `.env.local` minden gépen külön van (gitignore), és nincs a GitHubon.
- WhatsApp: `wa.me` link, kézi küldés. A 0-val kezdődő számot szlovák számnak veszi (0905… → 421905…).

## Supabase (backend)
- Projekt: **NaKolace-Objednavky**, ref `neymfrficyfktiiemstg`, NEOFEN szervezet, **ingyenes csomag**.
  - Egy hét használat nélkül szünetel; a dashboardon kell újraindítani.
- Dashboard: `https://supabase.com/dashboard/project/neymfrficyfktiiemstg`
- Az SQL-t a dashboard **SQL Editorában** futtatjuk. Lefutott: `0001_alap_sema.sql`, `0002_create_order.sql`, `0003_order_messages.sql` (csak a `claude/email-smtp` ágon van fájlként), `0004_update_order.sql`. `0005_katalog_web.sql` (A rész: szerkezet; B rész: Vault + cron, kézzel lefuttatva), `0007_web_platba.sql` (2026-12-03). Új: `0006_editor_pin.sql` – **két külön futtatás** (A rész: `editor` érték az enumba; B rész: minden más), mert az új enum-értéket nem lehet ugyanabban a tranzakcióban használni (PostgreSQL, ALTER TYPE).

**Táblák**
- `profiles`
- `products`
- `orders`
- `order_items`
- `order_status_log` (trigger tölti)
- `order_messages` (elküldött e-mailek; csak a szerverfüggvény ír bele)
- `order_edit_log` (rendelés-szerkesztések: ki, mikor, mit; csak az `update_order` ír bele; 0006)

**RLS:** olvasni minden bejelentkezett felhasználó tud. Írni csak admin, kivéve:
- `mark_order_done` és `mark_item_done`: minden felhasználó (security definer, a saját nevével);
- `create_order`: csak admin;
- `update_order`: admin és editor (security definer, a státuszt soha nem módosítja, minden változást az `order_edit_log`-ba ír).

**Szerepkörök (`profiles.role`)**
- `admin`: minden.
- `editor` (cukrász, PIN-nel lép be): meglévő rendelést szerkeszthet (Upraviť), tételt/rendelést „Hotová”-ra állíthat. NEM hozhat létre rendelést, nem állíthat „Skontrolovaná”-t, nem törölhet/mondhat le (Zrušiť).
- `user`: olvas + „Hotová”.

**PIN-es belépés**
- A PIN-es felhasználó a Supabase-ben: e-mail `<meno>@pin.nakolace.sk`, jelszó = a 6 számjegyű PIN. Létrehozás: Authentication → Users, utána a szerepkör és név SQL-lel (sablon a 0006 végén).
- Feltétel: a projekt Auth beállításaiban a jelszó minimális hossza legfeljebb 6 legyen (még ellenőrizendő).

**Szerverfüggvény (Edge Function) – e-mail-küldés**
- Slug: **`quick-endpoint`**. A dashboard automatikusan adta ezt a nevet, és utólag nem módosítható. A kód: `supabase/functions/quick-endpoint/` (`index.ts` + `smtp.ts`). Az app így hívja: `supabase.functions.invoke('quick-endpoint')`.
- „Verify JWT with legacy secret”: **KI**. A hitelesítést a kód végzi: `withSupabase({ auth: 'user' })` az `npm:@supabase/server@1` csomagból, ez a CORS-t is kezeli.
- Titkos beállítás (Secrets): **`SMTP_PASS`**, az `objednavky@nakolace.sk` postafiók jelszava. Soha nem kerül a kódba.
- Működés:
  - a címzettet az adatbázisból veszi;
  - a feladó `Na Koláče <objednavky@nakolace.sk>`;
  - rejtett másolatot (BCC) küld az `objednavky@` címre, hogy ott is megmaradjon a levél;
  - az eredményt beírja az `order_messages` táblába.
- Dashboard-telepítés tanulságai:
  - a **Function name** mezőt *telepítés előtt* kell kitölteni;
  - minden fájlnak benne kell lennie (Add File), különben „Module not found”.
- A `SMTP_Test` próbafüggvény törölhető (a 465-ös port elérhetőségét bizonyította).

## Katalógus és webes rendelések (nakolace.sk → app, csak olvasás)
- A weboldal Payload REST API-ja: `https://nakolace.sk/api` (Payload 3.88.0). Az éles kód: `AlexejFelix/NaKolace-Dev1-Teszt`, `comgate-platba` ág, `nakolace-src/`.
- Gyűjtemények: `produkty` (nyilvánosan olvasható), `objednavky` és `objednavky-tort` (csak belépve; API-kulcs fejléc: `Authorization: users API-Key <kulcs>`, ugyanezt használja a web is: `nakolace-src/src/services/cms.js`).
- Szerverfüggvény: **`sync-web`** (`supabase/functions/sync-web/index.ts` + `mapovanie.ts`). „Verify JWT with legacy secret” KI; a hívót a `withSupabase({ auth: 'secret:*' })` ellenőrzi (secret kulcs az `apikey` fejlécben).
  - 1) a teljes katalógust upsertolja a `products` táblába (`payload_id` szerint);
  - 2) minden rendelést, ami NEM `done` és NEM `cancelled`, 2026-10-19-től beszúr (`orders.source` = `web` / `web-torta`, `external_id`, `external_number`, `external_note`); a már importáltat NEM írja felül;
  - 3) ha egy importált rendelés a weben `cancelled` lett, az appban `zrusena` státuszt kap (csak a státusz változik); a webre soha nem ír;
  - a válasz (`net._http_response`): `{produkty, objednavky:{najdene,nove,doplnene_polozky,zrusene}, torty:{najdene,nove,zrusene}, chyby[]}`, 200 = rendben, 207 = részleges hiba;
  - tételek allergénjei a termékből (`productSlug` → `products.slug`); a webes fizetés külön mezőkben: `web_payment_method` (cash/online), `web_payment_status` (pending/paid/failed/refunded), `web_paid_at` (0007-es SQL); ezeket (és az `external_note`-ot) minden futás frissíti a már importált rendeléseknél is. Az appban `PlatbaTag` címke (kártya, naptár, részletek), a protokolon és a nyomtatott listán „Zaplatené online – neinkasovať”.
- Titok (Edge Functions → Secrets): **`PAYLOAD_API_KEY`** = egy csak olvasó (`uzivatel` szerepkörű) CMS-felhasználó API-kulcsa.
- Időzítés: pg_cron + pg_net, 5 percenként (`sync-web-kazdych-5-minut`, job id 1, `timeout_milliseconds := 30000` – az alap 5 s kevés volt, 2026-12-03), a projekt URL és a secret kulcs a Vaultban (`project_url`, `secret_key`) – lásd a 0005-ös SQL B részét és https://supabase.com/docs/guides/functions/schedule-functions.
- Frontend: „+ Z katalógu” választó (`src/components/KatalogPicker.*`, `src/lib/katalog.ts`), „web” címke (`src/components/WebTag.tsx`).

## E-mail (WebSupport)
- SMTP: **`smtp.m1.websupport.sk`, 465-ös port, SSL (implicit TLS)**, a belépéshez a teljes e-mail-cím kell.
  - A Supabase Edge Functions nem engedi a kimenő kapcsolatot a **25-ös és az 587-es** portra (hivatalos limit), a 465-ös működik (2026-11-02, a szerver válasza: „220 … ESMTP”).
- A nakolace.sk DNS-e a **WebSupport Webadminban** van (Služby → yndex_3 → nakolace.sk → DNS → DNS nastavenia; e-mail-beállítások: Emaily → Bezpečnosť domény).
- A kézbesíthetőség ellenőrizve (2026-11-02):
  - **SPF:** `v=spf1 a mx ip4:109.74.144.8 ip6:2a01:390:b:0::/64 ip6:2a01:390:1:5::/64 include:_spf.m1.websupport.sk include:spf.brevo.com ~all`
  - **DKIM:** az aláírás be van kapcsolva, a kulcs a `mail._domainkey`-ben van.
  - **DMARC:** `v=DMARC1; p=none; …`
  - Az `spf2.0/pra…` sor régi (Sender ID), nem kell hozzányúlni.
- **GeoIP (2026-12-04):** a WebSupport alapból csak CZ/SK/HU/AT IP-ről engedi az e-mail-belépést (SMTP-t is). A Supabase Edge Function külföldi adatközpontból jön → `535 5.7.8 authentication failed`, pedig a jelszó jó (a Mac-ről curl-lel 235). Megoldás: az `objednavky@nakolace.sk` fióknál a GeoIP-védelem KIKAPCSOLVA → ehhez erős jelszó kell.
- Hátravan: az első éles levél fejlécében ellenőrizni, hogy az SPF, a DKIM és a DMARC is „pass”.

## Állapot (2026-11-02)
- `main`: bejelentkezés, új rendelés űrlapja, napi Kanban-nézet, részletek panel.
- `claude/email-smtp`: szerveroldali e-mail-küldés. A függvény telepítve van (`quick-endpoint`), az éles próba még hátravan, utána jön a beolvasztás.
- Teendők: rendelés szerkesztése (Upraviť), heti/havi nézet, nyomtatás (napi lista, Preberací protokol), katalógus a Payloadból, a specifikáció frissítése.
- Élesítés előtt:
  - naptárszinkron a kollégáknak (ICS vagy közös Google-naptár);
  - Netlify és domain;
  - a cukrászok fiókjai;
  - a kód feldarabolása (az 500 kB-os figyelmeztetés miatt).
- Nyitott kérdések:
  - automatikus levélküldés (melyik levél, mikor);
  - a webes rendelések áthozása a nakolace.sk-ból (egyszeri vagy folyamatos; mindegyik vagy csak a jövőbeli).

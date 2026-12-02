# BarBenja: stand en vervolg

Geschreven 2 december 2026 bij versie 1.5.1, voor wie aan de volgende versie begint (Benjamin zelf of een
nieuwe sessie). Leest in tien minuten; de code zelf is klein genoeg om daarna gewoon te openen.

## 1. Wat er staat

| Onderdeel | Stand |
|---|---|
| App | v1.5.1, live op https://benjaminplat.github.io/barbenja/ (GitHub Pages, branch `main`, root) |
| Repo | github.com/benjaminplat/barbenja, commits met het privé-account (repo-lokale git-config) |
| Gebruik | Op het beginscherm van de iPhone, gekoppeld aan een eigen Supabase-project, profiel ingevuld |
| Tests | `node --test tests/` → 28 tests; browserrooktest `tools/e2e.mjs` zonder fouten |
| Schema | Push → Pull → Legs als wachtrij, zwaar 6-weeks bankblok (v1.2.0), dubbele progressie voor de rest |

Nog niet gebeurd: een echte training loggen in de sportschool. Dat is de eerste bron van feedback voor v2.

## 2. Architectuur in één oogopslag

Statische webapp zonder build, alles ES-modules:

```
index.html              strikte CSP, geen inline script/style; connect-src 'self' + https://*.supabase.co
styles.css              tokens bovenin; iPhone 17 (402×874), safe-area-insets, zwevende tabbalk
sw.js                   service worker: cache `barbenja-<VERSIE>`, lijst BESTANDEN, update-balk
manifest.webmanifest    start_url ./, standalone, iconen
js/app.js               routing op hash, event delegation via data-actie, render(), sync koppelen
js/db.js                dunne IndexedDB-laag: alleen lezen en put (kan bewust niets wissen)
js/store.js             in-memory staat S + write-through; bewaar/verwijder/voegSamen; backup; alleRecords
js/sync.js              Supabase-sync (REST + Auth zonder library), koppelcode
js/schema.js            standaardschema (oefeningen, dagen) en ELASTIEKEN
js/progressie.js        BANK_BLOK, doelVoor, startSessie, rondAf, dubbele progressie, pauzefactor
js/grafiek.js           SVG-lijngrafiek e1RM
js/ui.js                esc, getallen, toast, rusttimer (WebAudio-piep, vibrate)
js/versie.js            VERSIE (moet gelijk zijn aan sw.js)
js/views/*.js           vandaag, schema, voortgang, instellingen: html(), na(), acties, wijzig
tools/maak_iconen.py    iconen (Pillow)
tools/koppelcode.py     QR-koppelcode (eigen QR-encoder, geen afhankelijkheden)
tools/e2e.mjs           rooktest via Chrome DevTools Protocol
supabase/schema.sql     tabel, RLS, trigger
supabase/README.md      opzet van een Supabase-project
```

Vaste patronen:
- Een view exporteert `html()` (string), optioneel `na(main)` (DOM-werk na render), `acties` (per
  `data-actie`; `false` teruggeven = niet opnieuw renderen) en `wijzig(el)` voor `change`-events.
- Geen inline handlers (CSP). Stijlen via klassen; `element.style.width` via CSSOM mag.
- Alles wat schrijft gaat door `bewaar()` in store.js; dat zet `updated_at` en meldt het aan de sync.

## 3. Datamodel

Vijf IndexedDB-stores, elk record heeft `id` (uuid of vaste sleutel), `updated_at` (ISO) en optioneel
`verwijderd: true` (soft delete; er wordt nooit fysiek gewist):

| Store | Sleutel | Inhoud |
|---|---|---|
| `instellingen` | `profiel` | oneRM, bankStap (0-5), pauzeDagen, lichaamsgewicht, lengte, laatsteExport |
| `oefeningen` | `oef-*` / uuid | naam, type (`normaal`/`bankblok`/`elastiek`), sets, repMin/repMax, stap, rust, notitie |
| `schema_dagen` | `dag-push` enz. | naam, volgorde, oefeningen (lijst ids) |
| `sessies` | uuid | dagId, dagNaam, datum, status (`bezig`/`klaar`), bankStap bij start |
| `sets` | uuid | sessieId, oefId, nr, gewicht, reps, klaar, elastiek |

- Standaardrecords worden gezaaid met `updated_at = 2000-01-01` (`ZAAI_TIJD`), zodat elke backup of
  cloudversie ervan wint.
- Backup = JSON `{ app: 'barbenja', formaat: 1, ...stores }`; terugzetten gaat via `voegSamen` (nieuwste
  `updated_at` wint, nooit leegmaken). Zelfde functie als de cloud-pull.
- Wil je een veld toevoegen: gewoon op het record zetten, oude records missen het dan (gebruik `??`).
  Een nieuwe store vraagt een bump van `VERSIE` in db.js plus toevoegen aan `STORES` (bestaande stores
  blijven staan; `tests/backup.test.mjs` bewaakt dat db.js niets kan wissen).

## 4. Trainingslogica (js/progressie.js)

- **Wachtrij**: `volgendeDag()` = de dag na de laatst afgeronde sessie, in `volgorde`; gemist = schuift op.
- **Lange pauze**: meer dan `pauzeDagen` (standaard 10) niet getraind → factor 0,9 op alle voorstellen, één keer.
- **Bankblok** (`BANK_BLOK`, index = `bankStap`), gewichten = `rond(oneRM × pct × factor, stap)`:

  | Week | Titel | Kern |
  |---|---|---|
  | 1 | Instappen | 4×6 @ 70% + 1×8 @ 62,5% |
  | 2 | Opbouwen | 4×5 @ 75% + 1×8 @ 62,5% |
  | 3 | Zwaarder | 4×4 @ 80% + 1×8 @ 62,5% |
  | 4 | Piekweek | 3×2 @ 85% |
  | 5 | Deload | 3×5 @ 65% |
  | 6 | Testweek | 1 set max @ 85% (AMRAP) |

  De week schuift per afgeronde push-sessie waarin de banksets zijn afgevinkt, niet per kalenderweek. Na
  de testweek: nieuwe 1RM via Epley `g × (1 + r/30)`, afgerond op 0,5, en `bankStap` terug naar 0. De 1RM
  mag daarbij ook omlaag gaan (bewust; een bevestigingsstap staat op de ideeënlijst).
- **Dubbele progressie** (normale oefeningen): alle sets op `repMax` → volgende keer `+stap` kg en terug naar
  `repMin`; anders zelfde gewicht en de reps van vorige keer.
- **Elastiek** (pull-ups): 3×8 gehaald → volgend (lichter) elastiek uit `ELASTIEKEN`.
- Gewichten worden bepaald bij `startSessie`; een lopende sessie verandert niet mee als je de 1RM aanpast.

## 5. Cloud-sync (js/sync.js + supabase/)

Ontwerpkeuzes:
- Rechtstreeks `fetch` naar PostgREST en de Auth-API; geen supabase-js (geen build, geen CDN in de CSP).
- Login met e-mail + wachtwoord. Geen magic link: die opent op iOS in Safari, niet in de beginscherm-app.
- Alle configuratie (URL, publieke sleutel, sessie, tokens) alleen in `localStorage['barbenja.sync']`.
  Niets in de code; `tests/sync.test.mjs` grept de repo op project-URL's, JWT's en `sb_`-sleutels.
- Eén tabel `records (user_id, store, id, updated_at, synced_at, data jsonb)` met RLS (select/insert/update
  op eigen `user_id`, **geen** delete-policy) en een trigger die een update met oudere of gelijke
  `updated_at` overslaat en anders `synced_at = now()` zet.

Werking:
1. **Push**: de eerste keer alles; daarna alleen de lijst `vuil` (store/id's die `bewaar()` heeft gemeld,
   bewaard in de config zodat een herstart niets kwijtraakt). Upsert op `user_id,store,id` met
   `Prefer: resolution=merge-duplicates`. Lukt het niet, dan blijft `vuil` staan.
2. **Pull**: `synced_at > laatstePull` (servertijd, dus ook records die een ander apparaat later met een
   oudere `updated_at` pusht), gepagineerd op 1000, samengevoegd via `voegSamen`. Opgehaalde records
   komen niet in `vuil`.
3. **Wanneer**: 1,5 s na elke `bewaar()` (gedebounced), bij openen, bij `online`, bij terugkeer naar de app,
   en handmatig in Instellingen. `navigator.onLine === false` → overslaan zonder fout.
4. **Sessie**: access token wordt ververst als hij binnen een minuut verloopt of bij een 401; mislukt
   verversen → `verlopen: true`, de UI toont het formulier opnieuw met URL/sleutel/e-mail ingevuld.

Koppelcode: `bb1~url~sleutel~email~wachtwoord`. `tools/koppelcode.py <gegevensbestand> <png>` maakt een QR
met de app-link + `#koppel=...`. app.js vangt de hash, geeft hem aan Instellingen en vervangt de URL
(`history.replaceState`). In Safari: knop Kopieer; in de beginscherm-app: Plak koppelcode
(`clipboard.readText`, iOS vraagt toestemming). De code mag ook in het veld Project-URL geplakt worden.
Safari en beginscherm-app hebben op iOS gescheiden opslag, daarom deze omweg.

Bekende beperkingen:
- Eén gebruiker per project is het uitgangspunt; signups staan uit in Supabase.
- Conflicten worden per record op `updated_at` beslist (apparaatklok). Bij echt gelijktijdig loggen op twee
  apparaten wint de laatste, zonder waarschuwing.
- Verwijderen uit de cloud kan alleen via het Supabase-dashboard (bewust).
- Wachtwoord vergeten: resetten via het dashboard (Authentication → Users); de app heeft geen resetflow.

## 6. Nieuwe versie uitbrengen

1. `VERSIE` ophogen in **zowel** `sw.js` als `js/versie.js` (test bewaakt gelijkheid).
2. Nieuw JS-bestand? Ook in `BESTANDEN` in `sw.js` (test bewaakt dat elke module gecachet is).
3. `node --test tests/`.
4. Rooktest: `python -m http.server 8765 --bind 127.0.0.1` in de repo, dan
   `node tools/e2e.mjs <lege uitvoermap>` (headless Chrome, iPhone-formaat, screenshots in `<map>/shots`,
   checkt console-fouten, service worker, offline, sync-status en koppelcode). Pad naar Chrome via env `CHROME`.
5. Commit en push naar `main`; Pages bouwt in ongeveer een minuut. Controle:
   `curl -s https://benjaminplat.github.io/barbenja/sw.js | grep VERSIE`.
6. Op de telefoon verschijnt "Nieuwe versie beschikbaar"; iOS haalt bij heropenen zelf geen nieuwe
   service worker, daarom checkt de app bij elke terugkeer (`reg.update()`).

Schemawijziging in Supabase: `schema.sql` is idempotent (`if not exists`, `drop policy if exists`,
`create or replace`), dus opnieuw uitvoeren in de SQL Editor is veilig.

## 7. Valkuilen die al een keer tijd kostten

- **GitHub-accounts**: `gh` op github.com heeft twee accounts (KotoPlat en benjaminplat). Pushen mislukte met
  403 omdat de Windows credential manager KotoPlat koos. De repo heeft nu lokaal
  `credential.helper = !gh auth git-credential` en `credential.https://github.com.username = benjaminplat`;
  zo nodig `gh auth switch --hostname github.com --user benjaminplat`.
- **iOS 7-dagenregel**: Safari-tabs verliezen script-opslag na 7 dagen zonder gebruik; beginscherm-apps
  niet. Vandaar de beginscherm-hint en `navigator.storage.persist()`.
- **GitHub Pages cache** (max-age 600): de service worker haalt bestanden met `cache: 'reload'`, anders
  kan een oude versie in de nieuwe cache belanden.
- **CSP**: geen inline scripts of styles; een nieuwe externe host moet in `connect-src`.
- **Toast** stond eerst midden in beeld en viel over knoppen; nu bovenin onder de balk.
- **Zaaitijd**: zonder `ZAAI_TIJD` won een vers gezaaid profiel van de backup (test ving dat).
- **pip install** en andere installaties kunnen door beleid geblokkeerd zijn; vandaar de eigen QR-encoder.
  Zelfcontrole daarvan (decoderen, Reed-Solomon-syndromen) staat niet in de repo; bij aanpassingen aan
  `koppelcode.py` eerst een QR scannen met een telefoon.
- **Zelfde milliseconde**: twee `bewaar()` op hetzelfde record binnen 1 ms gaven dezelfde `updated_at`, waardoor de
  cloudtrigger de tweede weigerde (flaky test ving het). `bewaar()` laat de tijdstempel nu strikt oplopen per record.
- CRLF-waarschuwingen bij `git add` zijn onschuldig (`.gitattributes` normaliseert naar LF).

## 8. Ideeën voor v2 (niet gebouwd, wel besproken)

Trainingsinhoud (advies dat al gegeven is, Benjamin koos bewust "eerst zo"):
- Tweede, lichte bankdruksessie per week (techniek/volume), bv. 3×5 @ 65% op de pull- of legs-dag.
- Romanian deadlift op Legs; Pull inkorten (nu 7-8 oefeningen).
- Bevestiging als de testweek een *lagere* 1RM oplevert ("overnemen of houden?").
- Deload automatisch inkorten of overslaan bij een goede piekweek.

App:
- Voortgang: per oefening een grafiek (nu alleen bankdrukken e1RM), PR-lijst per rep-range, volume per week.
- Notities per sessie ("slecht geslapen", "nieuwe bank").
- Rusttimer als iOS-notificatie als de app op de achtergrond staat (webpush op beginscherm-apps sinds iOS 16.4).
- Sessie hervatten na herstart staat al; nog niet: sessie afbreken zonder afronden netjes opruimen.
- Instellingen → wachtwoord wijzigen / resetflow in de app.
- Sync-conflictmelding bij twee apparaten (zie beperkingen).
- Een tweede gebruiker (vriend) in hetzelfde project: RLS kan het al; alleen signups aanzetten en een eigen
  koppelcode maken.
- e2e in GitHub Actions draaien (Chrome is daar beschikbaar) zodat `main` niet stuk kan.
- Later eventueel als module in KotoPlat (datamodel is daar al op ingericht: uuid's, `updated_at`,
  soft delete).

## 9. Beveiliging en geheimen, kort

- Niets geheims in de repo. Supabase-URL en publieke sleutel staan alleen op de telefoon; het wachtwoord
  nergens behalve in de wachtwoordmanager. De QR-koppelcode bevat het wachtwoord: weggooien na gebruik.
- Het Supabase-toegangstoken dat voor de opzet is gebruikt hoort ingetrokken te zijn
  (supabase.com/dashboard/account/tokens).
- RLS op de tabel is de echte beveiliging; de publieke sleutel is bedoeld om in een app te zitten.
- Lichaamsgegevens en 1RM zijn persoonlijk: niet in documentatie of commits zetten.

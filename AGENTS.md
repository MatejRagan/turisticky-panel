# AGENTS.md — Turistický panel („Rozhodovací panel pred túrou“)

Tento dokument slúži ako rýchly technický a architektonický kontext pre vývojárov a AI agentov pracujúcich na repozitári `turisticky-panel`.

## 1. Prehľad projektu

**Rozhodovací panel pred túrou** je statická JAMstack webová aplikácia (rozpočet 0 €), ktorá pomáha turistom na Slovensku vybrať si vrchol a výbavu podľa počasia, teplotnej inverzie, denného svetla, sezónnych uzáver a fotoreportov z terénu.

- **Katalóg:** 252 slovenských vrchov v 43 pohoriach (`src/data/peaks-seed.json`).
- **Hlavné režimy:**
  - **Podmienky** — celoobrazovková interaktívna mapa Slovenska s farebným semaforom vrcholov, filtrami, bočným zoznamom a detailom vrchu (3 záložky: *Podmienky*, *Trasa & Info*, *Terén*).
  - **Objavuj** — kartový katalóg vrcholov s hero fotografiami, zaujímavosťami, teplotou a filtrami.
- **Nasadenie:** GitHub Pages (`/turisticky-panel/`), dátový zber počasia beží na pozadí cez GitHub Actions do Supabase.

---

## 2. Tech stack

| Vrstva | Technológie | Poznámka |
| --- | --- | --- |
| **Frontend** | React 19, TypeScript (`~7.0`), Vite 8 | SPA bez externého routera (stav v URL query) |
| **Mapy** | Leaflet 1.9, React Leaflet 5 | Mapy.com Outdoor (`VITE_MAPY_API_KEY`), Freemap.sk Outdoor, OpenTopoMap fallback |
| **UI a ikony** | Čisté CSS (`src/index.css`), `lucide-react` | Svetlá / tmavá / systémová téma (`useMapTheme`) |
| **Doménové knižnice** | `suncalc`, `exifr` | Výpočet denného svetla; klientská extrakcia EXIF (dátum, GPS) |
| **Databáza & Storage** | Supabase (`@supabase/supabase-js`) | PostgreSQL, RLS politiky, Storage bucket `terrain-photos` |
| **Externé zdroje** | Open-Meteo API, Wikimedia Commons API | Modely `icon_seamless`, `ecmwf_ifs025`, `gfs_seamless`; licencované hero fotky |
| **Skripty & Runtime** | Node.js 20+ (CI sync Node 24), `tsx`, `dotenv` | TypeScript CLI skripty v `scripts/` |
| **Kvalita & Testy** | `oxlint`, `tsc -b`, `node:test`, `node:assert/strict` | Natívny Node test runner bez externého test frameworku |
| **CI/CD** | GitHub Actions | `ci.yml` (PR/push kontroly), `deploy.yml` (Pages) a `sync-weather.yml` (cron každých 6 h) |

---

## 3. Architektúra a štruktúra projektu

```text
.
├── .github/workflows/
│   ├── ci.yml                  # CI kontroly pre dev/main a PR (lint, tsc, testy, validácia, build)
│   ├── deploy.yml              # Kvalitatívne kontroly + build a deploy na GitHub Pages (main)
│   └── sync-weather.yml        # Pravidelný zber počasia každých 6 h (cron: 17 */6 * * *)
├── scripts/                    # Serverové / CLI Node.js skripty (service_role / lokálne)
│   ├── syncWeather.ts          # CLI orchestrácia syncu Open-Meteo -> Supabase + retencia dát
│   ├── weather/                # Modulárna vrstva syncu (types, openMeteoClient, aggregateSnapshots + testy)
│   ├── seedPeaks.ts            # Validácia a idempotentný upsert peaks-seed.json -> peaks
│   ├── fetchHeroPhotos.ts      # Multi-zdrojové geo-overené hľadanie hero fotiek (Wikipedia/Wikidata/Commons/Openverse)
│   └── checkDomain.ts          # Doménové sanity testy (svetlo, uzávery, inverzia, fotky...)
├── supabase/
│   ├── schema.sql              # Zdroj pravdy pre schému, indexy, RLS, storage bucket a view
│   └── migrations/             # Spätne kompatibilné, idempotentné SQL migrácie (002–005)
├── src/
│   ├── main.tsx                # Vstupný bod aplikácie
│   ├── App.tsx                 # ErrorBoundary, načítanie katalógu vrchov, URL výber a lazy-load MapPage
│   ├── index.css               # Globálne štýly a témy
│   ├── data/
│   │   └── peaks-seed.json     # Zdrojový katalóg 252 vrchov (252/252 s overenými hero fotkami a 5 fun_facts)
│   ├── types/
│   │   ├── database.ts         # TS modely presne zrkadliace supabase/schema.sql
│   │   └── domain.ts           # Doménové typy (IsoDate, ClosureResult, PhotoAge, ModelDetail...)
│   ├── hooks/
│   │   ├── useAsync.ts         # Generický hook pre async načítanie s ochranou pred race conditions
│   │   ├── useSelection.ts     # Synchronizácia vybraného vrchu a dátumu s URL (?vrch=&datum=)
│   │   ├── useMapTheme.ts      # Prepínanie témy (system / light / dark) v localStorage
│   │   └── useMediaQuery.ts    # Reaktívny breakpoint hook (zabraňuje dvojitému mountu desktop/mobile UI)
│   ├── components/             # Prezentačná vrstva (bez priamych DB dopytov)
│   │   ├── ErrorBoundary.tsx   # React ErrorBoundary s fallback UI
│   │   ├── MapPage.tsx         # Hlavný shell: mapa, HUD, režimy Podmienky/Objavuj, adaptívny panel
│   │   ├── map/                # Mapové subkomponenty (PeakMapCanvas, MapControls)
│   │   ├── PeakPanel.tsx       # Detail vrchu (Podmienky, Trasa & Info, Terén)
│   │   ├── peak/               # Widgety detailu vrchu (WeatherHeroTile, InversionProfileTile, DaylightStartTile, RouteInfoTab, PeakHeroPlaceholder)
│   │   ├── DiscoverView.tsx    # Kartový katalóg vrchov s bezdiakritickým vyhľadávaním a filtrami
│   │   ├── PeakListPanel.tsx   # Zoznam vrchov v bočnom paneli / bottom sheete
│   │   ├── PeakFilters.tsx     # Filtre (otvorené, nad oblakmi, pohorie, dĺžka túry)
│   │   ├── PeakSearchBox.tsx   # Vyhľadávanie vrchov bez ohľadu na diakritiku
│   │   ├── PhotoReportsSection.tsx # Zoznam fotoreportov, lightbox a upload formulár s honeypotom
│   │   ├── ModelDetailTable.tsx    # Porovnávacia tabuľka modelov ICON / ECMWF / GFS
│   │   └── AsyncContent.tsx    # Jednotný wrapper pre loading / error / ready stavy
│   └── services/               # Prístup k dátam a čistá biznis logika
│       ├── supabaseClient.ts   # Klientský Supabase klient (iba anon kľúč)
│       ├── ttlCache.ts         # In-memory TTL cache s deduplikáciou súbežných dopytov
│       ├── presentationUtils.ts # Zdieľané status farby, popisy, formátovanie teploty/vetra a fun_facts
│       ├── peaksService.ts     # Čítanie katalógu vrchov z public.peaks
│       ├── weatherService.ts   # Čítanie predpovedí s 5-min TTL cache (map summary + 7-dňový rozsah)
│       ├── photoReportsService.ts # Čítanie fotoreportov s TTL cache, latest_peak_photos a upload
│       ├── imageUploadService.ts  # EXIF extrakcia (exifr) a klientská kompresia WebP/JPEG < 2 MB
│       ├── decisionEngine.ts   # Klientsky semafor (green/orange/red/closed/unknown) + default dátum
│       ├── decisionEngine.test.ts # Unit testy rozhodovacieho enginu (node:test)
│       ├── services.test.ts    # Unit testy služieb (search, selection, modelDetail, mapGeo, EXIF, TTL cache, presentation)
│       ├── inversionService.ts # Odhad teplotnej inverzie a cloud_position z 925/850/700 hPa
│       ├── weatherInsightsService.ts # Windchill, odporúčaná výbava, zhoda modelov, staleness (12 h)
│       ├── latestStartService.ts  # Výpočet najneskoršieho bezpečného štartu cez suncalc
│       ├── closureService.ts   # Vyhodnotenie sezónnych uzáver (MM-DD, aj cez prelom roka)
│       ├── photoAgeService.ts  # Semafor čerstvosti fotky (0–3, 4–7, 8–14, >14 dní)
│       ├── modelDetailService.ts  # Parsovanie raw_payload pre detail modelov
│       ├── mapGeoService.ts    # Konverzia vrchov + verdiktov na GeoJSON-like FeatureCollection
│       ├── peakSearchService.ts   # Normalizované fulltextové vyhľadávanie (bez diakritiky)
│       ├── selectionService.ts # 7-dňové okno dátumov a serializácia/parsovanie URL query
│       ├── dateUtils.ts        # Práca s ISO dátumami a formátovaním v pásme Europe/Bratislava
│       └── urlUtils.ts         # Validácia http(s) odkazov z DB
└── vite.config.ts              # Vite konfigurácia (base: '/turisticky-panel/')
```

### Kľúčové dátové toky

1. **Synchronizácia počasia (`scripts/syncWeather.ts`):**
   - Každých 6 hodín (GitHub Actions) stiahne z Open-Meteo predpoveď na 7 dní pre 3 modely (`icon_seamless`, `ecmwf_ifs025`, `gfs_seamless`) v dávkach po max. 24 bodov (vrchol + dolina spolu) s rate-limit pauzami a exponenciálnym retry.
   - Agreguje denné turistické okno **08:00–16:00** pre vrchol aj dolinu, vypočíta zhodu modelov (`model_agreement_index`) a pre prvé 4 dni odhad inverzie (`inversionService.ts` z hladín 925/850/700 hPa).
   - Zapíše výsledky do `public.weather_snapshots` a stav behu do `public.sync_runs`.

2. **Klientske vyhodnotenie podmienok (`MapPage.tsx` → `decisionEngine.ts`):**
   - Mapa načíta kompaktný `getMapWeatherSummary(date)` (zámerne bez `raw_payload`) a `getRecentPhotoSummaries()`.
   - Verdikt (`green | orange | red | closed | unknown`) sa počíta výhradne na klientovi podľa expozície vrchu (`forest | ridge | alpine`), vetra/nárazov, zrážok, windchillu, uzáver a aktuálnosti dát (> 12 h alebo neúplné dáta → `unknown`). Verdikty sa neukladajú do DB.
   - Predvolený dátum: do 15:00 (`Europe/Bratislava`) dnešok, od 15:00 zajtrajšok.
   - Až pri otvorení detailu vrchu (`PeakPanel`) sa sťahuje kompletný 7-dňový rozsah vrátane `raw_payload`.

3. **Fotoreporty z terénu (`PhotoReportsSection.tsx` → `photoReportsService.ts` + `imageUploadService.ts`):**
   - Bez prihlásenia (chránené honeypotom a RLS limitmi).
   - Pred kompresiou sa z originálu vyčíta EXIF dátum (`taken_at` + voliteľne `taken_at_exact` pri dostupnom timezone offsete) a GPS.
   - Obrázok sa v prehliadači zmenší (max 2000 px) a zakóduje do WebP/JPEG prísne pod **2 MB**, nahrá do Storage bucketu `terrain-photos` a zapíše do `public.photo_reports`.

---

## 4. Databázová schéma (Supabase)

Zdrojom pravdy je `supabase/schema.sql`. Migrácie v `supabase/migrations/` sa aplikujú v číselnom poradí (`002` → `003` → `004` → `005`).

- **Tabuľky:**
  - `public.peaks` — katalóg vrchov, súradnice vrchu aj doliny (`valley_lat/lon`), expozícia, uzávery (`MM-DD` + dočasná poznámka), hero obrázok, `fun_facts` (max 5 položiek).
  - `public.weather_snapshots` — denné agregácie počasia (vrátane denného okna 08:00–16:00), inverzia (`temp_inversion`, `cloud_position`, `inversion_confidence`), `model_agreement_index`, `raw_payload`. Unikátny kľúč `(peak_id, forecast_date)`.
  - `public.photo_reports` — komunitné fotoreporty (`surface_condition`, `recommended_gear`, EXIF polia).
  - `public.webcams` — externé webkamery priradené k vrchom.
  - `public.sync_runs` — auditný log behov weather syncu (`running | success | partial | failed`).
- **View:** `public.latest_peak_photos` — najnovšia schválená fotka pre každý vrch.
- **Storage bucket:** `terrain-photos` — verejný, max 2 MB, povolené iba `image/webp` a `image/jpeg`.
- **RLS pravidlá:**
  - `anon` / `authenticated` majú iba `SELECT` na `peaks`, `weather_snapshots`, aktívne `webcams`, `sync_runs` a schválené `photo_reports`.
  - Verejný `INSERT` je povolený iba na `photo_reports` (s `is_approved = true`) a `storage.objects` v buckete `terrain-photos` (bez overwrite/delete).
  - Všetky ostatné zápisy idú výhradne cez `service_role`.

---

## 5. Premenné prostredia

Konfigurácia lokálne cez `.env` (šablóna v `.env.example`, `.env` je v `.gitignore`):

| Premenná | Povinná | Použitie |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Áno | URL Supabase projektu (frontend aj Node skripty) |
| `VITE_SUPABASE_ANON_KEY` | Áno (frontend) | Verejný anon kľúč chránený cez RLS |
| `VITE_MAPY_API_KEY` | Nie | Voliteľný kľúč pre vrstvu Mapy.com Outdoor (bez neho funguje Freemap.sk / OpenTopoMap) |
| `SUPABASE_SERVICE_ROLE_KEY` | Iba pre zapisujúce CLI skripty | **Nikdy nepoužívať vo frontende** ani neprefixovať `VITE_`; patrí len do lokálneho `.env` alebo GitHub Secrets |

---

## 6. Príkazy na spustenie a overenie

Požiadavky: **Node.js 20+** a **npm**.

```sh
# Inštalácia závislostí a nastavenie prostredia
npm install
cp .env.example .env

# Vývojový server (Vite HMR)
npm run dev

# Produkčný build (typová kontrola app + node + scripts cez tsc -b, potom Vite build)
npm run build

# Lokálny náhľad produkčného buildu
npm run preview
```

### Kontrola kvality a testy

```sh
# Linter (oxlint)
npm run lint

# Unit testy (node:test — decisionEngine, services, syncWeather agregácia)
npm test

# Doménové sanity testy (svetlo, uzávery, foto vek, windchill, inverzia, modely)
npm run check:domain

# Kompletná typová kontrola (vrátane scripts/)
npx tsc -b
```

### Dátové a prevádzkové CLI skripty

```sh
# Validácia src/data/peaks-seed.json bez zápisu do DB
npm run seed:peaks -- --validate-only

# Idempotentný upsert katalógu vrchov do Supabase (vyžaduje SUPABASE_SERVICE_ROLE_KEY)
npm run seed:peaks

# Synchronizácia počasia z Open-Meteo
npm run sync:weather                  # plný sync so zápisom do Supabase
npm run sync:weather -- --dry-run     # stiahnutie a prepočet bez zápisu do DB
npm run sync:weather -- --probe       # overenie dostupnosti modelov/premenných Open-Meteo

# Multi-zdrojové geo-overené vyhľadanie hero fotiek (zapisuje do peaks-seed.json)
npm run fetch:hero-photos
npm run fetch:hero-photos -- --force              # prepíše aj existujúce hero fotky
npm run fetch:hero-photos -- --slugs=krivan,rysy  # spracuje iba vybrané slugy
npm run fetch:hero-photos -- --limit=5            # obmedzí počet spracovaných vrchov
npm run fetch:hero-photos -- --debug              # podrobný výpis kandidátov a skóre
```

---

## 7. Konvencie a pravidlá pre prácu v repozitári

1. **Striktný TypeScript:** Nepoužívaj `any`. Rešpektuj `verbatimModuleSyntax`, `erasableSyntaxOnly`, `noUnusedLocals` a `noUnusedParameters`. Skripty v `scripts/` sú typovo kontrolované cez `tsconfig.scripts.json`.
2. **Oddelenie vrstiev:** Biznis logika, výpočty a Supabase dopyty patria do `src/services/`. React komponenty v `src/components/` iba orkestrujú stav a vykresľujú UI.
3. **Jazykové konvencie:** Texty pre používateľa sú v **slovenčine** (`sk-SK`, časové pásmo `Europe/Bratislava`); názvy identifikátorov, kód a komentáre v **angličtine**.
4. **Synchronizácia DB schémy:** Každú zmenu DB rob ako spätne kompatibilnú a idempotentnú migráciu v `supabase/migrations/`, zosúlaď `supabase/schema.sql` aj `src/types/database.ts`.
5. **Bezpečnosť:** Nikdy nehardkoduj kľúče, nikdy nevkladaj `SUPABASE_SERVICE_ROLE_KEY` do `src/`, a do `sync_runs.error_summary` (ktoré je verejne čitateľné) nikdy neukladaj URL s kľúčmi ani tajomstvá.
6. **Git vetvy:** Bežný vývoj prebieha na vetve `dev`; vetva `main` spúšťa produkčný deploy na GitHub Pages (`.github/workflows/deploy.yml`).
7. **Overenie pred dokončením zmeny:** Spusti `npm run lint`, `npm test`, `npm run check:domain` a `npm run build` (pri úprave `peaks-seed.json` aj `npm run seed:peaks -- --validate-only`).

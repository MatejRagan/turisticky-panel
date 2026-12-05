# HANDOFF: turisticky-panel (stav k 5. 12. 2026)

## 1. Stav
- Pracovná vetva `dev`.
- Fázy 1–3: hotové (sync počasia beží cez `.github/workflows/sync-weather.yml`).
- Fáza 4.2 + 4.3: navigácia a panel vrchu sú súčasťou aplikácie.
- Etapa A: implementovaná; predpoklady na produkčné dáta treba overiť:
  - [ ] migrácia 002 spustená v Supabase
  - [ ] `npm run seed:peaks`
- Etapa B: implementovaný dávkový sync, výpočet inverzie a 10 nových vrchov.
  - [ ] overiť premenné/modely cez `npm run sync:weather -- --probe`
  - [ ] nasadiť 34 vrchov cez `npm run seed:peaks` a spustiť `npm run sync:weather -- --dry-run`
- Etapa C: implementovaná a lokálne overená; pozri nižšie.
- Etapa D: implementovaná; mapový prototyp a fotoreporty sú v aplikácii, podrobnosti a lokálne overenie nižšie.

## 2. Zmeny v Etape A
- `supabase/migrations/002_map_inversion_scaling.sql` (nový), `supabase/schema.sql` (doplnená rovnaká sekcia)
- `src/types/database.ts` (nové stĺpce, `sync_runs`, typy `ExposureTier`, `CloudPosition`, `SyncRunStatus`)
- `src/data/peaks-seed.json`, `scripts/seedPeaks.ts`
- `tsconfig.scripts.json` (nový) + referencia v `tsconfig.json`: `tsc -b` kontroluje aj skripty
- `src/components/LatestStartSection.tsx` (oprava lint varovania)

## 3. Etapa B
- `scripts/syncWeather.ts` dávkuje najviac 24 súradníc (12 vrchov s referenčnou dolinou) na požiadavku; peak a dolina zostávajú v rovnakej dávke. Má najviac jednu súbežnú požiadavku, 1 s pauzu medzi HTTP volaniami a 500 ms medzi dávkami.
- Modely sa spracúvajú oddelene s obmedzenou paralelizáciou, timeoutom a konečným exponenciálnym retry.
- `sync_runs` zaznamenáva prechod `running` -> `success | partial | failed`; `error_summary` neobsahuje URL požiadaviek ani tajomstvá.
- `src/services/inversionService.ts` používa teploty a vlhkosť na hladinách 925/850/700 hPa a oblačnosť pre prvé štyri dni. Pri chýbajúcich alebo rozporných dátach ponechá výsledok neistý.
- Seed dataset obsahuje 85 vrchov; po migráciách 002 a 003 sa záznamy nasadia spustením `npm run seed:peaks`.
- Migrácia 003 pridáva dvojicu voliteľných `peaks.valley_lat` / `peaks.valley_lon`; sync používa tieto súradnice pri vzorkovaní doliny a staršie záznamy bez nich zachovávajú doterajší fallback na súradnice vrchu.

## 4. Etapa C
- `src/services/weatherService.ts`: `getMapWeatherSummary(date)` vyberá len deväť mapových polí, explicitne bez `raw_payload`.
- `src/services/decisionEngine.ts`: klientsky verdikt `green | orange | red | closed | unknown`, prahy vetra a nárazov podľa expozície, uzávera má samostatný stav, počasie staršie ako 12 hodín alebo bez kľúčovej teploty, vetra, zrážok či sneženia vracia `unknown`, zimné podmienky odporúčajú mačky, termosku a vrstvy.
- Ten istý modul poskytuje `getDefaultForecastDate()`: do 15:00 Europe/Bratislava dnes, od 15:00 zajtra.
- `src/services/mapGeoService.ts`: prevádza vrchy a verdikty na GeoJSON-like `FeatureCollection` bez závislosti od Leafletu.
- Testy: `npm test` (5 prípadov).
- Overenie: `npx tsc -b`, `npm run lint`, `npm run build` a `npm test` prešli.
- Rozhodnutie zohľadňuje aj čerstvosť fotky: bez fotky alebo pri fotke staršej ako 7 dní zhorší inak zelený verdikt na `orange`; pokojné zimné podmienky ostávajú zelené.

## 5. Etapa D
- `leaflet`, `react-leaflet`, `@types/leaflet` a `exifr` sú nainštalované.
- Aplikácia sa otvorí na celoobrazovkovej mobile-first mape Slovenska; výber dňa ponúka dnes, zajtra a +2 dni. Predvolený deň rešpektuje hranicu 15:00 Europe/Bratislava.
- Vrchy sú farebné podľa klientsky vypočítaného verdiktu. Filtre skrývajú chodníky s evidovanou uzáverou/dočasným obmedzením a zobrazujú vrchy nad oblačnosťou.
- Podklady: Mapy.com Outdoor s API kľúčom, povinným logom a atribúciou; pri chybe automatický fallback na OpenTopoMap. Freemap.sk Outdoor je voliteľná vrstva s atribúciou OSM, Freemap a odkazom na licencie terénnych dát.
- Klik na vrch otvorí existujúcu kartu rozšírenú o dynamický verdikt, inverziu, polohu voči oblakom, fotoreporty a upload formulár.
- Upload zmenšuje a konvertuje obrázok na WebP/JPEG prísne pod 2 MB; pred kompresiou extrahuje EXIF dátum a GPS. Presný čas sa uloží do `taken_at_exact`, iba ak EXIF obsahuje časové pásmo; `taken_at` ostáva `date`. Honeypot blokuje odoslanie formulára bez uloženia.
- Zápis fotografie používa existujúci `terrain-photos` bucket a existujúce RLS politiky. Nové tabuľky ani migrácie netreba; bucket/politiky sú definované v `supabase/schema.sql`.
- `VITE_MAPY_API_KEY` nie je momentálne v lokálnom `.env`; používateľ ho doplní lokálne. Bez neho je Mapy.com vo výbere vypnutá a fungujú podklady OpenTopoMap/Freemap. `.env` ostáva ignorovaný Gitom.
- Overenie: `npm test`, `npx tsc -b`, `npm run lint`, `npm run build` prešli. Produkčný build delí mapu a EXIF parser do samostatných chunkov.

## 6. Projektové zásady a ďalšie kroky

Projekt: Vite + React + strict TypeScript (bez `any`) + Supabase + GitHub Actions, rozpočet 0 €.
Biznis logika v `src/services/`, komponenty v `src/components/`. Texty pre používateľa po slovensky,
kód a komentáre anglicky. Schéma `supabase/schema.sql` je zdroj pravdy; iba spätne kompatibilné
migrácie. `SUPABASE_SERVICE_ROLE_KEY` len v Node skriptoch a GitHub Secrets. Pracuj na vetve `dev`.

Etapa D je hotová. Nasleduje Fáza 5 – finálny mobilný dizajn a UX, až po samostatnom schválení.
Pred produkčným vydaním ešte treba overiť na reálnom Supabase projekte migrácie 002 a 003, seed 85 vrchov,
bucket/RLS a end-to-end upload fotky; tieto vzdialené dáta neboli z lokálneho workspace menené.

## 7. Rozšírenie katalógu a budúce úlohy
- Katalóg bol rozšírený na 85 vrchov. Po doplnení súradníc doliny aplikovať migráciu 003 a znovu nasadiť seed pred spustením weather syncu.
- Overenie `npm run sync:weather -- --dry-run` so sieťovým prístupom spracovalo všetkých 85 vrchov v 8 dávkach (84 snapshotov v prvých siedmich dávkach a 7 v poslednej), bez 429 a bez databázového zápisu.
- Pre dodržanie horného limitu 85 (zo všetkých navrhnutých nových bodov by ich bolo 91) zostali na neskoršie doplnenie Kopské sedlo, Kláštorisko, Marhát, Žibrid, Vršatec a Zádielska planina.
- Budúca úloha pre rozhodovací semafor: „Pre dáta staršie ako 12 h a mladšie ako 48 h nezobrazovať `unknown`, ale ponechať vypočítaný semafor s výkričníkom / upozornením na staršiu predpoveď (> 12 h); `unknown` až nad 48 h alebo pri chýbajúcich dátach.“

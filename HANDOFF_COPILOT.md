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
- Etapy C, D: nezačaté.

## 2. Zmeny v Etape A
- `supabase/migrations/002_map_inversion_scaling.sql` (nový), `supabase/schema.sql` (doplnená rovnaká sekcia)
- `src/types/database.ts` (nové stĺpce, `sync_runs`, typy `ExposureTier`, `CloudPosition`, `SyncRunStatus`)
- `src/data/peaks-seed.json`, `scripts/seedPeaks.ts`
- `tsconfig.scripts.json` (nový) + referencia v `tsconfig.json`: `tsc -b` kontroluje aj skripty
- `src/components/LatestStartSection.tsx` (oprava lint varovania)

## 3. Etapa B
- `scripts/syncWeather.ts` dávkuje najviac 20 súradníc na požiadavku; peak a dolina zostávajú v rovnakej dávke.
- Modely sa spracúvajú oddelene s obmedzenou paralelizáciou, timeoutom a konečným exponenciálnym retry.
- `sync_runs` zaznamenáva prechod `running` -> `success | partial | failed`; `error_summary` neobsahuje URL požiadaviek ani tajomstvá.
- `src/services/inversionService.ts` používa teploty a vlhkosť na hladinách 925/850/700 hPa a oblačnosť pre prvé štyri dni. Pri chýbajúcich alebo rozporných dátach ponechá výsledok neistý.
- Seed dataset obsahuje 34 vrchov; nové záznamy sa nasadia spustením `npm run seed:peaks`.

## 4. Projektové zásady a ďalšie etapy

Projekt: Vite + React + strict TypeScript (bez `any`) + Supabase + GitHub Actions, rozpočet 0 €.
Biznis logika v `src/services/`, komponenty v `src/components/`. Texty pre používateľa po slovensky,
kód a komentáre anglicky. Schéma `supabase/schema.sql` je zdroj pravdy; iba spätne kompatibilné
migrácie. `SUPABASE_SERVICE_ROLE_KEY` len v Node skriptoch a GitHub Secrets. Pracuj na vetve `dev`.

Ďalšie: C = `getMapWeatherSummary(date)` bez `raw_payload`, `decisionEngine.ts`
(green | orange | red | closed | unknown; prahy podľa `exposure_tier`; zima bez silného vetra
a zrážok = green + zimná výbava; dáta staršie ako 12 h = unknown; neukladať do DB; predvolený deň
do 15:00 Europe/Bratislava dnes, potom zajtra), `mapGeoService.ts`, testy.
D = Leaflet mapa (Mapy.com Outdoor cez `VITE_MAPY_API_KEY`, fallback OpenTopoMap, voliteľne
Freemap.sk, atribúcie), filtre, upload fotiek (WebP/JPEG < 2 MB, EXIF, honeypot;
`taken_at` je date, presný čas ide do `taken_at_exact`). Potom STOP pred Fázou 5 (dizajn).

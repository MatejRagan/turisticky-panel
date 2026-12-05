# HANDOFF: turisticky-panel (stav k 5. 12. 2026)

## 1. Stav
- Vetva `dev`. Na GitHube bol pri príprave posledný commit `2bdb227` (blok 4.1).
- Fázy 1–3: hotové (sync počasia beží cez `.github/workflows/sync-weather.yml`).
- Fáza 4.2 + 4.3 (navigácia, panel vrchu): dodané ako `faza-4-2-4-3.zip`; over, že sú commitnuté.
- Etapa A: dodaná ako `etapa-a.zip`; po overení odškrtni:
  - [ ] migrácia 002 spustená v Supabase
  - [ ] `npm run seed:peaks` (24 vrchov)
  - [ ] `npx tsc -b`, `npm run build`
  - [ ] commit a push na `dev`
- Etapy B, C, D: nezačaté.

## 2. Zmeny v Etape A
- `supabase/migrations/002_map_inversion_scaling.sql` (nový), `supabase/schema.sql` (doplnená rovnaká sekcia)
- `src/types/database.ts` (nové stĺpce, `sync_runs`, typy `ExposureTier`, `CloudPosition`, `SyncRunStatus`)
- `src/data/peaks-seed.json`, `scripts/seedPeaks.ts`
- `tsconfig.scripts.json` (nový) + referencia v `tsconfig.json`: `tsc -b` kontroluje aj skripty
- `src/components/LatestStartSection.tsx` (oprava lint varovania)

## 3. Ďalší krok: Etapa B
Batch sync a inverzia v `scripts/syncWeather.ts`, potom 10–15 nových vrchov.

## 4. Zadanie pre GitHub Copilot

Projekt: Vite + React + strict TypeScript (bez `any`) + Supabase + GitHub Actions, rozpočet 0 €.
Biznis logika v `src/services/`, komponenty v `src/components/`. Texty pre používateľa po slovensky,
kód a komentáre anglicky. Schéma `supabase/schema.sql` je zdroj pravdy; iba spätne kompatibilné
migrácie. `SUPABASE_SERVICE_ROLE_KEY` len v Node skriptoch a GitHub Secrets. Pracuj na vetve `dev`.

Úloha (Etapa B):
1. `scripts/syncWeather.ts`: Open-Meteo multi-location batching (20–25 bodov na request, čiarkou
   oddelené `latitude`, `longitude`, `elevation`), obmedzená paralelizácia, timeout, konečný retry
   s exponenciálnym backoffom (429, 5xx). Zlyhaná dávka alebo model nesmie zmazať ostatné dáta.
   Over limity Open-Meteo pre viac lokalít v aktuálnej dokumentácii.
2. Zapisuj `sync_runs` (running -> success | partial | failed). `error_summary` je verejne čitateľný.
3. Inverzia a poloha voči oblačnosti ako čisté funkcie v `src/services/`, na prvé 3–4 dni:
   `cloud_cover_low/mid/high`, relatívna vlhkosť na 925/850/700 hPa, preferuj ICON, krížová kontrola
   ECMWF. Over, ktoré premenné modely reálne vracajú (`--probe`). Pri neistote `uncertain` / null.
   Pozn.: parameter `elevation` teploty pravdepodobne len výškovo prepočítava, takže samotný rozdiel
   T_vrch - T_dolina inverziu nemusí zachytiť; over a použi teploty na tlakových hladinách.
4. Testy logiky, `npx tsc -b`, `npm run build`, `npm run sync:weather -- --dry-run`.

Ďalej: C = `getMapWeatherSummary(date)` bez `raw_payload`, `decisionEngine.ts`
(green | orange | red | closed | unknown; prahy podľa `exposure_tier`; zima bez silného vetra
a zrážok = green + zimná výbava; dáta staršie ako 12 h = unknown; neukladať do DB; predvolený deň
do 15:00 Europe/Bratislava dnes, potom zajtra), `mapGeoService.ts`, testy.
D = Leaflet mapa (Mapy.com Outdoor cez `VITE_MAPY_API_KEY`, fallback OpenTopoMap, voliteľne
Freemap.sk, atribúcie), filtre, upload fotiek (WebP/JPEG < 2 MB, EXIF, honeypot;
`taken_at` je date, presný čas ide do `taken_at_exact`). Potom STOP pred Fázou 5 (dizajn).

# HANDOFF — Turistický panel („Rozhodovací panel pred túrou“)

**Stav:** v1.0 je nasadená a funkčná naživo (GitHub Pages)  
**Posledná aktualizácia:** 2026-12-05  
**Živá URL:** `https://matejragan.github.io/turisticky-panel/`  
**Aktívna vývojová vetva:** `dev` (produkcia beží na `main`)

---

## 1. Účel projektu
Mobile-first rozhodovacia aplikácia pre turistiku na Slovensku. Používateľ má do 5 sekúnd vidieť:
- semafor podmienok (`green`, `orange`, `red`, `closed`, `unknown`),
- porovnanie **Vrchol vs. Dolina** a detekciu teplotnej inverzie / oblačnosti,
- sezónne uzávery chodníkov, najneskorší bezpečný štart, odporúčanú výbavu a zhodu modelov,
- živé fotoreporty od turistov a webkamery.

---

## 2. Technický stack a architektúra
- **Frontend:** React, TypeScript, Vite, Leaflet (`MapPage.tsx`, `PeakPanel.tsx`, `PeakSearchBox.tsx`, `PhotoReportsSection.tsx`, `WebcamsSection.tsx`, `useMapTheme.ts`).
- **Mapové podklady:** Mapy.com Outdoor (vyžaduje `VITE_MAPY_API_KEY`), OpenTopoMap, Freemap.sk.
- **Backend & Databáza:** Supabase (PostgreSQL + RLS + Storage bucket pre fotoreporty).
- **Dáta a Sync:**
  - Katalóg **85 slovenských vrchov** (vrátane Polonín, Vihorlatu, Slovenského raja, Tatier, Fatier a západného/stredného Slovenska) v `peaks-seed.json` + `scripts/seedPeaks.ts`.
  - Automatický zber počasia z Open-Meteo (ICON, ECMWF, GFS) cez `scripts/syncWeather.ts` (batchovanie súradníc vrcholov aj dolín) a GitHub Actions (`.github/workflows/sync-weather.yml`).
- **CI/CD:** `.github/workflows/deploy.yml` pri pushi na `main` builduje aplikáciu s `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_MAPY_API_KEY` (uložené v GitHub Repository Secrets) a publikuje na GitHub Pages.

---

## 3. Čo je hotové (v1.0)
- **Databázové migrácie aplikované v Supabase:** vrátane `002_map_inversion_scaling.sql` a `003_peak_valley_coordinates.sql` (`valley_lat`, `valley_lon`, `valley_elevation_m`).
- **85 vrchov** naseedovaných do Supabase a zosynchronizovaných s Open-Meteo.
- **Dizajn Fázy 5 (Garmin/Suunto outdoor vibe + Apple HIG čistota):**
  - Vstupná sklenená obrazovka (Koncept B) → plynulý prechod do živého mapového kokpitu (Koncept A).
  - Automatický + ručný Light/Dark režim so stlmením mapových dlaždíc v Dark Mode.
  - Anti-overlap HUD rozloženie pre desktop aj mobil (zbalený bottom sheet).
  - Zoom-aware značky vrchov (bodky pri oddialení, sklenené pilulky s teplotou pri priblížení).
  - Okamžitý Search box bez diakritiky s `flyTo` animáciou.
  - Karta vrchu s porovnaním Vrchol vs. Dolina, SVG profilom inverzie, 7-dňovým výhľadom, webkamerami a fotoreportmi (kompresia < 2 MB, EXIF, honeypot, karusel + fullscreen lightbox).

---

## 4. Workflow pre budúci vývoj (pravidlá pre AI a vývojára)
1. **Vždy pracuj na vetve `dev`** – nikdy priamo na `main`. Verejný web ostáva celý čas funkčný bez výpadku.
2. **Pred commitom vždy over:** `npx tsc -b`, `npm run lint`, `npm test`, `npm run build` (a pri zmene vrchov aj `npm run check:domain`).
3. **Bezpečnosť:** `.env` nikdy necommitovať do Gitu; v prehliadači používať výhradne `VITE_SUPABASE_ANON_KEY` (nikdy `SERVICE_ROLE_KEY`).
4. **Spätná kompatibilita DB:** Nemaž ani nepremenúvaj existujúce stĺpce v Supabase bez toho, aby si najprv prispôsobil produkčný kód na `main`.
5. **Nasadenie novej verzie:**
   ```bash
   git add -A && git commit -m "..." && git push origin dev
   git switch main && git merge dev --no-edit && git push origin main && git switch dev

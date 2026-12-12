# Rozhodovací panel pred túrou

Rozhodovací panel pred túrou pomáha turistom vybrať si vrchol podľa počasia, denného svetla a aktuálnych podmienok. Katalóg slovenských pohorí spája mapu, horskú predpoveď, fotoreporty a redakčný obsah o jednotlivých vrcholoch.

## Funkcie

- Mapa vrcholov s filtrom pohoria, dĺžky túry, uzáver a vrcholov nad oblačnosťou.
- Režim **Podmienky** na rýchle posúdenie túry a režim **Objavuj** s fotografickými kartami vrcholov.
- Denné počasie v turistickom okne 08:00–16:00 pre vrchol aj referenčnú dolinu.
- Odhad teplotnej inverzie a polohy oblačnosti z modelov ICON, ECMWF a GFS spolu s ukazovateľom ich zhody.
- Časová os denného svetla a prispôsobiteľný najneskorší bezpečný štart.
- Odporúčaná výbava podľa počasia a typu terénu.
- Fotoreporty s extrakciou EXIF údajov, kompresiou obrázkov a upozornením na staršie fotografie.
- Hero fotografie s licenciou a kreditom, zaujímavosti o vrcholoch a odkazy na turistické mapy.

## Technológie a architektúra

- **Frontend:** React, TypeScript, Vite, Leaflet a React Leaflet.
- **Dáta a autentifikácia:** Supabase, PostgreSQL, Row Level Security.
- **Počasie:** Open-Meteo; pravidelnú synchronizáciu spúšťa GitHub Actions.
- **Nasadenie:** GitHub Actions a statický hosting.
- Doménové výpočty a prístup k dátam sú v `src/services/`, rozhranie v `src/components/`, schéma a migrácie v `supabase/` a prevádzkové skripty v `scripts/`.

## Lokálne spustenie

Požiadavky: Node.js 20 alebo novší a npm.

```sh
npm install
cp .env.example .env
```

Doplň premenné do `.env`:

| Premenná | Účel |
| --- | --- |
| `VITE_SUPABASE_URL` | URL Supabase projektu |
| `VITE_SUPABASE_ANON_KEY` | Verejný anon kľúč pre aplikáciu |
| `VITE_MAPY_API_KEY` | Voliteľný kľúč pre vrstvu Mapy.com Outdoor |
| `SUPABASE_SERVICE_ROLE_KEY` | Iba pre lokálne serverové seed/weather skripty; nikdy ho nevkladaj do frontendu |

Spustenie vývojového servera:

```sh
npm run dev
```

## CLI príkazy

```sh
# Skontrolovať seed katalógu bez zápisu do databázy
npm run seed:peaks -- --validate-only

# Zapísať vrcholy do Supabase (vyžaduje service role kľúč)
npm run seed:peaks

# Nájsť legálne licencované hero fotografie na Wikimedia Commons
npm run fetch:hero-photos
npm run fetch:hero-photos -- --force

# Stiahnuť a uložiť predpoveď počasia
npm run sync:weather
npm run sync:weather -- --dry-run
npm run sync:weather -- --probe

# Kontroly doménových výpočtov a kvality kódu
npm run check:domain
npm test
npm run lint
npm run build
```

Skript `fetch:hero-photos` ponecháva existujúce ručné fotografie. Prepínač `--force` dovolí ich opätovné vyhľadanie; výsledok aj kredit/licencia sa ukladajú do `src/data/peaks-seed.json`. Pred nasadením seed dát v Supabase aplikuj migrácie v poradí. Kľúče service role patria iba do lokálneho prostredia alebo GitHub Secrets.

## Obsah a atribúcia

Fotografie získané z Wikimedia Commons sa ukladajú s autorom a skráteným názvom licencie z metadát súboru. Pri publikovaní zachovaj atribúciu a podmienky konkrétnej licencie. Fotografie a zaujímavosti možno upraviť ručne v `src/data/peaks-seed.json`; po úprave spusti validáciu seed dát.

# PROJECT_SPEC.md — Slovenský turistický web („Rozhodovací panel pred túrou“)

> **Účel dokumentu:** Kompletná technická a produktová špecifikácia pre vývoj MVP verzie projektu. Súbor je štruktúrovaný tak, aby slúžil ako priamy kontext pre AI nástroje (Claude, Gemini Pro, GitHub Copilot) aj ako základná dokumentácia v koreni GitHub repozitára.

---

## 1. Kontext, vízia a cieľ produktu

* **Typ produktu:** Dátový agregátor a rozhodovací nástroj pred túrou (*Pre-hike Dashboard* / „Waze pre turistov“). Nejde o ďalšiu sociálnu sieť ani fotogalériu.
* **Hlavný cieľ:** Pomôcť turistovi na Slovensku **do 5 sekúnd** rozhodnúť sa, či a s akou výbavou ísť na konkrétny vrch.
* **Rozsah MVP:** 20 – 30 najfrekventovanejších vrchov (**Vysoké Tatry, Nízke Tatry, Malá Fatra, Veľká Fatra**), primárny fokus na prechodné a zimné obdobie (**október – máj**).
* **Rozpočet:** Striktne **0 €** (výhradne free-tier služby, open-source knižnice, OpenStreetMap, bezplatné meteo API).
* **Aktuálna priorita:** Najprv stabilná architektúra, dátové toky, výpočty a funkčné jadro na GitHub Pages. Vizuálny dizajn a finálne mobilné UI/UX sa riešia až po overení funkčnosti.

### Konkurencia a diera na trhu
| Konkurencia | Silná stránka | Slabina, ktorú riešime |
|---|---|---|
| **Mapy.cz** | Silné mapové podklady | Fotky sú „pekné spomienky“, nie prehľadný aktuálny stav terénu |
| **Facebook skupiny** | Reálne hlásenia z terénu | Neprehľadné, príspevky po 2 dňoch zapadnú v šume |
| **Hiking.sk** | Obsah a tradícia | Zastarané rozhranie, zlá použiteľnosť na mobile |
| **Windy / Meteoblue / SHMÚ** | Presné meteorologické dáta | Pre bežného turistu zložité na čítanie (najmä výškové profily a inverzia) |

* **Naša výhoda:** Spojenie presného počasia pre nadmorskú výšku vrchu, zrozumiteľného verdiktu o inverzii a čerstvých fotiek terénu na jednej karte vrchu.

---

## 2. Architektúra systému (JAMstack)

Web beží ako statická aplikácia na **GitHub Pages** (`<nick>.github.io/<repo>`). Keďže GitHub Pages nevie spúšťať backend a meteo API (najmä MET Norway) vyžadujú serverovú hlavičku `User-Agent`, zber a prepočet dát beží automaticky na pozadí cez **GitHub Actions** a hotové výsledky sa ukladajú do **Supabase**.

### Prečo táto architektúra
1. **Rýchlosť do 5 sekúnd:** Používateľ nečaká na odpovede externých meteo serverov ani na prepočty tlakových hladín – načíta hotový záznam z DB.
2. **Ochrana pred limitmi API:** Bez ohľadu na počet návštevníkov webu dostanú externé API len jeden dopyt za 2 hodiny.
3. **Pripravenosť na škálovanie:** Supabase má zabudovanú autentifikáciu (budúci turistický denník) aj Edge Functions (budúce e-mailové alarmy).

---

## 3. Technologický stack, prostredie a práca s AI

### Vývojové prostredie a nástroje
| Vrstva | Technológia | Účel a poznámka | Náklady |
|---|---|---|---|
| **IDE & Runtime** | Visual Studio Code + Node.js (LTS) | Lokálny vývoj, terminál, integrovaný Copilot | 0 € |
| **Verzovanie & Zálohy** | Git + GitHub | Vetva `main` (produkcia/Pages), vetva `dev` (vývoj) | 0 € |
| **Jazyk & Framework** | TypeScript (strict) + React + Vite | Jednotný jazyk pre frontend aj Node.js skripty | 0 € |
| **Databáza & Storage** | Supabase (PostgreSQL + Storage) | Relačné dáta, RLS práva, ukladanie WebP fotiek | 0 € |
| **CI/CD & Cron** | GitHub Actions | Automatický deploy webu + pravidelný zber počasia | 0 € |
| **Klientske knižnice** | `leaflet`, `suncalc`, `exifr`, `@supabase/supabase-js` | Open-source, bez platených API kľúčov | 0 € |

---

## 4. Špecifikácia kľúčových funkcií a doménovej logiky

### A. Počasie priamo pre vrch + Index zhody modelov
* Zjednotená predpoveď (vrch vs. dolina) + Index zhody modelov + rozbaľovací detail jednotlivých modelov.
* Dolina vs. Vrch: Porovnanie pocitovej teploty (*windchill*) v bode štartu a na vrchole + odporúčanie výbavy.

### B. Inverzia – pod oblakmi, v nich alebo nad nimi
* Výpočet z vertikálneho profilu teploty, vlhkosti a oblačnosti -> jasná ikona a ľudská veta.

### C. Vizuálny stav terénu (Fotky, semafor a sezónny archív)
* **Semafor čerstvosti:** Zelená (0–3 dni), Oranžová (4–7 dní), Sivá (staršie ako 7 dní alebo bez fotky).
* **Sezónny archív (fallback):** Pri fotke staršej ako 14 dní sa zobrazia archívne fotky z rovnakého mesiaca čiernobielo + výrazný varovný banner.
* **Nahrávanie bez trenia:** Bez registrácie, EXIF extrakcia (GPS + dátum), klientská kompresia do WebP/JPEG (< 2 MB), rýchle klikateľné tagy (`sneh`, `ľad`, `blato`, `nutné mačky`, `sucho`, `silný vietor`).

### D. Bezpečnosť, svetlo v doline a filtre
* Sezónne uzávery chodníkov z DB (formát `MM-DD`), výstrahy HZS a právny disclaimer.
* Matematický výpočet západu slnka/súmraku cez `suncalc` -> jeden údaj: **„Štart bez čelovky najneskôr o XX:XX“**.
* Filtre nad mapou („Kde je dnes nad oblakmi?“, „Otvorené v zime“, „Čerstvá fotka do 3 dní“) a najbližšie webkamery.

---

## 5. Inštrukcie pre AI asistenta
1. Postupuj podľa fáz a nepredbiehaj do dizajnu (Fáza 5), kým nie je hotová funkčnosť (Fáza 4).
2. Píš striktný TypeScript bez `any`, oddeľuj biznis logiku (`src/services/`, `scripts/`) od React komponentov (`src/components/`).
3. Nikdy nehardkoduj API kľúče (`import.meta.env.VITE_*` pre frontend, `process.env.*` pre Node skripty).
4. Používateľské texty v slovenčine, kód a komentáre v angličtine.

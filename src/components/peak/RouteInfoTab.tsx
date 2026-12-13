import { ExternalLink, Mountain } from 'lucide-react';
import type { PeakRow } from '../../types/database';
import { extractPeakFunFacts, mapyComPeakUrl, TERRAIN_LABELS } from '../../services/presentationUtils';
import { PeakHeroPlaceholder } from './PeakHeroPlaceholder';

export function RouteInfoTab({ peak }: { peak: PeakRow }) {
  const facts = extractPeakFunFacts(peak.fun_facts);

  return (
    <div className="tab-content route-content" role="tabpanel" key="route">
      <figure className="route-hero-image">
        {peak.hero_image_url ? <img src={peak.hero_image_url} alt={`Vrchol ${peak.name}`} /> : <PeakHeroPlaceholder />}
        {(peak.hero_image_caption || peak.hero_image_credit) && (
          <figcaption>
            {peak.hero_image_caption && <span>{peak.hero_image_caption}</span>}
            {peak.hero_image_credit && <small>Foto: {peak.hero_image_credit}</small>}
          </figcaption>
        )}
      </figure>

      <section className="glass-tile route-card">
        <div className="tile-heading">
          <div>
            <small>TRASA</small>
            <h3>Praktické informácie</h3>
          </div>
          <Mountain size={20} />
        </div>
        <dl className="route-facts">
          <div>
            <dt>Nástupný bod</dt>
            <dd>{peak.starting_point_name}</dd>
          </div>
          <div>
            <dt>Vzdialenosť</dt>
            <dd>{peak.distance_km} km</dd>
          </div>
          <div>
            <dt>Výstup / zostup</dt>
            <dd>{peak.ascent_minutes} / {peak.descent_minutes} min</dd>
          </div>
          <div>
            <dt>Prevýšenie</dt>
            <dd>+{peak.peak_elevation_m - peak.valley_elevation_m} m</dd>
          </div>
          <div>
            <dt>Typ terénu</dt>
            <dd>{TERRAIN_LABELS[peak.exposure_tier]}</dd>
          </div>
          <div>
            <dt>Sezónna uzávera</dt>
            <dd>
              {peak.seasonal_closure_start && peak.seasonal_closure_end
                ? `${peak.seasonal_closure_start} – ${peak.seasonal_closure_end}${peak.seasonal_closure_note ? ` · ${peak.seasonal_closure_note}` : ''}`
                : peak.seasonal_closure_note ?? 'Nie je zaznamenaná'}
            </dd>
          </div>
        </dl>
        <a
          className="route-map-button"
          href={mapyComPeakUrl(peak)}
          target="_blank"
          rel="noreferrer"
        >
          Otvoriť trasu v Mapy.com
          <ExternalLink size={16} />
        </a>
      </section>

      <section className="glass-tile fun-facts">
        <small>OBJAVTE VIAC</small>
        <h3>Top 5 zaujímavostí</h3>
        {facts.length ? (
          <ol>
            {facts.map((fact, index) => (
              <li key={`${fact.title}-${index}`}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <strong>{fact.title}</strong>
                  <p>{fact.text}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p>Zaujímavosti o tomto vrchu pripravujeme.</p>
        )}
      </section>
    </div>
  );
}

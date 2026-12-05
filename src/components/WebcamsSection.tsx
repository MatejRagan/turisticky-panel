import { useCallback } from 'react';
import { useAsync } from '../hooks/useAsync';
import { isWebUrl } from '../services/urlUtils';
import { getWebcamsForPeak } from '../services/webcamsService';
import { AsyncContent } from './AsyncContent';

export function WebcamsSection({ peakId }: { peakId: string }) {
  const load = useCallback(() => getWebcamsForPeak(peakId), [peakId]);
  const { state, reload } = useAsync(load);

  return (
    <section aria-labelledby="webcams-heading">
      <h3 id="webcams-heading">Webkamery</h3>
      <AsyncContent state={state} onRetry={reload}>
        {(webcams) => {
          const valid = webcams.filter((cam) => isWebUrl(cam.stream_url));
          if (valid.length === 0) return <p>K tomuto vrchu zatiaľ nemáme webkameru.</p>;
          return (
            <div className="webcam-grid">
              {valid.map((cam) => (
                <a className="webcam-card" key={cam.id} href={cam.stream_url} target="_blank" rel="noreferrer">
                  {cam.thumbnail_url && isWebUrl(cam.thumbnail_url) ? <img src={cam.thumbnail_url} alt={`Náhľad webkamery ${cam.name}`} loading="lazy" /> : <span className="webcam-placeholder" aria-hidden="true">◉</span>}
                  <span><strong>{cam.name}</strong><small>{cam.provider}{cam.elevation_m ? ` · ${cam.elevation_m} m` : ''}</small></span>
                  <span aria-hidden="true">↗</span>
                </a>
              ))}
            </div>
          );
        }}
      </AsyncContent>
    </section>
  );
}

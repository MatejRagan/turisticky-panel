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
            <ul>
              {valid.map((cam) => (
                <li key={cam.id}>
                  <a href={cam.stream_url} target="_blank" rel="noreferrer">
                    {cam.name}
                  </a>{' '}
                  ({cam.provider}
                  {cam.elevation_m ? `, ${cam.elevation_m} m` : ''})
                </li>
              ))}
            </ul>
          );
        }}
      </AsyncContent>
    </section>
  );
}

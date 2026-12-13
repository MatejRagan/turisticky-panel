import { useEffect, useRef } from 'react';
import 'mapbox-gl/dist/mapbox-gl.css';
import { createSlovakiaIntro } from '../../services/slovakiaIntroService';

export function MapboxFlythroughIntro({ onFinish, isManualReplay = false }: { onFinish: () => void; isManualReplay?: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onFinishRef = useRef(onFinish);

  useEffect(() => { onFinishRef.current = onFinish; }, [onFinish]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reducedMotion && !isManualReplay) {
      onFinishRef.current();
      return undefined;
    }
    try {
      const controller = createSlovakiaIntro(container, {
        onComplete: () => onFinishRef.current(),
        reducedMotion,
      });
      if (!controller) {
        onFinishRef.current();
        return undefined;
      }
      return () => controller.destroy();
    } catch {
      container.replaceChildren();
      onFinishRef.current();
      return undefined;
    }
  }, [isManualReplay]);

  return <div ref={containerRef} className="mapbox-intro-host" aria-label="Filmový 3D prelet ponad slovenské vrchy" role="region" />;
}

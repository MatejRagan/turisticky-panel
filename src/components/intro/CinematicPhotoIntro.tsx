import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { PeakRow } from '../../types/database';
import { computeIntroFrame, getIntroScenes, INTRO_DURATION_MS } from '../../services/introSequenceService';

const PRELOAD_TIMEOUT_MS = 1_200;
const SKIP_FADE_MS = 260;

export function CinematicPhotoIntro({ onFinish, peaks, isManualReplay = false }: { onFinish: () => void; peaks: PeakRow[]; isManualReplay?: boolean }) {
  const scenes = useMemo(() => getIntroScenes(peaks), [peaks]);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const sceneRefs = useRef<Array<HTMLImageElement | null>>([]);
  const cloudsRef = useRef<HTMLDivElement | null>(null);
  const finishRef = useRef(onFinish);
  const frameRef = useRef<number>(0);
  const timeoutRef = useRef<number>(0);
  const completedRef = useRef(false);

  useEffect(() => { finishRef.current = onFinish; }, [onFinish]);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    window.cancelAnimationFrame(frameRef.current);
    window.clearTimeout(timeoutRef.current);
    finishRef.current();
  }, []);

  const skip = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    window.cancelAnimationFrame(frameRef.current);
    if (overlayRef.current) overlayRef.current.classList.add('is-skipping');
    timeoutRef.current = window.setTimeout(() => finishRef.current(), SKIP_FADE_MS);
  }, []);

  useEffect(() => {
    if (!isManualReplay && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return undefined;
    }
    completedRef.current = false;
    let disposed = false;
    const images = scenes.slice(0, 2).map((scene) => {
      const image = new Image();
      image.src = scene.imageUrl;
      return image;
    });
    let loaded = 0;
    let startedAt = 0;
    let hasStarted = false;

    const animate = (now: number) => {
      if (disposed || completedRef.current) return;
      if (!startedAt) startedAt = now;
      const elapsed = now - startedAt;
      const frame = computeIntroFrame(elapsed);
      const finalDissolve = Math.max(0, Math.min(1, (elapsed - 9_600) / 1_200));
      sceneRefs.current.forEach((image, index) => {
        if (image) {
          image.style.opacity = (frame.sceneOpacities[index] ?? 0).toFixed(3);
          const still = isManualReplay && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          image.style.transform = still ? 'scale(1.04)' : `scale(${(1.04 + Math.min(elapsed / INTRO_DURATION_MS, 1) * 0.1).toFixed(3)}) translate3d(${(Math.sin(elapsed / 2300 + index) * 1.1).toFixed(2)}%, ${(Math.cos(elapsed / 2700 + index) * 0.8).toFixed(2)}%, 0)`;
        }
      });
      if (cloudsRef.current) cloudsRef.current.style.opacity = frame.cloudOpacity.toFixed(3);
      if (overlayRef.current && elapsed > 9_600) overlayRef.current.style.backgroundColor = `rgba(24, 37, 31, ${(1 - finalDissolve).toFixed(3)})`;
      if (frame.finished) { finish(); return; }
      frameRef.current = window.requestAnimationFrame(animate);
    };

    const start = () => {
      if (disposed || completedRef.current || hasStarted) return;
      hasStarted = true;
      window.clearTimeout(timeoutRef.current);
      if (overlayRef.current) overlayRef.current.classList.add('is-playing');
      frameRef.current = window.requestAnimationFrame(animate);
    };
    const checkReady = () => {
      loaded += 1;
      if (loaded === images.length) start();
    };
    images.forEach((image) => {
      if (image.complete) checkReady();
      else { image.addEventListener('load', checkReady, { once: true }); image.addEventListener('error', checkReady, { once: true }); }
    });
    timeoutRef.current = window.setTimeout(start, PRELOAD_TIMEOUT_MS);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameRef.current);
      window.clearTimeout(timeoutRef.current);
      images.forEach((image) => { image.onload = null; image.onerror = null; });
    };
  }, [finish, isManualReplay, scenes]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); skip(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [skip]);

  return (
    <div ref={overlayRef} className={`photo-intro-overlay${isManualReplay ? ' is-manual' : ''}`} role="region" aria-label="Filmový prelet ponad slovenské hory">
      <div className="photo-intro-scenes" aria-hidden="true">
        {scenes.map((scene, index) => <img key={scene.slug} ref={(node) => { sceneRefs.current[index] = node; }} src={scene.imageUrl} alt="" decoding="async" fetchPriority={index === 0 ? 'high' : 'auto'} />)}
      </div>
      <div className="photo-intro-atmosphere" aria-hidden="true" />
      <div ref={cloudsRef} className="photo-intro-cloud-finale" aria-hidden="true" />
      <button type="button" className="photo-intro-skip" onClick={skip}>Preskočiť</button>
    </div>
  );
}

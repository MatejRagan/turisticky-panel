import type { PeakRow } from '../types/database';

export interface IntroScene {
  readonly slug: string;
  readonly name: string;
  readonly imageUrl: string;
}

export const INTRO_SCENE_SLUGS = ['devinska-kobyla', 'velky-rozsutec', 'krivan', 'lomnicky-stit', 'dumbier', 'sninsky-kamen'] as const;
export const INTRO_DURATION_MS = 10_800;
export const INTRO_CLOUD_START_MS = 9_000;
const SCENE_STEP_MS = 1_680;
const SCENE_FADE_MS = 980;

export function getIntroScenes(peaks: readonly Pick<PeakRow, 'slug' | 'name' | 'hero_image_url'>[]): IntroScene[] {
  return INTRO_SCENE_SLUGS.flatMap((slug) => {
  const peak = peaks.find((item) => item.slug === slug);
  return peak?.hero_image_url ? [{ slug, name: peak.name, imageUrl: peak.hero_image_url }] : [];
});
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const amount = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return amount * amount * (3 - 2 * amount);
}

export interface IntroFrame {
  readonly sceneOpacities: readonly number[];
  readonly cloudOpacity: number;
  readonly finished: boolean;
}

export function computeIntroFrame(elapsedMs: number, sceneCount = INTRO_SCENE_SLUGS.length): IntroFrame {
  const elapsed = Math.max(0, elapsedMs);
  const sceneOpacities = Array.from({ length: sceneCount }, (_, index) => {
    const start = index * SCENE_STEP_MS;
    const fadeIn = smoothstep(start, start + SCENE_FADE_MS, elapsed);
    const fadeOut = 1 - smoothstep(start + SCENE_STEP_MS + 320, start + SCENE_STEP_MS + SCENE_FADE_MS + 320, elapsed);
    return Math.max(0, Math.min(fadeIn, fadeOut)) * (1 - smoothstep(9_600, INTRO_DURATION_MS, elapsed));
  });
  return {
    sceneOpacities,
    cloudOpacity: smoothstep(INTRO_CLOUD_START_MS, 9_850, elapsed) * (1 - smoothstep(10_050, INTRO_DURATION_MS, elapsed)),
    finished: elapsed >= INTRO_DURATION_MS,
  };
}


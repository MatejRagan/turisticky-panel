import type { DescentMotion } from '../../hooks/useDescent';

/**
 * Three-layer fractal cloud veil rendered over the detail panel during open/close transitions.
 * Animates exclusively transform + opacity (compositor-only, 60 fps) and unmounts completely when idle.
 * Parent container must have `position: relative | absolute`, `overflow: hidden`, and `data-motion={motion}`.
 */
export function DescentVeil({ motion }: { motion: DescentMotion }) {
  if (motion === 'idle') return null;
  return (
    <div className="descent-veil" aria-hidden="true">
      <i />
      <i />
      <i />
    </div>
  );
}

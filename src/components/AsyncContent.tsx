import type { ReactNode } from 'react';
import type { AsyncState } from '../hooks/useAsync';

interface Props<T> {
  state: AsyncState<T>;
  onRetry: () => void;
  children: (data: T) => ReactNode;
}

export function AsyncContent<T>({ state, onRetry, children }: Props<T>) {
  if (state.status === 'loading') return <p role="status">Načítavam…</p>;
  if (state.status === 'error') {
    return (
      <div role="alert">
        <p>Údaje sa nepodarilo načítať.</p>
        <p>
          <small>{state.message}</small>
        </p>
        <button type="button" onClick={onRetry}>
          Skúsiť znova
        </button>
      </div>
    );
  }
  return <>{children(state.data)}</>;
}

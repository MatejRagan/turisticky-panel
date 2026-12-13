interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

/** Lightweight in-memory TTL cache with in-flight promise deduplication. */
export class TtlCache<K, V> {
  private readonly ttlMs: number;
  private readonly store = new Map<K, CacheEntry<V>>();
  private readonly inFlight = new Map<K, Promise<V>>();

  constructor(ttlMs: number) {
    this.ttlMs = ttlMs;
  }

  get(key: K, now: number = Date.now()): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (now >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: K, value: V, now: number = Date.now()): void {
    this.store.set(key, { value, expiresAt: now + this.ttlMs });
  }

  async getOrLoad(key: K, loader: () => Promise<V>, now: number = Date.now()): Promise<V> {
    const cached = this.get(key, now);
    if (cached !== undefined) return cached;

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const promise = loader().then(
      (value) => {
        this.inFlight.delete(key);
        this.set(key, value);
        return value;
      },
      (error: unknown) => {
        this.inFlight.delete(key);
        throw error;
      },
    );
    this.inFlight.set(key, promise);
    return promise;
  }

  delete(key: K): void {
    this.store.delete(key);
    this.inFlight.delete(key);
  }

  clear(): void {
    this.store.clear();
    this.inFlight.clear();
  }
}

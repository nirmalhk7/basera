export class TtlCache<Key, Value> {
  private readonly entries = new Map<Key, { value: Value; expiresAt: number }>();
  private readonly inFlight = new Map<Key, Promise<Value>>();

  constructor(private readonly capacity: number) {}

  set(key: Key, value: Value, ttlMs: number): void {
    const now = Date.now();
    for (const [cachedKey, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(cachedKey);
    }
    if (this.entries.size >= this.capacity) {
      const oldest = this.entries.keys().next();
      if (!oldest.done) this.entries.delete(oldest.value);
    }
    this.entries.set(key, { value, expiresAt: now + ttlMs });
  }

  async getOrLoad(
    key: Key,
    load: () => Promise<Value>,
    ttl: number | ((value: Value) => number),
    onStore?: (value: Value) => void,
  ): Promise<Value> {
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt > Date.now()) return entry.value;
    if (entry) this.entries.delete(key);

    const active = this.inFlight.get(key);
    if (active) return active;

    const pending = load()
      .then((value) => {
        if (this.inFlight.get(key) === pending) {
          this.set(key, value, typeof ttl === "number" ? ttl : ttl(value));
          onStore?.(value);
        }
        return value;
      })
      .finally(() => {
        if (this.inFlight.get(key) === pending) this.inFlight.delete(key);
      });
    this.inFlight.set(key, pending);
    return pending;
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }
}

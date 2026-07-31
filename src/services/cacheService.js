export const DEFAULT_TTL_MS = 60_000;

/**
 * A small generic TTL cache backed by a Map. Not analytics-specific.
 *
 * Expiry is tracked as an absolute timestamp (Date.now() + ttlMs) rather than
 * with setTimeout. A timer would keep the Node process alive (bad for a
 * server, and it interferes with Jest teardown by leaving handles open) and
 * would fire even for entries nobody ever reads again. Checking the expiry
 * lazily on `get` is simpler and has no background cost.
 */
export class TTLCache {
  #store = new Map();

  get(key) {
    const entry = this.#store.get(key);
    if (!entry) {
      return undefined;
    }
    if (Date.now() >= entry.expiresAt) {
      this.#store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value, ttlMs = DEFAULT_TTL_MS) {
    this.#store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  delete(key) {
    this.#store.delete(key);
  }

  deletePrefix(prefix) {
    for (const key of this.#store.keys()) {
      if (key.startsWith(prefix)) {
        this.#store.delete(key);
      }
    }
  }

  clear() {
    this.#store.clear();
  }

  get size() {
    return this.#store.size;
  }
}

const cache = new TTLCache();

export default cache;

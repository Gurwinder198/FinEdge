import { TTLCache } from '../../src/services/cacheService.js';

describe('TTLCache', () => {
  it('returns a stored value on get', () => {
    const cache = new TTLCache();
    cache.set('a', 1, 1000);
    expect(cache.get('a')).toBe(1);
  });

  it('returns undefined once the TTL has elapsed', async () => {
    const cache = new TTLCache();
    cache.set('a', 1, 20);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(cache.get('a')).toBeUndefined();
  });

  it('actually removes an expired entry rather than just hiding it', async () => {
    const cache = new TTLCache();
    cache.set('a', 1, 20);
    expect(cache.size).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 40));
    cache.get('a');
    expect(cache.size).toBe(0);
  });

  it('deletePrefix removes only matching keys', () => {
    const cache = new TTLCache();
    cache.set('summary:1', 'a', 1000);
    cache.set('summary:2', 'b', 1000);
    cache.set('monthly:1', 'c', 1000);

    cache.deletePrefix('summary:');

    expect(cache.get('summary:1')).toBeUndefined();
    expect(cache.get('summary:2')).toBeUndefined();
    expect(cache.get('monthly:1')).toBe('c');
  });

  it('clear empties the cache', () => {
    const cache = new TTLCache();
    cache.set('a', 1, 1000);
    cache.set('b', 2, 1000);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.get('a')).toBeUndefined();
  });
});

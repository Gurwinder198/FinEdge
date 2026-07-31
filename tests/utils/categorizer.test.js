import { categorize } from '../../src/utils/categorizer.js';

describe('categorize', () => {
  it('matches a keyword in a longer description', () => {
    expect(categorize('Weekly grocery shop at the supermarket')).toBe('food');
  });

  it('is case-insensitive', () => {
    expect(categorize('UBER ride to the airport')).toBe('transport');
  });

  it('returns null when nothing matches', () => {
    expect(categorize('quantum flux capacitor maintenance')).toBeNull();
  });

  it('returns null for an empty description', () => {
    expect(categorize('')).toBeNull();
  });

  it('returns null for an undefined description', () => {
    expect(categorize(undefined)).toBeNull();
  });

  it('does not match "car" inside "carpet" (word boundary)', () => {
    expect(categorize('carpet cleaning')).not.toBe('transport');
    expect(categorize('carpet cleaning')).toBeNull();
  });

  it('matches "car" when it appears as a standalone word', () => {
    expect(categorize('car service booked for tomorrow')).toBe('transport');
  });

  it('is deterministic when a description matches keywords from two categories', () => {
    // "coffee" (food) appears before "gym" (health) in CATEGORY_KEYWORDS order.
    const description = 'coffee before the gym session';
    expect(categorize(description)).toBe('food');
    expect(categorize(description)).toBe(categorize(description));
  });
});

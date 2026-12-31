import { describe, expect, it } from '@jest/globals';
import type { Run } from '@hh/shared';

import { asksEffort } from './run-effort';

const now = new Date(2027, 0, 7, 18);
const HOUR = 60 * 60_000;
const run = (over: Partial<Run> = {}, ago = HOUR): Run =>
  ({ source: 'health', effort: null, effort_skipped: false, started_at: new Date(now.getTime() - ago).toISOString(), ...over }) as Run;

describe('asksEffort', () => {
  it('asks about an imported run for a day', () => {
    expect(asksEffort(run({}, 24 * HOUR - 60_000), now)).toBe(true);
    expect(asksEffort(run({}, 24 * HOUR), now)).toBe(false);
  });

  it('does not ask about a typed run, twice, or after Skip', () => {
    expect(asksEffort(run({ source: 'typed' }), now)).toBe(false);
    expect(asksEffort(run({ effort: 6 }), now)).toBe(false);
    expect(asksEffort(run({ effort_skipped: true }), now)).toBe(false);
  });
});

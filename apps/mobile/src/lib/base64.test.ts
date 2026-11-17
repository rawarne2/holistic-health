import { describe, expect, it } from '@jest/globals';

import { base64ToBytes } from './base64';

describe('base64ToBytes', () => {
  it('decodes text', () => {
    expect(Array.from(base64ToBytes('QUJD'))).toEqual([65, 66, 67]);
  });

  it('decodes the bytes that start every JPEG', () => {
    expect(Array.from(base64ToBytes('/9j/'))).toEqual([0xff, 0xd8, 0xff]);
  });

  it('returns no bytes for empty input', () => {
    expect(base64ToBytes('')).toHaveLength(0);
  });
});

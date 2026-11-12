import { describe, expect, it } from '@jest/globals';

import { fitWithin } from './image-size';

describe('fitWithin', () => {
  it('returns null when the image already fits', () => {
    expect(fitWithin({ width: 1200, height: 900 }, 1568)).toBeNull();
  });

  it('scales a landscape photo by its width', () => {
    expect(fitWithin({ width: 4032, height: 3024 }, 1568)).toEqual({ width: 1568, height: 1176 });
  });

  it('scales a portrait photo by its height', () => {
    expect(fitWithin({ width: 3024, height: 4032 }, 1568)).toEqual({ width: 1176, height: 1568 });
  });
});

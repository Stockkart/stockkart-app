import { describe, expect, it } from 'vitest';

import { ENCODE_LADDER, MAX_PAGE_BYTES, preparePages, type PhotoEncoder } from './billPhotos';

const photo = { uri: 'file:///a.jpg', width: 4000, height: 3000 };

describe('preparePages', () => {
  it('walks down the ladder until a page is under 2 MB', async () => {
    const tried: number[] = [];
    const encoder: PhotoEncoder = {
      async encode(_p, maxSide, quality) {
        tried.push(quality);
        return {
          uri: `file:///${maxSide}-${quality}.jpg`,
          bytes: tried.length < 3 ? MAX_PAGE_BYTES + 1 : 900_000,
        };
      },
    };
    await expect(preparePages([photo], encoder)).resolves.toEqual({
      kind: 'ready',
      pages: [
        {
          uri: `file:///${ENCODE_LADDER[2].maxSide}-${ENCODE_LADDER[2].quality}.jpg`,
          name: 'bill-1.jpg',
        },
      ],
    });
  });

  it('refuses more than 20 pages, and pages that never fit', async () => {
    const small: PhotoEncoder = { encode: async () => ({ uri: 'u', bytes: 10 }) };
    await expect(
      preparePages(
        Array.from({ length: 21 }, () => photo),
        small,
      ),
    ).resolves.toEqual({ kind: 'tooMany' });
    const huge: PhotoEncoder = { encode: async () => ({ uri: 'u', bytes: MAX_PAGE_BYTES * 2 }) };
    await expect(preparePages([photo], huge)).resolves.toEqual({ kind: 'tooBig' });
  });
});

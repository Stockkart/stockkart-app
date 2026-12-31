/**
 * Bill photos for the scan: each page is shrunk to a JPEG under inventory-api's 2 MB limit (the
 * web's ladder in `core/product/src/lib/invoiceImage.ts`: lower quality first, then a smaller long
 * side), at most 20 pages and 10 MB per scan. Pure apart from the injected encoder.
 */

/** inventory-api's limits (`ImageValidator`, the upload limit). */
export const MAX_PAGE_BYTES = 2 * 1024 * 1024;
export const MAX_PAGES = 20;
export const MAX_TOTAL_BYTES = 10 * 1024 * 1024;

/** Long side and JPEG quality, tried in order until a page fits. */
export const ENCODE_LADDER: ReadonlyArray<{ maxSide: number; quality: number }> = [
  { maxSide: 1920, quality: 0.8 },
  { maxSide: 1920, quality: 0.65 },
  { maxSide: 1600, quality: 0.6 },
  { maxSide: 1280, quality: 0.55 },
  { maxSide: 1024, quality: 0.5 },
  { maxSide: 800, quality: 0.5 },
];

export interface PickedPhoto {
  uri: string;
  width: number;
  height: number;
}

export interface EncodedPhoto {
  uri: string;
  bytes: number;
}

export interface PhotoEncoder {
  encode(photo: PickedPhoto, maxSide: number, quality: number): Promise<EncodedPhoto>;
}

export type PreparedPages =
  | { kind: 'ready'; pages: Array<{ uri: string; name: string }> }
  | { kind: 'tooMany' }
  | { kind: 'tooBig' };

export async function preparePages(
  photos: readonly PickedPhoto[],
  encoder: PhotoEncoder,
): Promise<PreparedPages> {
  if (photos.length > MAX_PAGES) return { kind: 'tooMany' };
  const pages: Array<{ uri: string; name: string }> = [];
  let total = 0;
  for (const [index, photo] of photos.entries()) {
    let fitted: EncodedPhoto | null = null;
    for (const step of ENCODE_LADDER) {
      const encoded = await encoder.encode(photo, step.maxSide, step.quality);
      if (encoded.bytes <= MAX_PAGE_BYTES) {
        fitted = encoded;
        break;
      }
    }
    if (!fitted) return { kind: 'tooBig' };
    total += fitted.bytes;
    if (total > MAX_TOTAL_BYTES) return { kind: 'tooBig' };
    pages.push({ uri: fitted.uri, name: `bill-${index + 1}.jpg` });
  }
  return { kind: 'ready', pages };
}

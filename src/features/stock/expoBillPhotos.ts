/**
 * The phone's camera / gallery for bill photos, and the JPEG encoder for `preparePages`. The
 * gallery is the system photo picker (no storage permission); the camera asks for its permission.
 */
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { PhotoEncoder, PickedPhoto } from './billPhotos';

export type PickResult =
  | { kind: 'picked'; photos: PickedPhoto[] }
  | { kind: 'cancelled' }
  | { kind: 'denied' };

export async function pickBillPhotos(source: 'camera' | 'gallery'): Promise<PickResult> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { kind: 'denied' };
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    exif: false,
    allowsMultipleSelection: source === 'gallery',
    selectionLimit: 20,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || result.assets.length === 0) return { kind: 'cancelled' };
  return {
    kind: 'picked',
    photos: result.assets.map((a) => ({ uri: a.uri, width: a.width, height: a.height })),
  };
}

/** Base64 length → bytes. */
function base64Bytes(text: string): number {
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  return Math.floor((text.length * 3) / 4) - padding;
}

export const expoPhotoEncoder: PhotoEncoder = {
  async encode(photo, maxSide, quality) {
    const longer = Math.max(photo.width, photo.height);
    const target = longer > 0 ? Math.min(maxSide, longer) : maxSide;
    const resize = photo.height > photo.width ? { height: target } : { width: target };
    const result = await manipulateAsync(photo.uri, [{ resize }], {
      compress: quality,
      format: SaveFormat.JPEG,
      base64: true,
    });
    return { uri: result.uri, bytes: base64Bytes(result.base64 ?? '') };
  },
};

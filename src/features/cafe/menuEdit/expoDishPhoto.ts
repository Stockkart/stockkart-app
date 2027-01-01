/**
 * A dish photo from the phone's camera or gallery, made small before it is sent: the server takes
 * a PNG or JPEG of at most 2 MB (`MenuPhotoService`, `BrandingImageIntake`) and stores it at 1200
 * px, so the phone sends a JPEG whose longer side is 1600 px, as the web does. The gallery is the
 * system photo picker (no storage permission); the camera asks for its permission.
 */
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { MenuPhotoFile } from '../../../api/cafeMenuContracts';

export const DISH_PHOTO_SIDE = 1600;
export const DISH_PHOTO_QUALITY = 0.85;

export type DishPhotoPick =
  | { kind: 'picked'; photo: MenuPhotoFile }
  | { kind: 'cancelled' }
  | { kind: 'denied' };

export async function pickDishPhoto(source: 'camera' | 'gallery'): Promise<DishPhotoPick> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { kind: 'denied' };
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    exif: false,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || result.assets.length === 0) return { kind: 'cancelled' };
  const asset = result.assets[0];
  const longer = Math.max(asset.width, asset.height);
  const target = longer > 0 ? Math.min(DISH_PHOTO_SIDE, longer) : DISH_PHOTO_SIDE;
  const resize = asset.height > asset.width ? { height: target } : { width: target };
  const small = await manipulateAsync(asset.uri, [{ resize }], {
    compress: DISH_PHOTO_QUALITY,
    format: SaveFormat.JPEG,
  });
  return { kind: 'picked', photo: { uri: small.uri, name: 'dish.jpg' } };
}

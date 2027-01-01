/**
 * The phone's gallery for the UPI scanner picture (the system photo picker: no storage
 * permission), shrunk to 1200 px on its longer side as a JPEG, like the web does before the upload
 * (the server takes PNG or JPEG up to 2 MB).
 */
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { PictureFile } from '../../../api/cafeTableContracts';

export type ScannerPick = { kind: 'picked'; file: PictureFile } | { kind: 'cancelled' };

const MAX_SIDE = 1200;
const QUALITY = 0.9;

export async function pickScannerPicture(): Promise<ScannerPick> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
    exif: false,
    allowsMultipleSelection: false,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return { kind: 'cancelled' };
  const longer = Math.max(asset.width, asset.height);
  const target = longer > 0 ? Math.min(MAX_SIDE, longer) : MAX_SIDE;
  const resize = asset.height > asset.width ? { height: target } : { width: target };
  const shrunk = await manipulateAsync(asset.uri, [{ resize }], {
    compress: QUALITY,
    format: SaveFormat.JPEG,
  });
  return {
    kind: 'picked',
    file: { uri: shrunk.uri, name: 'upi-scanner.jpg', type: 'image/jpeg' },
  };
}

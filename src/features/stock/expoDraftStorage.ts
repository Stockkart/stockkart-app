/** The phone's {@link DraftStorage}: one JSON file per key in the app's private `drafts` folder. */
import { Directory, File, Paths } from 'expo-file-system';

import type { DraftStorage } from './draftStore';

const FOLDER = 'drafts';

function fileOf(key: string): File {
  const directory = new Directory(Paths.document, FOLDER);
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return new File(directory, `${key}.json`);
}

export const expoDraftStorage: DraftStorage = {
  async read(key) {
    const file = fileOf(key);
    return file.exists ? await file.text() : null;
  },
  async write(key, text) {
    const file = fileOf(key);
    if (!file.exists) file.create();
    file.write(text);
  },
  async remove(key) {
    const file = fileOf(key);
    if (file.exists) file.delete();
  },
};

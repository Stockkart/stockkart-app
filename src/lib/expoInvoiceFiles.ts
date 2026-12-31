/**
 * The phone's {@link InvoiceFiles}: `expo-file-system` downloads the PDF natively (with the Bearer
 * header, so the token never sits in a URL) into `cache/invoices/`, then `expo-sharing` opens the
 * share sheet. A download that breaks off is written to `<name>.part` and deleted, so a half file
 * is never shared.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { invoiceFilesOver, type InvoiceFiles } from './invoiceFiles';

const FOLDER = 'invoices';
const PART_SUFFIX = '.part';

export const expoInvoiceFiles: InvoiceFiles = invoiceFilesOver({
  async download(url, headers, fileName) {
    const directory = new Directory(Paths.cache, FOLDER);
    if (!directory.exists) {
      directory.create({ intermediates: true, idempotent: true });
    }
    const part = new File(directory, `${fileName}${PART_SUFFIX}`);
    try {
      await File.downloadFileAsync(url, part, { headers, idempotent: true });
      const target = new File(directory, fileName);
      if (target.exists) target.delete();
      part.move(target);
      return target.uri;
    } catch (error) {
      if (part.exists) part.delete();
      throw error;
    }
  },
  async share(fileUri, title, type) {
    await Sharing.shareAsync(fileUri, {
      mimeType: type?.mimeType ?? 'application/pdf',
      UTI: type?.uti ?? 'com.adobe.pdf',
      dialogTitle: title,
    });
  },
  async clear() {
    const directory = new Directory(Paths.cache, FOLDER);
    if (directory.exists) directory.delete();
  },
});

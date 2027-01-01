/**
 * The phone's {@link InvoiceFiles}: `expo-file-system` downloads the PDF natively (with the Bearer
 * header, so the token never sits in a URL) into `cache/invoices/`, then `expo-sharing` opens the
 * share sheet. A file the server answers to a POST (parity: cafe) is read with `fetch` and written
 * as bytes: the native downloader only sends GET. A download that breaks off is written to
 * `<name>.part` and deleted, so a half file is never shared.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { invoiceFilesOver, postDownloadBytes, type InvoiceFiles } from './invoiceFiles';

const FOLDER = 'invoices';
const PART_SUFFIX = '.part';

export const expoInvoiceFiles: InvoiceFiles = invoiceFilesOver({
  async download(url, headers, fileName, method) {
    const directory = new Directory(Paths.cache, FOLDER);
    if (!directory.exists) {
      directory.create({ intermediates: true, idempotent: true });
    }
    const part = new File(directory, `${fileName}${PART_SUFFIX}`);
    try {
      if (method === 'POST') {
        // parity: cafe. The native downloader only sends GET, so a POST's answer (a
        // stamped kitchen ticket, an order's paper) is read with `fetch` and written as bytes.
        const bytes = await postDownloadBytes((input, init) => fetch(input, init), url, headers);
        if (part.exists) part.delete();
        part.create();
        part.write(bytes);
      } else {
        await File.downloadFileAsync(url, part, { headers, idempotent: true });
      }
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

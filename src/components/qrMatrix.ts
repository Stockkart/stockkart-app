/**
 * A QR code's squares for a text, worked out with `qrcode-generator` (pure JavaScript, no native
 * code). Pure: no React Native import, so it is tested in node.
 */
import qrcode from 'qrcode-generator';

export type QrLevel = 'L' | 'M' | 'Q' | 'H';

/** `true` = a dark square. Rows top to bottom; the smallest version that holds `value`. */
export function qrMatrix(value: string, level: QrLevel = 'M'): boolean[][] {
  const code = qrcode(0, level);
  code.addData(value, 'Byte');
  code.make();
  const size = code.getModuleCount();
  const rows: boolean[][] = [];
  for (let r = 0; r < size; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < size; c += 1) row.push(code.isDark(r, c));
    rows.push(row);
  }
  return rows;
}

/**
 * One SVG path for the dark squares, in a `0 0 n n` view box (`n` = squares + twice `quiet`).
 * Dark squares next to each other in a row are joined into one rectangle.
 */
export function qrPath(matrix: readonly (readonly boolean[])[], quiet = 0): string {
  const parts: string[] = [];
  matrix.forEach((row, r) => {
    let start = -1;
    for (let c = 0; c <= row.length; c += 1) {
      const dark = c < row.length && row[c];
      if (dark && start < 0) start = c;
      if (!dark && start >= 0) {
        parts.push(`M${start + quiet} ${r + quiet}h${c - start}v1h-${c - start}z`);
        start = -1;
      }
    }
  });
  return parts.join('');
}

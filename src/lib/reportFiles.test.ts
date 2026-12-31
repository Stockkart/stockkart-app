import { describe, expect, it } from 'vitest';

import { downloadProblem, FILE_TYPES, gstFileName, reportFileName } from './reportFiles';

describe('reportFiles', () => {
  it('names MIS files with the report and its days, safe characters only', () => {
    expect(reportFileName('vendor-money', '2026-12-01', '2026-12-31', 'xlsx')).toBe(
      'vendor-money-2026-12-01-to-2026-12-31.xlsx',
    );
    expect(reportFileName('stock', '2026-12-31', '2026-12-31', 'pdf')).toBe('stock-2026-12-31.pdf');
    expect(reportFileName(' sales / day ', '2026-12-01', '2026-12-02', 'pdf')).toBe(
      'sales-day-2026-12-01-to-2026-12-02.pdf',
    );
  });

  it('GST files keep the server names', () => {
    expect(gstFileName('gstr1', '2026-12')).toBe('GSTR1_RETURN_Dec_2026.xlsx');
    expect(gstFileName('gstr2', '2027-01')).toBe('GSTR2_RETURN_Jan_2027.xlsx');
    expect(gstFileName('gstr3b', '2026-03')).toBe('GSTR3B_RETURN_Mar_2026.xlsx');
    expect(gstFileName('gstr1-json', '2026-12')).toBe('GSTR1_122026.json');
  });

  it('each type has the share sheet MIME type', () => {
    expect(FILE_TYPES.xlsx.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(FILE_TYPES.json.uti).toBe('public.json');
    expect(FILE_TYPES.pdf.mimeType).toBe('application/pdf');
  });

  it('a failed download is read by its status', () => {
    expect(downloadProblem(new Error('Unable to download file: status: 503'))).toBe('busy');
    expect(downloadProblem(new Error('status 400'))).toBe('tooManyRows');
    expect(downloadProblem(new Error('status: 401'))).toBe('signedOut');
    expect(downloadProblem(new Error('socket closed'))).toBe('failed');
  });
});

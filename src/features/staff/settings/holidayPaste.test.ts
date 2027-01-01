import { describe, expect, it } from 'vitest';

import { holidaysToAdd, parseHolidays, pasteCounts, readHolidayLine } from './holidayPaste';

describe('reading one line', () => {
  it.each([
    ['26 Jan Republic Day', '2027-01-26', 'Republic Day'],
    ['26 January 2028, Republic Day', '2028-01-26', 'Republic Day'],
    ['26th Jan - Republic Day', '2027-01-26', 'Republic Day'],
    ['Jan 26 Republic Day', '2027-01-26', 'Republic Day'],
    ['August 15, 2027 Independence Day', '2027-08-15', 'Independence Day'],
    ['2027-10-02 Gandhi Jayanti', '2027-10-02', 'Gandhi Jayanti'],
    ['25/12/2027 Christmas', '2027-12-25', 'Christmas'],
    ['25-12 Christmas', '2027-12-25', 'Christmas'],
    ['1 May: May Day', '2027-05-01', 'May Day'],
    ['2 Sept Onam', '2027-09-02', 'Onam'],
  ])('%s', (line, date, name) => {
    expect(readHolidayLine(line, 2027)).toMatchObject({ date, name });
  });

  it('gives no date for a line that does not start with one, or for a day that does not exist', () => {
    expect(readHolidayLine('Republic Day', 2027).date).toBeNull();
    expect(readHolidayLine('31 Feb Nothing', 2027).date).toBeNull();
    expect(readHolidayLine('2027-13-01 Nothing', 2027).date).toBeNull();
  });
});

describe('a pasted list', () => {
  const pasted = [
    '26 Jan Republic Day',
    '',
    '15 Aug Independence Day',
    'Diwali',
    '2 Oct',
    '26/01 Republic Day again',
    '1 Jan 1999 Old',
    `25 Dec ${'x'.repeat(101)}`,
  ].join('\n');

  it('marks every line new, already a holiday, or a problem in plain words', () => {
    const rows = parseHolidays(pasted, 2027, new Set(['2027-08-15']));
    expect(rows.map((r) => [r.line, r.status, r.problem])).toEqual([
      [1, 'NEW', undefined],
      [3, 'EXISTS', undefined],
      [4, 'PROBLEM', 'Start the line with a date, like 26 Jan'],
      [5, 'PROBLEM', 'Write the name after the date'],
      [6, 'PROBLEM', 'This date is already in the list'],
      [7, 'PROBLEM', 'The year must be between 2000 and 2100'],
      [8, 'PROBLEM', 'The name can have at most 100 characters'],
    ]);
    expect(pasteCounts(rows)).toEqual({ NEW: 1, EXISTS: 1, PROBLEM: 5 });
    expect(holidaysToAdd(rows)).toEqual([{ date: '2027-01-26', name: 'Republic Day' }]);
  });

  it('sends the new rows in date order', () => {
    const rows = parseHolidays('25 Dec Christmas\n1 May May Day', 2027, new Set());
    expect(holidaysToAdd(rows).map((h) => h.date)).toEqual(['2027-05-01', '2027-12-25']);
  });

  it('reads a list pasted as one line with semicolons', () => {
    const rows = parseHolidays('26 Jan Republic Day; 15 Aug Independence Day', 2027, new Set());
    expect(rows.map((r) => [r.line, r.date, r.name])).toEqual([
      [1, '2027-01-26', 'Republic Day'],
      [2, '2027-08-15', 'Independence Day'],
    ]);
  });

  it('gives nothing for an empty box', () => {
    expect(parseHolidays('  \n ', 2027, new Set())).toEqual([]);
  });
});

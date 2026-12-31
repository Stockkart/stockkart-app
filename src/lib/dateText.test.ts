import { describe, expect, it } from 'vitest';

import {
  clockText,
  dateShortText,
  dateText,
  dateTimeText,
  dayShortText,
  dayText,
  timeOfDayText,
  timeText,
} from './dateText';
import { nb } from './text';

describe('dateText', () => {
  it('days read "31 Dec 2026" and never break inside', () => {
    expect(dayText('2026-12-31')).toBe(nb('31 Dec 2026'));
    expect(dayText('2026-01-03')).toBe(nb('3 Jan 2026'));
    expect(dayShortText('2026-12-31')).toBe(nb('31 Dec'));
    expect(dayText('')).toBe('');
    expect(dayText(null)).toBe('');
    expect(dayText('soon')).toBe('');
    expect(dayText('2026-13-01')).toBe('');
  });

  it('times are 12-hour with a small am / pm', () => {
    expect(clockText(16, 9)).toBe(nb('4:09 pm'));
    expect(clockText(0, 0)).toBe(nb('12:00 am'));
    expect(clockText(12, 30)).toBe(nb('12:30 pm'));
    expect(clockText(9, 5)).toBe(nb('9:05 am'));
    expect(timeOfDayText('14:30')).toBe(nb('2:30 pm'));
    expect(timeOfDayText('')).toBe('');
  });

  it('server instants are shown in India time', () => {
    // 12:43 UTC is 18:13 in India; 18:30 UTC is midnight the next day.
    expect(timeText('2026-12-31T12:43:00Z')).toBe(nb('6:13 pm'));
    expect(dateText('2026-12-31T18:30:00Z')).toBe(nb('1 Jan 2027'));
    expect(dateShortText('2026-12-31T12:43:00Z')).toBe(nb('31 Dec'));
    expect(dateTimeText('2026-12-31T12:43:00Z')).toBe(`${nb('31 Dec')}, ${nb('6:13 pm')}`);
    expect(dateTimeText('2026-12-31T12:43:00Z', { year: true })).toBe(
      `${nb('31 Dec 2026')}, ${nb('6:13 pm')}`,
    );
    expect(dateTimeText(Date.parse('2026-12-31T12:43:00Z'))).toBe(
      `${nb('31 Dec')}, ${nb('6:13 pm')}`,
    );
  });

  it('a missing or broken instant is empty text', () => {
    for (const bad of [null, undefined, '', 'not a date']) {
      expect(dateText(bad)).toBe('');
      expect(timeText(bad)).toBe('');
      expect(dateTimeText(bad)).toBe('');
    }
  });
});

import { describe, expect, it } from 'vitest';

import { isTime, minutesOf, normaliseTime, shortTime, typedTime } from './timeInput';

describe('typedTime', () => {
  it('puts the colon in while digits are typed', () => {
    expect(typedTime('0')).toBe('0');
    expect(typedTime('09')).toBe('09');
    expect(typedTime('093')).toBe('09:3');
    expect(typedTime('0930')).toBe('09:30');
    expect(typedTime('930')).toBe('9:30');
    expect(typedTime('193')).toBe('19:3');
    expect(typedTime('123')).toBe('1:23');
    expect(typedTime('1930')).toBe('19:30');
    expect(typedTime('19305')).toBe('19:30');
  });

  it('keeps a typed colon or dot and drops everything else', () => {
    expect(typedTime('9:')).toBe('9:');
    expect(typedTime('9.3')).toBe('9:3');
    expect(typedTime('9:30pm')).toBe('9:30');
    expect(typedTime('12:345')).toBe('12:34');
  });
});

describe('normaliseTime', () => {
  it('gives the server format, empty for nothing, null for not a time', () => {
    expect(normaliseTime('9:05')).toBe('09:05');
    expect(normaliseTime('09.30')).toBe('09:30');
    expect(normaliseTime('930')).toBe('09:30');
    expect(normaliseTime('1845')).toBe('18:45');
    expect(normaliseTime(' ')).toBe('');
    expect(normaliseTime('9:5')).toBeNull();
    expect(normaliseTime('24:00')).toBeNull();
    expect(normaliseTime('12:60')).toBeNull();
    expect(normaliseTime('noon')).toBeNull();
  });
});

describe('isTime, minutesOf, shortTime', () => {
  it('reads times with or without seconds', () => {
    expect(isTime('09:30')).toBe(true);
    expect(isTime('9:30')).toBe(false);
    expect(isTime(null)).toBe(false);
    expect(minutesOf('09:30')).toBe(570);
    expect(minutesOf('23:59:59')).toBe(1439);
    expect(minutesOf('')).toBeNull();
    expect(minutesOf('25:00')).toBeNull();
    expect(shortTime('09:30:00')).toBe('09:30');
    expect(shortTime(null)).toBe('');
  });
});

import { describe, expect, it } from 'vitest';

import { NotReachable, ServerRefusal } from '../../api/transport';
import {
  countRequest,
  enterCount,
  paymentRequest,
  requestIdAfter,
  shownStock,
  unitLabel,
  unitName,
  wasteAmount,
  wholeNumber,
} from './cafeForms';

const MILK = { productId: 'milk', name: 'Milk', baseUnit: 'MLT', systemStock: 4200 };
const PANEER = { productId: 'paneer', name: 'Paneer', baseUnit: 'GMS', systemStock: 1500 };

describe('count', () => {
  it('freezes the system stock the first time a line is typed in', () => {
    let e = enterCount({}, MILK, '3');
    e = enterCount(e, { ...MILK, systemStock: 4000 }, '3900');
    expect(e.milk).toEqual({ counted: '3900', systemAtEntry: 4200 });
    expect(shownStock(e, { ...MILK, systemStock: 4000 })).toBe(4200);
    expect(shownStock(e, PANEER)).toBe(1500);
    expect(enterCount(e, MILK, ' ')).toEqual({});
  });

  it('sends only typed lines, in sheet order, and nothing while a number is not whole', () => {
    let e = enterCount({}, PANEER, '1,450');
    e = enterCount(e, MILK, '0');
    expect(countRequest('r1', [MILK, PANEER], e)).toEqual({
      requestId: 'r1',
      lines: [
        { productId: 'milk', systemAtEntry: 4200, counted: 0 },
        { productId: 'paneer', systemAtEntry: 1500, counted: 1450 },
      ],
    });
    expect(countRequest('r1', [MILK], enterCount({}, MILK, '2.5'))).toBeNull();
    expect(countRequest('r1', [MILK], {})).toBeNull();
  });
});

describe('shared rules', () => {
  it('units read as g / ml / pcs', () => {
    expect(unitLabel('GMS')).toBe('g');
    expect(unitLabel('MLT')).toBe('ml');
    expect(unitLabel('PCS')).toBe('pcs');
    expect(unitLabel('KGS')).toBe('kgs');
  });

  it('whole numbers and waste amounts', () => {
    expect(wholeNumber('12')).toBe(12);
    expect(wholeNumber('1.5')).toBeNull();
    expect(wasteAmount('0')).toBeNull();
    expect(wasteAmount('500')).toBe(500);
  });

  it('keeps a request id only while the server may have saved it', () => {
    expect(requestIdAfter(new NotReachable('TIMEOUT'), 'a', () => 'b')).toBe('a');
    expect(requestIdAfter(new ServerRefusal(409, 'x'), 'a', () => 'b')).toBe('b');
  });
});

describe('phone order payment', () => {
  it('one leg; cash handed over goes as cashReceived', () => {
    expect(paymentRequest({ mode: 'UPI', amount: '280', handed: '' }, 280)).toEqual({
      request: { legs: [{ mode: 'UPI', amount: 280 }] },
    });
    expect(paymentRequest({ mode: 'CASH', amount: '280', handed: '500' }, 280)).toEqual({
      request: { legs: [{ mode: 'CASH', amount: 280 }], cashReceived: 500 },
    });
    expect(paymentRequest({ mode: 'CASH', amount: '280', handed: '280' }, 280)).toEqual({
      request: { legs: [{ mode: 'CASH', amount: 280 }] },
    });
  });

  it('stops what the server would refuse', () => {
    expect(paymentRequest({ mode: 'CASH', amount: '300', handed: '' }, 280)).toEqual({
      problem: 'cashOverDue',
    });
    expect(paymentRequest({ mode: 'CASH', amount: '0', handed: '' }, 280)).toEqual({
      problem: 'amount',
    });
    expect(paymentRequest({ mode: 'CASH', amount: '200', handed: '100' }, 280)).toEqual({
      problem: 'handedShort',
    });
    // More UPI than due is kept by the server (shown as money to return), so it is allowed.
    expect('request' in paymentRequest({ mode: 'UPI', amount: '300', handed: '' }, 280)).toBe(true);
  });
});

describe('unit names', () => {
  it('reads GST unit codes as everyday words', () => {
    expect(unitLabel('UNT')).toBe('units');
    expect(unitName('GMS')).toBe('grams');
    expect(unitName('MLT')).toBe('millilitres');
    expect(unitName('PCS')).toBe('pieces');
    expect(unitName('UNT')).toBe('units');
    expect(unitName('KGS')).toBe('kilograms');
    expect(unitName(null)).toBe('units');
    expect(unitName('Bottle')).toBe('bottle');
  });
});

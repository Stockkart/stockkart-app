import type { SchemaField } from '@stockkart/shop-rules';
import { describe, expect, it } from 'vitest';

import { fieldErrors, itemProblemText } from './problemText';

const COMPANY: SchemaField = { key: 'companyName', label: 'Company Name', type: 'string' };
const EXPIRY: SchemaField = { key: 'expiryDate', label: 'Expiry Date', type: 'date' };

describe('problemText', () => {
  it('a required shop field says what to enter or choose', () => {
    const fields = [COMPANY, EXPIRY];
    expect(itemProblemText({ code: 'item.fieldRequired', field: 'companyName' }, fields)).toBe(
      'Enter the company name.',
    );
    expect(itemProblemText({ code: 'item.fieldRequired', field: 'expiryDate' }, fields)).toBe(
      'Choose the expiry date.',
    );
    expect(
      itemProblemText({ code: 'item.fieldRequired', field: 'x' }, [
        { key: 'x', label: 'MRP per Strip', type: 'money' },
      ]),
    ).toBe('Enter the MRP per strip.');
    // Without the field's label it stays general.
    expect(itemProblemText({ code: 'item.fieldRequired', field: 'other' }, fields)).toBe(
      'This is needed.',
    );
  });

  it('keeps the first problem of each field', () => {
    expect(
      fieldErrors([
        { code: 'item.countPositive', field: 'count' },
        { code: 'item.countWhole', field: 'count' },
        { code: 'item.costPositive', field: 'costPrice' },
      ]),
    ).toEqual({ count: 'Enter how many came.', costPrice: 'Enter the cost price.' });
  });
});

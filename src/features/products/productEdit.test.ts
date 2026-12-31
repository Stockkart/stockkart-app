import type { SchemaField } from '@stockkart/shop-rules';
import { describe, expect, it } from 'vitest';

import type { InventoryItem, ShopAccess } from '../../api/contracts';
import {
  alertLevelValue,
  canEditDetails,
  canEditField,
  canSetAlert,
  editableCoreFields,
  editableExtraFields,
  extraValue,
  hsnInput,
  productChanges,
  productFormOf,
} from './productEdit';

const OWNER: ShopAccess = { role: 'OWNER', owner: true };
const member = (over: Partial<NonNullable<ShopAccess['productSearch']>>): ShopAccess => ({
  role: 'CASHIER',
  owner: false,
  productSearch: {
    canView: true,
    canEdit: true,
    editMode: 'PERMISSION_BASED',
    canEditAll: false,
    editableFields: [],
    ...over,
  },
});

const BATCH: SchemaField = {
  key: 'batchNo',
  label: 'Batch Number',
  type: 'string',
  storage: 'extension',
};
const EXPIRY: SchemaField = {
  key: 'expiryDate',
  label: 'Expiry Date',
  type: 'date',
  storage: 'extension',
};
const TYPE: SchemaField = {
  key: 'ingredientType',
  label: 'Ingredient Type',
  type: 'enum',
  storage: 'extension',
  required: true,
  values: ['dairy', 'dry'],
};
const COMPANY: SchemaField = { key: 'companyName', type: 'string', storage: 'core' };

const ITEM: InventoryItem = {
  id: 'lot1',
  lotId: 'LOT-1',
  barcode: '8901',
  name: 'Crocin 500',
  companyName: 'GSK',
  maximumRetailPrice: 30,
  priceToRetail: 28,
  currentCount: 10,
  hsn: '3004',
  location: null,
  verticalFields: { batchNo: 'B12', expiryDate: '2027-03-31T00:00:00Z' },
};

describe('productEdit', () => {
  it('follows the server’s grant: owner all, full edit all, else only the listed fields', () => {
    expect(editableCoreFields(OWNER)).toHaveLength(6);
    expect(editableCoreFields(member({ editMode: 'FULL_EDIT' }))).toHaveLength(6);
    expect(editableCoreFields(member({ editableFields: ['location', 'barcode'] }))).toEqual([
      'barcode',
      'location',
    ]);
    expect(editableCoreFields(member({ canEdit: false, editMode: 'FULL_EDIT' }))).toEqual([]);
    expect(editableCoreFields(null)).toEqual([]);
    // `canEditAll` alone grants nothing: the server reads the mode and the list.
    expect(canEditField(member({ canEditAll: true }), 'name')).toBe(false);
    expect(canSetAlert(member({ editableFields: ['thresholdCount'] }))).toBe(true);
    expect(canSetAlert(member({ editableFields: ['name'] }))).toBe(false);
  });

  it('offers the shop’s own fields kept in the vertical bag, when granted', () => {
    const fields = [BATCH, EXPIRY, COMPANY, { ...TYPE, type: 'boolean' }];
    expect(editableExtraFields(OWNER, fields).map((f) => f.key)).toEqual(['batchNo', 'expiryDate']);
    expect(editableExtraFields(member({ editableFields: ['expiryDate'] }), fields)).toEqual([
      EXPIRY,
    ]);
    expect(canEditDetails(member({ editableFields: ['expiryDate'] }), fields)).toBe(true);
    expect(canEditDetails(member({ editableFields: ['costPrice'] }), fields)).toBe(false);
  });

  it('fills the form from the batch (a date as a day)', () => {
    expect(productFormOf(ITEM, [BATCH, EXPIRY])).toEqual({
      name: 'Crocin 500',
      companyName: 'GSK',
      barcode: '8901',
      location: '',
      hsn: '3004',
      description: '',
      batchNo: 'B12',
      expiryDate: '2027-03-31',
    });
    expect(
      extraValue({ ...ITEM, verticalFields: { sellDirect: true } }, { ...TYPE, key: 'sellDirect' }),
    ).toBe('yes');
  });

  it('sends only what changed; an emptied field is named in clearFields', () => {
    const core = editableCoreFields(OWNER);
    const form = { ...productFormOf(ITEM, [BATCH, EXPIRY]), location: ' Rack 3 ', barcode: '' };
    expect(productChanges(ITEM, form, core, [BATCH, EXPIRY])).toEqual({
      update: { location: 'Rack 3', clearFields: ['barcode'] },
      problems: {},
      changed: true,
    });
    expect(productChanges(ITEM, productFormOf(ITEM, []), core, []).changed).toBe(false);
  });

  it('vertical fields go in the bag, a date as an instant; one with a value cannot be emptied', () => {
    const form = {
      ...productFormOf(ITEM, [BATCH, EXPIRY]),
      batchNo: 'B13',
      expiryDate: '2027-06-30',
    };
    expect(productChanges(ITEM, form, [], [BATCH, EXPIRY]).update).toEqual({
      verticalFields: { batchNo: 'B13', expiryDate: '2027-06-30T00:00:00Z' },
    });
    // The server keeps the stored value for a null, so an emptied box is a problem, not a save.
    const emptied = productChanges(ITEM, { ...form, batchNo: '' }, [], [BATCH, EXPIRY]);
    expect(emptied.problems).toEqual({ batchNo: 'cannotEmpty' });
    expect(emptied.update).toEqual({ verticalFields: { expiryDate: '2027-06-30T00:00:00Z' } });
    // A box that was empty and stays empty is no change.
    const blank = { ...ITEM, verticalFields: {} };
    expect(productChanges(blank, { batchNo: '' }, [], [BATCH]).changed).toBe(false);
    const yes = productChanges(
      { ...ITEM, verticalFields: { sellDirect: false } },
      { sellDirect: 'yes' },
      [],
      [{ key: 'sellDirect', type: 'enum', storage: 'extension', values: ['no', 'yes'] }],
    );
    expect(yes.update).toEqual({ verticalFields: { sellDirect: true } });
  });

  it('a field the user may not edit is never sent, even when the form holds a change', () => {
    const form = { ...productFormOf(ITEM, []), name: 'Changed', location: 'Rack 3' };
    expect(productChanges(ITEM, form, ['location'], []).update).toEqual({ location: 'Rack 3' });
  });

  it('refuses an empty name, a short HSN and an emptied required field before the server does', () => {
    const core = editableCoreFields(OWNER);
    const form = { ...productFormOf(ITEM, [TYPE]), name: ' ', hsn: '30049', ingredientType: '' };
    const dairy = { ...ITEM, verticalFields: { ingredientType: 'dairy' } };
    expect(productChanges(dairy, form, core, [TYPE]).problems).toEqual({
      name: 'missing',
      hsn: 'hsnShape',
      ingredientType: 'missing',
    });
    expect(
      productChanges(ITEM, { qty: 'x' }, [], [{ key: 'qty', type: 'number', storage: 'extension' }])
        .problems,
    ).toEqual({ qty: 'notNumber' });
    // An emptied HSN is a clear, which the server decides on.
    expect(
      productChanges(ITEM, { ...form, name: 'Crocin 500', hsn: '' }, ['hsn'], []).update,
    ).toEqual({ clearFields: ['hsn'] });
  });

  it('keeps digits only in an HSN box and reads an alert level', () => {
    expect(hsnInput('3004.90 10 99')).toBe('30049010');
    expect(alertLevelValue(' 12 ')).toBe(12);
    expect(alertLevelValue('0')).toBe(0);
    expect(alertLevelValue('1.5')).toBeNull();
    expect(alertLevelValue('')).toBeNull();
  });
});

/**
 * The form, list and sheet parts added for the UI pass: field labels that cannot cover the value,
 * chip layouts, rows whose label keeps its share, the sheet header, the pinned footer, and the two
 * form hooks.
 */
import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { contentStyleOf, styleOf } from '../../test-support/react-native-dom';
import { renderThemed, SCHEMES } from '../../test-support/render';
import { tokenNameOf } from '../../test-support/tokens';
import { t } from '../i18n';
import { TOKENS } from '../theme';
import { BottomSheet } from './BottomSheet';
import { Chip } from './Chip';
import { ChoiceChips } from './ChoiceChips';
import { Collapsible } from './Collapsible';
import { ConfirmSheet } from './ConfirmSheet';
import { EmptyState } from './EmptyState';
import { FieldRow } from './fieldParts';
import { FormField, numericKeyboard } from './FormField';
import { INPUT_HEIGHT, MIN_TOUCH } from './layout';
import { LABEL_MIN_SHARE, ListRow } from './ListRow';
import { PickerField } from './PickerField';
import { PrimaryButton } from './PrimaryButton';
import { Screen } from './Screen';
import { SummaryBar } from './SummaryBar';
import { moreAction, MORE_ACTIONS_ICON, TopBar } from './TopBar';
import { nextInChain, useFieldChain } from './useFieldChain';
import { messagesOf, useFormErrors } from './useFormErrors';

afterEach(cleanup);

describe('FormField and PickerField share one shell', () => {
  it('the label is ordinary text above the box, never placed over the value', () => {
    renderThemed(
      <FormField
        label="Selling price (optional)"
        value="28"
        onChangeText={() => undefined}
        testID="f"
      />,
    );
    const label = screen.getByTestId('f-label');
    expect(styleOf(label).position).toBeUndefined();
    expect(label.textContent).toBe('Selling price (optional)');
    // The label comes before the box in the flow, and the box holds the input only.
    const box = screen.getByTestId('f-box');
    expect(label.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.contains(label)).toBe(false);
    expect(styleOf(box).minHeight).toBe(INPUT_HEIGHT);
    expect(screen.getByLabelText('Selling price (optional)')).toBe(screen.getByTestId('f-input'));
  });

  it('a picker next to a field has the same label style and box height', () => {
    renderThemed(
      <FieldRow testID="row">
        <FormField label="How many" value="" onChangeText={() => undefined} testID="qty" />
        <PickerField
          label="Unit"
          value="PCS"
          placeholder="Choose"
          onPress={() => undefined}
          testID="unit"
        />
      </FieldRow>,
    );
    expect(styleOf(screen.getByTestId('row')).flexDirection).toBe('row');
    expect(styleOf(screen.getByTestId('qty')).gap).toBe(styleOf(screen.getByTestId('unit')).gap);
    expect(styleOf(screen.getByTestId('qty-box')).minHeight).toBe(
      styleOf(screen.getByTestId('unit-button')).minHeight,
    );
    const a = styleOf(screen.getByTestId('qty-label').firstElementChild as Element);
    const b = styleOf(screen.getByTestId('unit-label').firstElementChild as Element);
    expect(a.fontSize).toBe(b.fontSize);
    expect(a.color).toBe(b.color);
  });

  it('labelMinLines keeps room for a wrapped label so boxes in a row stay level', () => {
    renderThemed(
      <FormField
        label="Cost"
        labelMinLines={2}
        value=""
        onChangeText={() => undefined}
        testID="f"
      />,
    );
    expect(styleOf(screen.getByTestId('f-label')).minHeight).toBe(40);
  });

  it('shows the error under the box and outlines it in danger; the helper otherwise', () => {
    const tokens = TOKENS.light;
    const { rerender } = renderThemed(
      <FormField
        label="Name"
        value=""
        onChangeText={() => undefined}
        helper="As on the bill"
        testID="f"
      />,
    );
    expect(screen.getByTestId('f-helper').textContent).toBe('As on the bill');
    rerender(
      <FormField
        label="Name"
        value=""
        onChangeText={() => undefined}
        helper="x"
        error="Type the name."
        testID="f"
      />,
    );
    expect(screen.getByTestId('f-error').textContent).toBe('Type the name.');
    expect(screen.queryByTestId('f-helper')).toBeNull();
    expect(tokenNameOf(tokens, styleOf(screen.getByTestId('f-box')).borderColor)).toContain(
      'danger',
    );
  });

  it('the inside label sits in the flow inside the box, above the value', () => {
    renderThemed(
      <FormField
        label="Email"
        labelPosition="inside"
        value="a@b.c"
        onChangeText={() => undefined}
        testID="f"
      />,
    );
    const box = screen.getByTestId('f-box');
    const label = screen.getByTestId('f-label');
    expect(box.contains(label)).toBe(true);
    expect(styleOf(label).position).toBeUndefined();
  });

  it('numeric fields ask for the number keyboard', () => {
    expect(numericKeyboard('decimal')).toEqual({
      keyboardType: 'decimal-pad',
      inputMode: 'decimal',
    });
    expect(numericKeyboard('whole')).toEqual({ keyboardType: 'number-pad', inputMode: 'numeric' });
    expect(numericKeyboard(undefined)).toEqual({});
  });

  it('a long picker value keeps a gap before the icon and may wrap', () => {
    renderThemed(
      <PickerField
        label="Vendor"
        value="Shree Balaji Wholesale Traders and Distributors Private Limited"
        placeholder="Choose"
        icon="vendor"
        onPress={() => undefined}
        testID="p"
      />,
    );
    const value = styleOf(screen.getByTestId('p-value'));
    expect(value.flex).toBe(1);
    expect(value.minWidth).toBe(0);
    expect(value.marginRight).toBeGreaterThan(0);
    expect(styleOf(screen.getByTestId('p-button')).minHeight).toBe(INPUT_HEIGHT);
    expect(screen.getByTestId('p-button').getAttribute('aria-label')).toContain('Vendor: Shree');
  });
});

describe('useFieldChain', () => {
  function Form({ onDone }: { onDone: () => void }) {
    const chain = useFieldChain(['a', 'hidden', 'b'] as const, { onDone });
    const [a, setA] = useState('');
    const [b, setB] = useState('');
    return (
      <>
        <FormField label="A" value={a} onChangeText={setA} {...chain.field('a')} testID="a" />
        <FormField label="B" value={b} onChangeText={setB} {...chain.field('b')} testID="b" />
      </>
    );
  }

  it('Next moves to the next field on screen; Done on the last runs the action', () => {
    const onDone = vi.fn();
    renderThemed(<Form onDone={onDone} />);
    const a = screen.getByTestId('a-input');
    const b = screen.getByTestId('b-input');
    a.focus();
    fireEvent.keyDown(a, { key: 'Enter' });
    expect(document.activeElement).toBe(b);
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.keyDown(b, { key: 'Enter' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('nextInChain skips names that have no field on screen', () => {
    const on = new Set(['a', 'c']);
    expect(nextInChain(['a', 'b', 'c'], 'a', (n) => on.has(n))).toBe('c');
    expect(nextInChain(['a', 'b', 'c'], 'c', (n) => on.has(n))).toBeNull();
  });

  it('the last field says Done, the others Next', () => {
    const { result } = renderHook(() => useFieldChain(['a', 'b'] as const));
    expect(result.current.field('a').returnKeyType).toBe('next');
    expect(result.current.field('a').submitBehavior).toBe('submit');
    expect(result.current.field('b').returnKeyType).toBe('done');
    expect(result.current.focus('a')).toBe(false);
  });
});

describe('useFormErrors', () => {
  it('shows messages on demand, clears one when its field changes', () => {
    const { result } = renderHook(() => useFormErrors<'name' | 'phone'>());
    expect(result.current.hasErrors).toBe(false);
    let ok = true;
    act(() => {
      ok = result.current.show({ name: 'Type the name.', phone: undefined });
    });
    expect(ok).toBe(false);
    expect(result.current.field('name').error).toBe('Type the name.');
    expect(result.current.field('phone').error).toBeUndefined();

    const setter = vi.fn();
    act(() => result.current.changing('name', setter)('Ravi'));
    expect(setter).toHaveBeenCalledWith('Ravi');
    expect(result.current.errors).toEqual({});

    act(() => {
      ok = result.current.show({ name: '', phone: false });
    });
    expect(ok).toBe(true);

    act(() => result.current.set('phone', 'Already used.'));
    expect(result.current.hasErrors).toBe(true);
    act(() => result.current.clearAll());
    expect(result.current.hasErrors).toBe(false);
  });

  it('messagesOf keeps only real messages', () => {
    expect(messagesOf({ a: 'x', b: '', c: null, d: undefined, e: false, f: '  ' })).toEqual({
      a: 'x',
    });
  });

  it('the button stays enabled; the message shows on press and goes when the field changes', () => {
    function Form() {
      const form = useFormErrors<'name'>();
      const [name, setName] = useState('');
      return (
        <Screen
          scroll
          scrollRef={form.scrollRef}
          footer={
            <PrimaryButton
              label="Save"
              onPress={() => form.show({ name: name ? undefined : 'Type the name.' })}
            />
          }
        >
          <FormField
            label="Name"
            value={name}
            onChangeText={form.changing('name', setName)}
            {...form.field('name')}
            testID="name"
          />
        </Screen>
      );
    }
    renderThemed(<Form />);
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveProperty('disabled', false);
    fireEvent.click(save);
    expect(screen.getByTestId('name-error').textContent).toBe('Type the name.');
    fireEvent.change(screen.getByTestId('name-input'), { target: { value: 'R' } });
    expect(screen.queryByTestId('name-error')).toBeNull();
  });
});

describe('ChoiceChips layouts', () => {
  const choices = [
    { value: 'cash', label: 'Cash' },
    { value: 'online', label: 'Online' },
    { value: 'later', label: 'Pay later' },
    { value: 'part', label: 'Part paid' },
  ] as const;

  it('wrap: no chip grows, so a chip alone on its row is not stretched; all 48 dp', () => {
    renderThemed(
      <ChoiceChips
        choices={choices}
        value="cash"
        onChange={() => undefined}
        label="Paid"
        testID="c"
      />,
    );
    expect(styleOf(screen.getByTestId('c')).flexWrap).toBe('wrap');
    for (const { value } of choices) {
      const chip = styleOf(screen.getByTestId(`c-${value}`));
      expect(chip.flexGrow).toBe(0);
      expect(chip.flex).toBeUndefined();
      expect(chip.minHeight).toBe(MIN_TOUCH);
    }
  });

  it('scroll: one row that scrolls sideways', () => {
    const onChange = vi.fn();
    renderThemed(
      <ChoiceChips
        choices={choices}
        value={null}
        onChange={onChange}
        label="Filter"
        layout="scroll"
        testID="c"
      />,
    );
    const row = screen.getByTestId('c');
    expect(row.getAttribute('aria-label')).toBe('Filter');
    expect(contentStyleOf(row).flexDirection).toBe('row');
    expect(contentStyleOf(row).flexWrap).toBeUndefined();
    expect(styleOf(screen.getByTestId('c-part')).flexShrink).toBe(0);
    fireEvent.click(screen.getByTestId('c-later'));
    expect(onChange).toHaveBeenCalledWith('later');
  });

  it('fill: equal widths in one row', () => {
    renderThemed(
      <ChoiceChips
        choices={choices.slice(0, 2)}
        value="cash"
        onChange={() => undefined}
        label="Paid"
        layout="fill"
        testID="c"
      />,
    );
    expect(styleOf(screen.getByTestId('c')).flexWrap).toBe('nowrap');
    expect(styleOf(screen.getByTestId('c-cash')).flex).toBe(1);
    expect(styleOf(screen.getByTestId('c-online')).flex).toBe(1);
  });
});

describe('ListRow keeps the label readable', () => {
  it('the text block keeps half the row and the trailing part may wrap under it', () => {
    renderThemed(
      <ListRow
        label="Karnataka Traders"
        line="98440 01122"
        trailing={<Chip label="You owe" tone="warning" />}
        onPress={() => undefined}
        testID="r"
      />,
    );
    const main = styleOf(screen.getByTestId('r-main'));
    expect(main.flexWrap).toBe('wrap');
    expect(main.flex).toBe(1);
    const text = styleOf(screen.getByTestId('r-label').parentElement as Element);
    expect(text.flexBasis).toBe(LABEL_MIN_SHARE);
    expect(text.flexGrow).toBe(1);
    expect(text.minWidth).toBe(0);
    expect(styleOf(screen.getByTestId('r-trailing')).flexBasis).toBeUndefined();
  });

  it('trailingBelow puts the trailing part on its own full-width line', () => {
    renderThemed(
      <ListRow
        label="Table 4"
        trailing={<Chip label="Tap to rename" />}
        trailingBelow
        testID="r"
      />,
    );
    expect(styleOf(screen.getByTestId('r-trailing')).flexBasis).toBe('100%');
  });

  it('amount is right-aligned with an optional line, and is read by TalkBack', () => {
    const tokens = TOKENS.light;
    renderThemed(
      <ListRow
        label="Karnataka Traders"
        line="GT/26/1303"
        amount={'₹\u00a02,803.68'}
        amountLine="Due"
        amountTone="danger"
        onPress={() => undefined}
        testID="r"
      />,
    );
    const amount = screen.getByTestId('r-amount');
    expect(amount.textContent).toBe('₹\u00a02,803.68');
    expect(styleOf(amount).textAlign).toBe('right');
    expect(tokenNameOf(tokens, styleOf(amount).color)).toContain('danger');
    expect(screen.getByTestId('r-amount-line').textContent).toBe('Due');
    expect(screen.getByTestId('r').getAttribute('aria-label')).toBe(
      'Karnataka Traders. GT/26/1303. ₹\u00a02,803.68. Due',
    );
  });
});

describe('BottomSheet header', () => {
  it.each(SCHEMES)('in %s: a title, a close button, and the same dark scrim', (scheme) => {
    const onClose = vi.fn();
    renderThemed(
      <BottomSheet visible closeLabel="Cancel" onClose={onClose} title="Unit" testID="s">
        <Chip label="x" />
      </BottomSheet>,
      scheme,
    );
    expect(screen.getByRole('heading', { name: 'Unit' })).toBeTruthy();
    expect(styleOf(screen.getByTestId('s-backdrop')).backgroundColor).toBe(
      TOKENS.light.color.scrim,
    );
    expect(TOKENS.dark.color.scrim).toBe(TOKENS.light.color.scrim);
    fireEvent.click(screen.getByTestId('s-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('s-close').getAttribute('aria-label')).toBe('Cancel');
  });

  it('a sheet without a title still has the close button', () => {
    renderThemed(
      <BottomSheet visible closeLabel="Cancel" onClose={() => undefined} testID="s">
        <Chip label="x" />
      </BottomSheet>,
    );
    expect(screen.getByTestId('s-close')).toBeTruthy();
    expect(screen.queryByTestId('s-title')).toBeNull();
  });

  it('ConfirmSheet has its own Cancel button instead of the X', () => {
    renderThemed(
      <ConfirmSheet
        visible
        question="Remove this product?"
        confirmLabel="Remove"
        cancelLabel="Keep it"
        onConfirm={() => undefined}
        onCancel={() => undefined}
        testID="c"
      />,
    );
    expect(screen.getByRole('heading', { name: 'Remove this product?' })).toBeTruthy();
    expect(screen.queryByTestId('c-close')).toBeNull();
    expect(screen.getByTestId('c-cancel')).toBeTruthy();
  });
});

describe('Collapsible', () => {
  it('points down while closed and up while open, and shows its content only when open', () => {
    const onToggle = vi.fn();
    renderThemed(
      <Collapsible title="More details" summary="None" onToggle={onToggle} testID="m">
        <Chip label="inside" testID="inside" />
      </Collapsible>,
    );
    const toggle = screen.getByTestId('m-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByTestId('m-chevron').querySelector('svg')?.getAttribute('data-icon')).toBe(
      'ChevronDown',
    );
    expect(screen.getByTestId('m-summary').textContent).toBe('None');
    expect(screen.queryByTestId('inside')).toBeNull();
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(screen.getByTestId('m-chevron').querySelector('svg')?.getAttribute('data-icon')).toBe(
      'ChevronUp',
    );
    expect(screen.getByTestId('inside')).toBeTruthy();
    expect(screen.queryByTestId('m-summary')).toBeNull();
    expect(styleOf(toggle).minHeight).toBe(MIN_TOUCH);
  });

  it('can be controlled', () => {
    renderThemed(
      <Collapsible title="Charges" open testID="m">
        <Chip label="inside" testID="inside" />
      </Collapsible>,
    );
    fireEvent.click(screen.getByTestId('m-toggle'));
    expect(screen.getByTestId('inside')).toBeTruthy();
  });
});

describe('SummaryBar, EmptyState, TopBar, Screen footer', () => {
  it('SummaryBar shows the text, the amount at the right and what is missing', () => {
    renderThemed(
      <SummaryBar
        text="3 products"
        amount={'₹\u00a02,803.68'}
        message="Choose the vendor"
        testID="bar"
      >
        <PrimaryButton label="Save stock" onPress={() => undefined} />
      </SummaryBar>,
    );
    expect(screen.getByTestId('bar-text').textContent).toBe('3 products');
    expect(styleOf(screen.getByTestId('bar-amount')).textAlign).toBe('right');
    expect(tokenNameOf(TOKENS.light, styleOf(screen.getByTestId('bar-message')).color)).toContain(
      'danger',
    );
    expect(screen.getByRole('button', { name: 'Save stock' })).toBeTruthy();
  });

  it('EmptyState can carry an icon, a title and a button that starts the job', () => {
    const onPress = vi.fn();
    renderThemed(
      <EmptyState
        icon="addStock"
        title="No products yet"
        sentence="Add the first product from the bill."
        action={{ label: 'Add product', onPress, icon: 'plus', primary: true }}
        testID="e"
      />,
    );
    expect(screen.getByTestId('e-icon')).toBeTruthy();
    expect(screen.getByTestId('e-title').textContent).toBe('No products yet');
    expect(screen.getByRole('summary').getAttribute('aria-label')).toBe(
      'No products yet. Add the first product from the bill.',
    );
    fireEvent.click(screen.getByTestId('e-action'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('moreAction is the one "more" button: vertical dots read as More', () => {
    const onPress = vi.fn();
    const action = moreAction(onPress, 'more');
    expect(action.icon).toBe(MORE_ACTIONS_ICON);
    expect(MORE_ACTIONS_ICON).toBe('moreActions');
    renderThemed(<TopBar title="Bill" onBack={() => undefined} action={action} />);
    const button = screen.getByTestId('more');
    expect(button.getAttribute('aria-label')).toBe(t('common.moreActions'));
    expect(button.querySelector('svg')?.getAttribute('data-icon')).toBe('EllipsisVertical');
  });

  it('a long top-bar title is drawn smaller and the bar keeps to two lines of it', () => {
    const long = 'Britannia Good Day Butter Cookies Family Pack 600 g';
    renderThemed(<TopBar title={long} onBack={() => undefined} testID="bar" />);
    const title = screen.getByTestId('bar-title');
    expect(styleOf(title).fontSize).toBe(16);
    const holder = title.parentElement as Element;
    expect(styleOf(holder).maxHeight).toBe(48);
    expect(styleOf(holder).overflow).toBe('hidden');
    expect(screen.getByRole('heading', { name: long })).toBeTruthy();
  });

  it.each(SCHEMES)('in %s: the pinned footer has a hairline and the scroll clears it', (scheme) => {
    const tokens = TOKENS[scheme];
    renderThemed(
      <Screen scroll footer={<PrimaryButton label="Save" onPress={() => undefined} />} testID="s">
        <Chip label="x" />
      </Screen>,
      scheme,
    );
    const footer = styleOf(screen.getByTestId('s-footer'));
    expect(footer.borderTopWidth).toBe(1);
    expect(tokenNameOf(tokens, footer.borderTopColor)).toContain('borderDefault');
    expect(tokenNameOf(tokens, footer.backgroundColor)).toContain('bgCanvas');
    const scroll = screen.getByTestId('s').querySelector('[data-content-style]') as Element;
    expect(contentStyleOf(scroll).paddingBottom).toBe(tokens.space.lg);
  });
});

/**
 * Makes the keyboard's Next key move to the next field of a form, and Done on the last one run
 * the form's action:
 *
 *   const chain = useFieldChain(['qty', 'cost', 'selling'] as const, { onDone: save });
 *   <FormField label="How many" numeric="decimal" {...chain.field('qty')} ... />
 *   <FormField label="Cost price" numeric="decimal" {...chain.field('cost')} ... />
 *   <FormField label="Selling price" numeric="decimal" {...chain.field('selling')} ... />
 *
 * `chain.field(name)` gives the field its `inputRef`, `returnKeyType` ("next", or "done" on the
 * last), `submitBehavior` (the keyboard stays up between fields) and `onSubmitEditing`.
 * `chain.focus(name)` focuses a field from code (the first field with an error, say). A name whose
 * field is not on screen right now (hidden under "More details") is skipped.
 */
import { useCallback, useMemo, useRef } from 'react';
import type { TextInput, TextInputProps } from 'react-native';

export interface FieldChainProps
  extends Pick<TextInputProps, 'returnKeyType' | 'submitBehavior' | 'onSubmitEditing'> {
  inputRef: (input: TextInput | null) => void;
}

export interface FieldChain<K extends string> {
  /** Spread on the `FormField` named `name`. */
  field: (name: K) => FieldChainProps;
  /** Focuses the field; false when it is not on screen. */
  focus: (name: K) => boolean;
}

/** The name after `name` in `order` that has a field on screen, or null at the end. */
export function nextInChain<K extends string>(
  order: readonly K[],
  name: K,
  present: (name: K) => boolean,
): K | null {
  for (let i = order.indexOf(name) + 1; i > 0 && i < order.length; i += 1) {
    if (present(order[i])) return order[i];
  }
  return null;
}

export function useFieldChain<K extends string>(
  order: readonly K[],
  options: { onDone?: () => void } = {},
): FieldChain<K> {
  const inputs = useRef(new Map<K, TextInput>()).current;
  const setters = useRef(new Map<K, (input: TextInput | null) => void>()).current;
  const orderRef = useRef(order);
  orderRef.current = order;
  const doneRef = useRef(options.onDone);
  doneRef.current = options.onDone;

  const focus = useCallback(
    (name: K) => {
      const input = inputs.get(name);
      if (!input) return false;
      input.focus();
      return true;
    },
    [inputs],
  );

  const field = useCallback(
    (name: K): FieldChainProps => {
      let inputRef = setters.get(name);
      if (!inputRef) {
        inputRef = (input) => {
          if (input) inputs.set(name, input);
          else inputs.delete(name);
        };
        setters.set(name, inputRef);
      }
      const names = orderRef.current;
      const last = names.indexOf(name) === names.length - 1;
      return {
        inputRef,
        returnKeyType: last ? 'done' : 'next',
        submitBehavior: last ? 'blurAndSubmit' : 'submit',
        onSubmitEditing: () => {
          const next = nextInChain(orderRef.current, name, (n) => inputs.has(n));
          if (next) focus(next);
          else {
            inputs.get(name)?.blur();
            doneRef.current?.();
          }
        },
      };
    },
    [focus, inputs, setters],
  );

  return useMemo(() => ({ field, focus }), [field, focus]);
}

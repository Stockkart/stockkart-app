/**
 * The app-wide form rule in one hook: the main button stays enabled; pressing it with something
 * missing shows a plain message under each field that needs it and scrolls to the first; a message
 * goes away as soon as its field changes.
 *
 *   const form = useFormErrors<'name' | 'phone'>();
 *   <Screen scroll scrollRef={form.scrollRef} footer={<PrimaryButton label="Save" onPress={save} />}>
 *     <FormField label="Name" value={name} onChangeText={form.changing('name', setName)}
 *       {...form.field('name')} />
 *   ...
 *   function save() {
 *     if (!form.show({ name: name ? undefined : t('customer.nameMissing') })) return;
 *     // all good: send
 *   }
 *
 * - `form.field(name)` gives a `FormField` / `PickerField` its `error` and `anchorRef`.
 * - `form.changing(name, setter)` wraps a setter so the field's message clears on change;
 *   `form.clear(name)` does the same by hand (a picker's `onPick`).
 * - `form.show(problems)` shows the messages (empty / undefined ones are dropped), scrolls to the
 *   first field that has one (in the order the fields are drawn) and returns true when there is
 *   nothing to show. `form.set(name, message)` adds one message (a server refusal).
 * - `form.anchor(name)` is the `ref` for any other view that shows a message (a chip group).
 */
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import type { ScrollView, View } from 'react-native';

export type FormProblems<K extends string> = Partial<Record<K, string | null | undefined | false>>;

export interface FormErrors<K extends string> {
  /** The messages on screen now. */
  errors: Partial<Record<K, string>>;
  /** True while any message shows. */
  hasErrors: boolean;
  /** Spread on the field: its message and the anchor to scroll to. */
  field: (name: K) => { error: string | undefined; anchorRef: (view: View | null) => void };
  /** The anchor alone, for a view that is not a kit field. */
  anchor: (name: K) => (view: View | null) => void;
  /** Wraps a setter: the field's message clears when the value changes. */
  changing: <V>(name: K, setter: (value: V) => void) => (value: V) => void;
  clear: (name: K) => void;
  clearAll: () => void;
  set: (name: K, message: string) => void;
  /** Shows the messages, scrolls to the first; true when there are none. */
  show: (problems: FormProblems<K>) => boolean;
  /** Pass to `<Screen scroll scrollRef={form.scrollRef}>`. */
  scrollRef: RefObject<ScrollView | null>;
}

/** The problems that carry a message, as plain text by field name. */
export function messagesOf<K extends string>(
  problems: FormProblems<K>,
): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const name of Object.keys(problems) as K[]) {
    const message = problems[name];
    if (typeof message === 'string' && message.trim().length > 0) out[name] = message;
  }
  return out;
}

/** Room left above the field the screen scrolls to, in dp. */
const SCROLL_MARGIN = 24;

interface Measurable {
  measureLayout?: (
    relativeTo: unknown,
    onSuccess: (x: number, y: number) => void,
    onFail?: () => void,
  ) => void;
}

export function useFormErrors<K extends string>(): FormErrors<K> {
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  const scrollRef = useRef<ScrollView | null>(null);
  const anchors = useRef(new Map<K, View>()).current;
  const setters = useRef(new Map<K, (view: View | null) => void>()).current;

  const anchor = useCallback(
    (name: K) => {
      let setter = setters.get(name);
      if (!setter) {
        setter = (view) => {
          if (view) anchors.set(name, view);
          else anchors.delete(name);
        };
        setters.set(name, setter);
      }
      return setter;
    },
    [anchors, setters],
  );

  const clear = useCallback((name: K) => {
    setErrors((current) => {
      if (!(name in current)) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }, []);

  const clearAll = useCallback(() => setErrors({}), []);

  const set = useCallback((name: K, message: string) => {
    setErrors((current) => ({ ...current, [name]: message }));
  }, []);

  /** Scrolls so the highest field with a message is near the top of the scroll view. */
  const scrollToFirst = useCallback(
    (names: readonly K[]) => {
      const scroll = scrollRef.current;
      if (!scroll || names.length === 0) return;
      // Measured against the scrolling content, so `y` is the offset to scroll to.
      const inner = (scroll as { getInnerViewRef?: () => unknown }).getInnerViewRef?.();
      const content = inner ?? scroll;
      let top: number | null = null;
      let pending = 0;
      const settle = () => {
        pending -= 1;
        if (pending === 0 && top !== null) {
          scroll.scrollTo({ y: Math.max(0, top - SCROLL_MARGIN), animated: true });
        }
      };
      for (const name of names) {
        const view = anchors.get(name) as (View & Measurable) | undefined;
        if (!view || typeof view.measureLayout !== 'function') continue;
        pending += 1;
        try {
          view.measureLayout(
            content,
            (_x, y) => {
              top = top === null ? y : Math.min(top, y);
              settle();
            },
            settle,
          );
        } catch {
          settle();
        }
      }
    },
    [anchors],
  );

  const show = useCallback(
    (problems: FormProblems<K>) => {
      const messages = messagesOf(problems);
      setErrors(messages);
      const names = Object.keys(messages) as K[];
      if (names.length === 0) return true;
      scrollToFirst(names);
      return false;
    },
    [scrollToFirst],
  );

  const changing = useCallback(
    <V>(name: K, setter: (value: V) => void) =>
      (value: V) => {
        clear(name);
        setter(value);
      },
    [clear],
  );

  const field = useCallback(
    (name: K) => ({ error: errors[name], anchorRef: anchor(name) }),
    [errors, anchor],
  );

  return useMemo(
    () => ({
      errors,
      hasErrors: Object.keys(errors).length > 0,
      field,
      anchor,
      changing,
      clear,
      clearAll,
      set,
      show,
      scrollRef,
    }),
    [errors, field, anchor, changing, clear, clearAll, set, show],
  );
}

/**
 * The two haptic cues the app uses, and the only place `expo-haptics` is imported (a lint rule
 * enforces it). A scanned item that went into the bill gives one light tap; a scan or a payment the
 * server refused gives the phone's error pattern once. Nothing else vibrates.
 *
 * A device without a haptic engine rejects the call, which is swallowed: a missing buzz is not an
 * error the user should see.
 */
import * as Haptics from 'expo-haptics';

function fire(call: () => Promise<void>): Promise<void> {
  return call().catch(() => undefined);
}

/** A scanned or picked item went into the bill. */
export function itemAdded(): Promise<void> {
  return fire(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** A scan found nothing, or the server refused a step of the bill. */
export function actionRefused(): Promise<void> {
  return fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
}

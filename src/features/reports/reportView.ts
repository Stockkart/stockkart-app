/**
 * The shapes the wave 4 report screens draw, built by the pure view modules (`analyticsView`,
 * `misView`, `booksView`, `gstView`) from server answers. Every number in them is a server field
 * formatted for reading; nothing is added up on the phone.
 */
import { count } from '../../lib/money';

/** One labelled number in a summary card. */
export interface Figure {
  key: string;
  label: string;
  value: string;
  /** A short line under the number (a change, what it covers). */
  line?: string;
}

/** One row of a report list, drawn as a card. */
export interface ReportItem {
  key: string;
  title: string;
  /** What it is (type, reference, date). */
  line?: string;
  /** A second line (the cash / online / credit split, a balance). */
  detail?: string;
  /** The row's main number, at the right. */
  value?: string;
  /** A small line under the number ("Cash", "Balance ₹ 42.00"). */
  valueLine?: string;
  /** Everything else about the row, shown in a sheet when the row is tapped. */
  more?: Figure[];
  /** Not a transaction (a brought-forward balance): drawn quietly and not tappable. */
  muted?: boolean;
  /** A warning word for the row (Low stock). */
  flag?: string;
}

/** A summary card with a heading. */
export interface FigureGroup {
  key: string;
  title: string;
  figures: Figure[];
}

/** `12.5%`: a server percentage as it is, up to two decimals. */
export function percent(value: number | null | undefined): string {
  return `${count(value)}%`;
}

/** Drops figures the server did not send (null), keeping the order. */
export function present(figures: Array<Figure | null>): Figure[] {
  return figures.filter((f): f is Figure => f !== null);
}

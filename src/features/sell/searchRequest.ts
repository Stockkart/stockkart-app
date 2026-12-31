/**
 * The Sell search as the desktop's Scan & Sell sends it, and which company chips to offer. Pure:
 * no Expo or React Native import (the live contract test builds its requests from here).
 */
import type { FacetValue, ProductSearchRequest } from '../../api/searchCalls';

/** At most this many companies are offered as chips (the web's `COMPANY_CHIP_LIMIT`). */
export const COMPANY_CHIP_LIMIT = 5;

/** One page of matches (the web's Scan & Sell page size). */
export const SELL_SEARCH_PAGE_SIZE = 20;

/** The companies to offer: the top five by count; none when every match is from one company. */
export function companyChips(companies: readonly FacetValue[]): FacetValue[] {
  const withResults = companies.filter((c) => c.count > 0);
  if (withResults.length < 2) return [];
  return [...withResults]
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, COMPANY_CHIP_LIMIT);
}

/** The Scan & Sell request: in-stock batches matching the text, optionally of one company. */
export function sellSearchRequest(
  text: string,
  company: string | null,
  page: number,
): ProductSearchRequest {
  return {
    text: text.trim(),
    textMode: 'pattern',
    filters: company ? [{ field: 'companyName', op: 'in', values: [company] }] : [],
    match: 'all',
    // The company counts ride along with the first page; "Show more" reuses them.
    facets: page === 0 ? ['companyName'] : [],
    sort: null,
    page,
    size: SELL_SEARCH_PAGE_SIZE,
    includeZeroStock: false,
    surface: 'scan-sell',
  };
}

/**
 * Parity: search and products. The calls behind the desktop's Product Search, part of
 * {@link ShopClient}; `shopClient.ts` spreads them in. Kept in their own file so the client's other
 * areas merge cleanly.
 *
 * Types mirror the web's `core/product/src/model/search.types.ts` (the Java records
 * `SearchRequest`, `SearchResponse`, `SearchFieldCatalogResponse`) and `UpdateInventoryRequest`.
 *
 * Pure apart from the injected `call`: no Expo or React Native import.
 */
import type { InventoryItem } from './contracts';
import type { HttpMethod } from './transport';

/** How a filter narrows a field (`FilterOp` wire names). */
export type FilterOp = 'in' | 'matches' | 'between' | 'withinDays' | 'exists';

/** `all` = every filter must match; `any` = one is enough. */
export type MatchMode = 'all' | 'any';

export type SearchFieldType = 'text' | 'number' | 'date' | 'enum';

/** Which part of the filter list a field belongs to. */
export type SearchFieldGroup = 'product' | 'pricing' | 'lot' | 'vertical' | 'shop';

/** One filter in the request: a field, how to match it, and the values or range. */
export interface FilterGroup {
  field: string;
  op: FilterOp;
  /** Values for `in`; one pattern for `matches`; the day count for `withinDays`. */
  values: string[];
  /** Lower bound for `between` (`yyyy-MM-dd` or a number as text). */
  from?: string | null;
  /** Upper bound for `between`. */
  to?: string | null;
}

/** Screens that search, for the server's metrics and defaults. */
export type ProductSearchSurface = 'product-search' | 'scan-sell' | 'ingredient-search';

/** (`SearchRequest`) `POST /inventory/search`. */
export interface ProductSearchRequest {
  /** Literal text; `*` is a wildcard (`textMode: 'pattern'`), so no regex ever reaches the server. */
  text: string | null;
  textMode: 'pattern' | null;
  filters: FilterGroup[];
  match: MatchMode;
  /** Field keys whose value counts the answer should carry (at most 6). */
  facets: string[];
  /** `fieldKey:asc|desc`; null for the shop's default order. */
  sort: string | null;
  /** Zero-based. */
  page: number;
  size: number;
  includeZeroStock: boolean;
  surface: ProductSearchSurface;
}

export interface FacetValue {
  value: string;
  label: string;
  count: number;
}

/** (`SearchResponse`) */
export interface ProductSearchResponse {
  data: InventoryItem[];
  page: { page: number; size: number; totalItems: number; totalPages: number };
  /** Field key → values with counts; empty when none were asked for. */
  facets: Record<string, FacetValue[]>;
  /** The sort the server used. */
  appliedSort: string | null;
}

/** One field the shop can filter, count or sort on (`SearchFieldCatalogResponse.Field`). */
export interface SearchFieldDef {
  key: string;
  label: string;
  group: SearchFieldGroup | string;
  type: SearchFieldType;
  ops: FilterOp[];
  /** True when the server can count this field's values. */
  facet: boolean;
  sortable: boolean;
  /** Allowed values of an `enum` field, in display order. */
  values: Array<{ value: string; label: string }>;
}

/** (`GET /inventory/search/fields`) */
export interface SearchFieldCatalog {
  fields: SearchFieldDef[];
  /** `fieldKey:asc|desc` used when the request names no sort. */
  defaultSort: string | null;
}

/**
 * (`UpdateInventoryRequest`) The fields the phone's Edit details sends, only the changed ones. A
 * null field means "keep" to the server, so an emptied one is named in `clearFields`.
 */
export interface ProductUpdate {
  name?: string;
  companyName?: string;
  barcode?: string;
  location?: string;
  hsn?: string;
  description?: string;
  thresholdCount?: number;
  /** Vertical (extension) fields by schema key; null clears one. The server merges the bag. */
  verticalFields?: Record<string, unknown>;
  clearFields?: string[];
}

export interface SearchCalls {
  /** `GET /inventory/search/fields`: what this shop can filter and sort on. */
  searchFields(): Promise<SearchFieldCatalog>;
  /** `POST /inventory/search` with filters, counts, sort and paging. */
  searchProducts(request: ProductSearchRequest): Promise<ProductSearchResponse>;
  /** `GET /inventory/search/values`: values of a text field starting with / containing `q` (20 at most). */
  searchValues(field: string, q: string): Promise<string[]>;
  /** `PUT /inventory/{id}` with product details (not prices: those go through `updatePrices`). */
  updateProduct(inventoryId: string, update: ProductUpdate): Promise<InventoryItem>;
}

export interface SearchCallsDeps {
  call<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
}

/** The most values the server's Find box answers with (`SearchValueSuggester.MAX_RESULTS`). */
export const SEARCH_VALUES_LIMIT = 20;

export function createSearchCalls({ call }: SearchCallsDeps): SearchCalls {
  const enc = encodeURIComponent;
  return {
    async searchFields() {
      const catalog = await call<SearchFieldCatalog | null>('GET', '/inventory/search/fields');
      return {
        fields: (catalog?.fields ?? []).map((field) => ({ ...field, values: field.values ?? [] })),
        defaultSort: catalog?.defaultSort ?? null,
      };
    },

    async searchProducts(request) {
      const body = await call<Partial<ProductSearchResponse> | null>(
        'POST',
        '/inventory/search',
        request,
      );
      return {
        data: Array.isArray(body?.data) ? body.data : [],
        page: body?.page ?? {
          page: request.page,
          size: request.size,
          totalItems: 0,
          totalPages: 0,
        },
        facets: body?.facets ?? {},
        appliedSort: body?.appliedSort ?? null,
      };
    },

    async searchValues(field, q) {
      const text = q.trim();
      const list = await call<string[] | null>(
        'GET',
        `/inventory/search/values?field=${enc(field)}${
          text ? `&q=${enc(text)}` : ''
        }&limit=${SEARCH_VALUES_LIMIT}`,
      );
      return Array.isArray(list) ? list : [];
    },

    async updateProduct(inventoryId, update) {
      const saved = await call<InventoryItem>('PUT', `/inventory/${enc(inventoryId)}`, update);
      // The answer (`InventoryDetailResponse`) carries no `id`: it is the batch that was asked for.
      return { ...saved, id: inventoryId };
    },
  };
}

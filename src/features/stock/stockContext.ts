/** The draft context for the shop: how it prices, its fields and units, today. */
import { useMemo } from 'react';

import type { ShopData } from '../../app/shopData';
import { todayIst } from '../../lib/today';
import type { DraftContext } from './stockDraft';

export function draftContextOf(data: ShopData, today: string = todayIst()): DraftContext {
  return {
    pricing: data.pricing,
    fields: data.stockFields,
    units: data.units,
    businessType: data.businessType,
    today,
  };
}

export function useDraftContext(data: ShopData | null): DraftContext | null {
  return useMemo(() => (data ? draftContextOf(data) : null), [data]);
}

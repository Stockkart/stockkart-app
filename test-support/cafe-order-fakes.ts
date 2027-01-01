/** Parity: cafe (order). Fakes of `src/api/cafeOrderCalls.ts`: reads answer empty, writes never settle. */
import type { CafeOrderCalls } from '../src/api/cafeOrderCalls';

const never = () => new Promise<never>(() => undefined);
const post = (path: string) => ({ url: `https://api.test${path}`, headers: {}, method: 'POST' });

export const CAFE_ORDER_FAKES: Record<keyof CafeOrderCalls, unknown> = {
  editTableOrder: never,
  moveTableOrder: never,
  tableOrderPrintPdf: (id: string, options: { bill?: boolean; reprint?: boolean } = {}) =>
    post(
      `/cafe/table-orders/${id}/print?bill=${options.bill ?? true}${
        options.reprint === undefined ? '' : `&reprint=${options.reprint}`
      }`,
    ),
  kotReprintPdf: (id: string) => post(`/cafe/kots/${id}/reprint`),
  roundPrintPdf: (id: string, kotIds: readonly string[], bill: boolean) =>
    post(`/cafe/purchases/${id}/print?${kotIds.map((k) => `kotIds=${k}`).join('&')}&bill=${bill}`),
  setLineNote: never,
  counterWaiting: async () => [],
  setCounterServed: never,
  cafeCashChange: never,
};

/**
 * How much of a vendor bill is paid now. inventory-api books `invoiceTotal − paidAmount` as vendor
 * credit and reads only `paymentMethod` and `paidAmount` (`InventoryService` credit posting); the
 * cash/online/credit split fields the web sends are not in `VendorPurchaseInvoiceRequest`, so the
 * paid amount must always be sent (an ONLINE bill without it is booked fully as credit).
 */
import { roundMoney } from './money';

/** The four ways the phone offers. */
export type VendorPayment = 'CASH' | 'ONLINE' | 'CREDIT' | 'PART_CASH';

export interface VendorPaymentFields {
  paymentMethod: 'CASH' | 'ONLINE' | 'CREDIT' | 'CREDIT_CASH';
  paidAmount: number;
}

export type VendorPaymentProblem = 'payment.partAmount' | 'payment.partTooMuch';

/** The fields to send, or the problem with the part amount. */
export function vendorPaymentFields(
  way: VendorPayment,
  invoiceTotal: number,
  partAmount?: number | null,
): VendorPaymentFields | VendorPaymentProblem {
  const total = roundMoney(Math.max(0, invoiceTotal));
  switch (way) {
    case 'CASH':
      return { paymentMethod: 'CASH', paidAmount: total };
    case 'ONLINE':
      return { paymentMethod: 'ONLINE', paidAmount: total };
    case 'CREDIT':
      return { paymentMethod: 'CREDIT', paidAmount: 0 };
    case 'PART_CASH': {
      const paid = roundMoney(partAmount ?? NaN);
      if (!(paid > 0)) return 'payment.partAmount';
      if (paid >= total) return 'payment.partTooMuch';
      return { paymentMethod: 'CREDIT_CASH', paidAmount: paid };
    }
  }
}

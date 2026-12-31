/**
 * One analytics report (Sales, Profit, Stock, Customers, Products or Vendors), opened from the
 * hub with its period. Each report is its own screen under `analytics/`: a summary of server
 * figures, the web's charts drawn for a phone, and its lists.
 */
import { useRoute, type RouteProp } from '@react-navigation/native';

import type { RootParams } from '../../navigation/routes';
import { CustomersReport, ProductsReport, VendorsReport } from './analytics/PartyReports';
import { ProfitReport, SalesReport } from './analytics/SalesProfitReports';
import { StockReport } from './analytics/StockReport';

export function AnalyticsReportScreen() {
  const route = useRoute<RouteProp<RootParams, 'AnalyticsReport'>>();
  const { kind, period } = route.params;
  switch (kind) {
    case 'sales':
      return <SalesReport initial={period} />;
    case 'profit':
      return <ProfitReport initial={period} />;
    case 'stock':
      return <StockReport />;
    case 'customers':
      return <CustomersReport initial={period} />;
    case 'products':
      return <ProductsReport initial={period} />;
    case 'vendors':
      return <VendorsReport initial={period} />;
  }
}

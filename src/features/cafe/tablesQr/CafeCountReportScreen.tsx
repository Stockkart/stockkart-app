/**
 * Between two counts (the web's `CafeStockReportPanel.tsx`): pick the count to start from and the
 * count to end on (it opens on the two latest), then one card per ingredient with what was
 * received, what the recipes of the bills sold asked for, what was thrown away and the loss (or
 * "Found extra"), each in the ingredient's unit, as the server returns them. No totals: the units
 * differ, and the web shows none. "Share report" sends the same lines as text.
 *
 * Owner and managers only, like Count (`CafeStockCountService.requireCafeManager`); anyone else
 * sees why and no call is made. A pair the server refuses (the later count picked first) shows its
 * words.
 */
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';

import type { CafeStockCount } from '../../../api/cafeContracts';
import type { CafeStockReport } from '../../../api/cafeTableContracts';
import { useServices, useShop } from '../../../app/services';
import { useShopData } from '../../../app/shopData';
import {
  AppText,
  Card,
  EmptyState,
  Notice,
  OptionSheet,
  PickerField,
  PrimaryButton,
  Screen,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation } from '../../../navigation/routes';
import { fontFamily, useTheme } from '../../../theme';
import { countLabel, defaultPair, reportRow, reportShareText, type ReportRow } from './countReport';

export function CafeCountReportScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { state: shopData } = useShopData();
  const manager =
    shopData.status === 'ready' ? shopData.data.access.stockCorrection?.canApprove === true : null;
  const [share, setShare] = useState<Sharing | null>(null);
  return (
    <Screen
      title={t('cafeReport.title')}
      scroll
      onBack={() => navigation.goBack()}
      backTestID="count-report-back"
      testID="count-report"
      footer={
        share ? (
          <PrimaryButton
            label={t('cafeReport.share')}
            icon="share"
            onPress={share.run}
            testID="count-report-share"
          />
        ) : undefined
      }
    >
      {manager == null ? (
        <SkeletonList rows={4} testID="count-report-loading" />
      ) : manager ? (
        <ReportBody onShare={setShare} />
      ) : (
        <Notice tone="info" title={t('cafe.countManagersOnly')} testID="count-report-denied" />
      )}
    </Screen>
  );
}

/** The report on screen, ready to share (an object: a bare function would be run by `setState`). */
interface Sharing {
  run: () => void;
}

type Picking = 'from' | 'to';

function ReportBody({ onShare }: { onShare: (share: Sharing | null) => void }) {
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const counts = useLoad<CafeStockCount[]>(() => client.stockCounts(), [client]);
  const [chosen, setChosen] = useState<{ from?: string; to?: string }>({});
  const [picking, setPicking] = useState<Picking | null>(null);
  const list = counts.state.data ?? [];
  const start = defaultPair(list);
  const from = chosen.from ?? start?.from ?? '';
  const to = chosen.to ?? start?.to ?? '';
  const report = useLoad<CafeStockReport | null>(
    () => (from && to ? client.stockCountReport(from, to) : Promise.resolve(null)),
    [client, from, to],
  );
  const options = list.map((c) => ({ value: c.id, label: countLabel(c) }));
  const label = (id: string) => options.find((o) => o.value === id)?.label ?? '';
  const data = report.state.status === 'ready' ? report.state.data : null;
  const rows = data?.lines.map(reportRow) ?? [];
  const fromLabel = label(from);
  const toLabel = label(to);
  const shopName = shop.shopName;

  useEffect(() => {
    onShare(
      data && data.lines.length > 0
        ? {
            run: () =>
              void Share.share({ message: reportShareText(shopName, fromLabel, toLabel, data) }),
          }
        : null,
    );
    return () => onShare(null);
  }, [data, fromLabel, toLabel, shopName, onShare]);

  if (counts.state.status === 'failed' && !counts.state.data) {
    return (
      <Notice
        tone="danger"
        title={errorText(counts.state.error).title}
        action={{ label: t('common.retry'), onPress: counts.reload }}
        testID="count-report-load-error"
      />
    );
  }
  if (!counts.state.data) return <SkeletonList rows={4} testID="count-report-loading" />;
  if (!start)
    return <EmptyState sentence={t('cafeReport.needTwo')} testID="count-report-need-two" />;

  return (
    <View style={{ gap: tokens.space.md }}>
      <PickerField
        label={t('cafeReport.fromCount')}
        value={fromLabel}
        placeholder={t('cafeReport.pick')}
        onPress={() => setPicking('from')}
        testID="count-report-from"
      />
      <PickerField
        label={t('cafeReport.toCount')}
        value={toLabel}
        placeholder={t('cafeReport.pick')}
        onPress={() => setPicking('to')}
        testID="count-report-to"
      />
      {report.state.status === 'failed' ? (
        <Notice
          tone="danger"
          title={errorText(report.state.error).title}
          action={
            errorText(report.state.error).retry
              ? { label: t('common.retry'), onPress: report.reload }
              : undefined
          }
          testID="count-report-error"
        />
      ) : report.state.status === 'loading' ? (
        <SkeletonList rows={3} testID="count-report-lines-loading" />
      ) : rows.length === 0 ? (
        <EmptyState sentence={t('cafeReport.nothing')} testID="count-report-nothing" />
      ) : (
        rows.map((row) => <ReportCard key={row.id} row={row} />)
      )}
      <OptionSheet
        visible={picking != null}
        title={picking === 'to' ? t('cafeReport.toCount') : t('cafeReport.fromCount')}
        options={options}
        value={picking === 'to' ? to : from}
        onPick={(id) => {
          setChosen((c) => (picking === 'to' ? { ...c, to: id } : { ...c, from: id }));
          setPicking(null);
        }}
        onCancel={() => setPicking(null)}
        testID="count-report-pick"
      />
    </View>
  );
}

function ReportCard({ row }: { row: ReportRow }) {
  const { tokens } = useTheme();
  const figures: [string, string, string][] = [
    ['received', t('cafeReport.received'), row.received],
    ['used', t('cafeReport.used'), row.used],
    ['thrown', t('cafeReport.thrownAway'), row.thrownAway],
  ];
  return (
    <Card testID={`count-report-line-${row.id}`}>
      <View style={{ gap: tokens.space.sm }}>
        <AppText variant="heading">{row.name}</AppText>
        {figures.map(([key, name, value]) => (
          <View
            key={key}
            style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.space.md }}
          >
            <AppText color="textSecondary" style={{ flexGrow: 1, flexShrink: 1 }}>
              {name}
            </AppText>
            <AppText align="right" testID={`count-report-line-${row.id}-${key}`}>
              {value}
            </AppText>
          </View>
        ))}
        <AppText
          color={
            row.gapTone === 'danger' ? 'danger' : row.gapTone === 'success' ? 'success' : undefined
          }
          style={{ fontFamily: fontFamily.semiBold }}
          testID={`count-report-line-${row.id}-gap`}
        >
          {row.gap}
        </AppText>
        {row.counted ? (
          <AppText variant="secondary" color="textSecondary">
            {row.counted}
          </AppText>
        ) : null}
      </View>
    </Card>
  );
}

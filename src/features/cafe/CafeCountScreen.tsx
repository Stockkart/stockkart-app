/**
 * Count (owner and managers; the server refuses anyone else, so others see a notice and no call is
 * made): every ingredient a recipe uses with its system stock and a Counted box. Only typed lines
 * are sent. A line's system stock is frozen the moment it is first typed in (`cafeForms`), so a
 * pull to refresh cannot move what the count is measured against. After saving, one card per line
 * reads "Loss 300 g", "Found extra 50 g" or "No gap"; past counts are listed below. The report
 * between two counts stays on the computer.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { RefreshControl, ScrollView, TextInput, View } from 'react-native';

import type { CafeStockCount, CafeStockSheet } from '../../api/cafeContracts';
import { useServices } from '../../app/services';
import { useShopData } from '../../app/shopData';
import {
  AppText,
  Card,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  Screen,
  SkeletonList,
} from '../../components';
import { t } from '../../i18n';
import { errorText } from '../../lib/errors';
import { attemptId } from '../../lib/ids';
import { count as countText } from '../../lib/money';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { fontFamily, useTheme } from '../../theme';
import { actionRefused } from '../../theme/haptics';
import { webLink } from '../featureMap';
import {
  countRequest,
  enterCount,
  requestIdAfter,
  shownStock,
  unitLabel,
  wholeNumber,
  type CountEntries,
} from './cafeForms';
import { istDay, istTime } from './orderView';

/** "Loss 300 g", "Found extra 50 g", "No gap": the server's `loss` (below 0 = found extra). */
export function gapText(loss: number, unit: string): string {
  if (loss > 0) return t('cafe.loss', { amount: countText(loss), unit });
  if (loss < 0) return t('cafe.foundExtra', { amount: countText(-loss), unit });
  return t('cafe.noGap');
}

export function CafeCountScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { state: shopData } = useShopData();
  const manager =
    shopData.status === 'ready' ? shopData.data.access.stockCorrection?.canApprove === true : null;
  return (
    <Screen
      title={t('cafe.countTitle')}
      onBack={() => navigation.goBack()}
      backTestID="count-back"
      testID="cafe-count"
    >
      {manager == null ? (
        <SkeletonList rows={4} testID="cafe-count-loading" />
      ) : manager ? (
        <CountBody />
      ) : (
        <Notice tone="info" title={t('cafe.countManagersOnly')} testID="cafe-count-denied" />
      )}
    </Screen>
  );
}

function CountBody() {
  const { client, openUrl, webUrl } = useServices();
  const { tokens } = useTheme();
  const load = () => Promise.all([client.countSheet(), client.stockCounts()]);
  const { state, refreshing, reload } = useLoad<[CafeStockSheet, CafeStockCount[]]>(load, [client]);
  const [entries, setEntries] = useState<CountEntries>({});
  const [requestId, setRequestId] = useState(() => attemptId());
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [result, setResult] = useState<CafeStockCount | null>(null);
  const sheet = state.data?.[0]?.lines ?? [];
  const past = state.data?.[1] ?? [];
  const request = countRequest(requestId, sheet, entries);
  const typed = Object.keys(entries).length;

  const [tried, setTried] = useState(false);

  async function save() {
    if (saving) return;
    setTried(true);
    if (!request) return;
    setSaving(true);
    setFailure(null);
    try {
      const saved = await client.saveStockCount(request);
      setResult(saved);
      setEntries({});
      setTried(false);
      setRequestId(attemptId());
      reload();
    } catch (error) {
      void actionRefused();
      setFailure(error);
      setRequestId(requestIdAfter(error, requestId));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: tokens.space.md, paddingBottom: tokens.space.md }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
        keyboardShouldPersistTaps="handled"
      >
        {result ? (
          <Card testID="count-result">
            <AppText variant="heading">{t('cafe.countSaved')}</AppText>
            {result.lines.map((line) => (
              <AppText key={line.productId} testID={`count-result-${line.productId}`}>
                {t('cafe.countResultLine', {
                  name: line.productName ?? '',
                  gap: gapText(line.loss, unitLabel(line.baseUnit)),
                })}
              </AppText>
            ))}
          </Card>
        ) : null}
        {failure ? (
          <Notice tone="danger" title={errorText(failure).title} testID="count-error" />
        ) : null}
        {state.status === 'failed' && !state.data ? (
          <Notice
            tone="danger"
            title={errorText(state.error).title}
            action={{ label: t('common.retry'), onPress: reload }}
            testID="count-load-error"
          />
        ) : !state.data ? (
          <SkeletonList rows={4} testID="count-loading" />
        ) : sheet.length === 0 ? (
          <EmptyState sentence={t('cafe.countNothing')} testID="count-empty" />
        ) : (
          <>
            <AppText color="textSecondary">{t('cafe.countIntro')}</AppText>
            <Card flush testID="count-sheet">
              {sheet.map((line, i) => {
                const unit = unitLabel(line.baseUnit);
                const entry = entries[line.productId];
                const bad = entry != null && wholeNumber(entry.counted) == null;
                return (
                  <View
                    key={line.productId}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: tokens.space.sm,
                      padding: tokens.space.md,
                      borderBottomWidth: i === sheet.length - 1 ? 0 : 1,
                      borderBottomColor: tokens.color.borderDefault,
                    }}
                    testID={`count-line-${line.productId}`}
                  >
                    <View style={{ flex: 1, gap: tokens.space.xs }}>
                      <AppText>{line.name}</AppText>
                      <AppText
                        variant="secondary"
                        color={bad ? 'danger' : 'textSecondary'}
                        testID={`count-line-${line.productId}-system`}
                      >
                        {bad
                          ? t('cafe.wholeAmount')
                          : t('cafe.systemStock', {
                              amount: countText(shownStock(entries, line)),
                              unit,
                            })}
                      </AppText>
                    </View>
                    <TextInput
                      value={entry?.counted ?? ''}
                      onChangeText={(text) => setEntries((e) => enterCount(e, line, text))}
                      keyboardType="number-pad"
                      placeholder={unit}
                      placeholderTextColor={tokens.color.textMuted}
                      accessibilityLabel={t('cafe.countedLabel', { name: line.name, unit })}
                      style={{
                        width: 110,
                        minHeight: 48,
                        paddingHorizontal: tokens.space.sm,
                        borderWidth: 1,
                        borderRadius: tokens.radius.field,
                        borderColor: bad ? tokens.color.danger : tokens.color.borderStrong,
                        color: tokens.color.textPrimary,
                        backgroundColor: tokens.color.bgElevated,
                        fontFamily: fontFamily.regular,
                        fontSize: 16,
                        textAlign: 'right',
                      }}
                      testID={`count-line-${line.productId}-input`}
                    />
                  </View>
                );
              })}
            </Card>
          </>
        )}
        {past.length > 0 ? (
          <>
            <AppText variant="heading">{t('cafe.pastCounts')}</AppText>
            <ListCard>
              {past.map((c, i) => (
                <ListRow
                  key={c.id}
                  label={t('cafe.pastCount', {
                    date: istDay(c.countedAt),
                    time: istTime(c.countedAt),
                  })}
                  line={t('cafe.pastCountLine', { count: c.lines.length })}
                  icon="count"
                  last={i === past.length - 1}
                  testID={`count-past-${c.id}`}
                />
              ))}
            </ListCard>
          </>
        ) : null}
        <ListCard>
          <ListRow
            icon="computer"
            label={t('cafe.countReportOnComputer')}
            line={t('cafe.countReportLine')}
            onPress={() => openUrl(webLink(webUrl, { path: '/dashboard/cafe-count' }))}
            last
            testID="count-computer"
          />
        </ListCard>
      </ScrollView>
      <View style={{ paddingTop: tokens.space.sm, gap: tokens.space.sm }}>
        {tried && request == null && sheet.length > 0 ? (
          <AppText
            variant="secondary"
            color="danger"
            accessibilityLiveRegion="polite"
            testID="count-problem"
          >
            {typed > 0 ? t('cafe.countFix') : t('cafe.countNeedOne')}
          </AppText>
        ) : null}
        {sheet.length > 0 ? (
          <PrimaryButton
            label={typed > 0 ? t('cafe.saveCount', { count: typed }) : t('cafe.saveCountEmpty')}
            onPress={() => void save()}
            loading={saving}
            disabled={saving}
            testID="count-save"
          />
        ) : null}
      </View>
    </View>
  );
}

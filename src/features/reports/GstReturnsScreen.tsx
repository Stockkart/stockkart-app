/**
 * GST returns (the web's Taxes page): one month (India time) and one return at a time, GSTR-1,
 * GSTR-2 or GSTR-3B, as summary cards of the server's figures, loading only the return shown.
 * GSTR-1 warns about sale lines whose HSN the GST portal will reject. Share sends the server's
 * Excel (and, for GSTR-1, the GST portal's offline JSON); it is offered once the return has
 * loaded, so a refusal such as "Shop state is not configured…" shows word for word first.
 * The line-by-line tables stay on the computer.
 */
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';

import { useServices, useShop } from '../../app/services';
import {
  AppText,
  BottomSheet,
  ChoiceChips,
  DateSheet,
  EmptyState,
  Notice,
  OptionSheet,
  PrimaryButton,
  Screen,
  type Choice,
} from '../../components';
import { t } from '../../i18n';
import { gstFileName, type GstFileKind } from '../../lib/reportFiles';
import { gstMonth, previousMonth } from '../../lib/reportPeriod';
import { todayIst } from '../../lib/today';
import { useLoad } from '../../lib/useLoad';
import type { RootNavigation } from '../../navigation/routes';
import { useTheme } from '../../theme';
import { shortDate } from '../products/productView';
import { GST_RETURNS, gstr1Groups, gstr2Groups, gstr3bGroups, type GstReturn } from './gstView';
import {
  ComputerRows,
  FigureCard,
  ReportProblem,
  ReportScroll,
  ReportSkeleton,
  ShareProblem,
  useReportShare,
} from './ReportParts';
import type { FigureGroup } from './reportView';
import type { GstHsnIssue } from '../../api/contracts';

type MonthChoice = 'this' | 'last' | 'pick';

/** `Dec 2026` for `2026-12`. */
export function monthLabel(month: string): string {
  return shortDate(`${month}-01`).replace(/^\d+\s+/, '');
}

interface Loaded {
  groups: FigureGroup[];
  issues: GstHsnIssue[];
}

export function GstReturnsScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const shop = useShop();
  const { tokens } = useTheme();
  const today = todayIst();
  const thisMonth = gstMonth(today);
  const [kind, setKind] = useState<GstReturn>('gstr1');
  const [month, setMonth] = useState(thisMonth);
  const [picking, setPicking] = useState(false);
  const [choosingFile, setChoosingFile] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  const { share, sharing, problem } = useReportShare();

  const { state, refreshing, reload } = useLoad<Loaded>(async () => {
    if (kind === 'gstr1') {
      const r = await client.gstr1(month);
      return { groups: gstr1Groups(r), issues: r.hsnIssues ?? [] };
    }
    if (kind === 'gstr2') return { groups: gstr2Groups(await client.gstr2(month)), issues: [] };
    return { groups: gstr3bGroups(await client.gstr3b(month)), issues: [] };
  }, [client, shop.shopId, kind, month]);

  const monthChoice: MonthChoice =
    month === thisMonth ? 'this' : month === previousMonth(thisMonth) ? 'last' : 'pick';
  const months: readonly Choice<MonthChoice>[] = [
    { value: 'this', label: t('gst.thisMonth') },
    { value: 'last', label: t('gst.lastMonth') },
    {
      value: 'pick',
      label: monthChoice === 'pick' ? monthLabel(month) : t('gst.pickMonth'),
    },
  ];
  const returns: readonly Choice<GstReturn>[] = GST_RETURNS.map((r) => ({
    value: r.value,
    label: t(r.label),
  }));
  const issues = state.data?.issues ?? [];

  function shareFile(fileKind: GstFileKind) {
    void share(
      client.gstFile(fileKind, month),
      gstFileName(fileKind, month),
      fileKind === 'gstr1-json' ? 'json' : 'xlsx',
    );
  }

  return (
    <Screen
      title={t('gst.title')}
      onBack={() => navigation.goBack()}
      backTestID="gst-back"
      testID="gst"
      footer={
        <PrimaryButton
          label={kind === 'gstr1' ? t('reports.share') : t('gst.shareExcel')}
          icon="share"
          onPress={() => (kind === 'gstr1' ? setChoosingFile(true) : shareFile(kind))}
          disabled={state.status !== 'ready'}
          loading={sharing}
          testID="gst-share"
        />
      }
    >
      <ReportScroll refreshing={refreshing} onRefresh={reload}>
        <ChoiceChips
          choices={returns}
          value={kind}
          onChange={setKind}
          label={t('gst.return')}
          testID="gst-return"
        />
        <ChoiceChips
          choices={months}
          value={monthChoice}
          onChange={(c) =>
            c === 'this'
              ? setMonth(thisMonth)
              : c === 'last'
              ? setMonth(previousMonth(thisMonth))
              : setPicking(true)
          }
          label={t('gst.month')}
          testID="gst-month"
        />
        <AppText variant="secondary" color="textSecondary" testID="gst-month-label">
          {t('gst.monthLine', { month: monthLabel(month) })}
        </AppText>
        <ShareProblem problem={problem} testID="gst-share-problem" />
        {state.status === 'failed' ? (
          <ReportProblem error={state.error} onRetry={reload} testID="gst-error" />
        ) : state.status === 'loading' && !state.data ? (
          <ReportSkeleton testID="gst-loading" />
        ) : state.data ? (
          <View style={{ gap: tokens.space.md }}>
            {issues.length > 0 ? (
              <Notice
                tone="warning"
                title={t('gst.hsnIssues', { count: issues.length })}
                line={t('gst.hsnIssuesLine')}
                action={{ label: t('gst.seeLines'), onPress: () => setShowIssues(true) }}
                testID="gst-hsn"
              />
            ) : null}
            {state.data.groups.length === 0 ? (
              <EmptyState sentence={t('gst.nothing')} testID="gst-none" />
            ) : (
              state.data.groups.map((g) => (
                <FigureCard
                  key={g.key}
                  title={g.title}
                  figures={g.figures}
                  testID={`gst-${g.key}`}
                />
              ))
            )}
          </View>
        ) : null}
        <ComputerRows
          rows={[{ label: 'gst.linesOnComputer', path: '/dashboard/taxes' }]}
          testID="gst-computer"
        />
      </ReportScroll>
      <DateSheet
        visible={picking}
        title={t('gst.pickMonth')}
        value={`${month}-01`}
        max={today}
        today={today}
        onDone={(day) => {
          setPicking(false);
          setMonth(gstMonth(day));
        }}
        onCancel={() => setPicking(false)}
        testID="gst-pick"
      />
      <OptionSheet
        visible={choosingFile}
        title={t('reports.shareAs')}
        options={[
          { value: 'gstr1', label: t('reports.excel'), line: t('gst.excelLine') },
          { value: 'gstr1-json', label: t('gst.portalFile'), line: t('gst.portalLine') },
        ]}
        value={null}
        onPick={(v) => {
          setChoosingFile(false);
          shareFile(v as GstFileKind);
        }}
        onCancel={() => setChoosingFile(false)}
        testID="gst-file"
      />
      <BottomSheet
        visible={showIssues}
        closeLabel={t('common.done')}
        onClose={() => setShowIssues(false)}
        testID="gst-hsn-sheet"
      >
        <View style={{ gap: tokens.space.sm }}>
          <AppText variant="heading" accessibilityRole="header">
            {t('gst.hsnTitle')}
          </AppText>
          {issues.map((issue, i) => (
            <AppText key={`${issue.documentNo}-${i}`} testID={`gst-hsn-${i}`}>
              {[
                issue.documentNo,
                issue.itemName,
                issue.hsn ? t('gst.hsnIs', { hsn: issue.hsn }) : t('gst.noHsn'),
              ].join(' · ')}
            </AppText>
          ))}
          <AppText variant="secondary" color="textSecondary">
            {t('gst.hsnFix')}
          </AppText>
        </View>
      </BottomSheet>
    </Screen>
  );
}

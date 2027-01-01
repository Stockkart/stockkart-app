/**
 * Extras: the shop's groups of choices a guest picks with a dish ("Milk", "Add-ons"). The web
 * keeps them in Menu settings (`ExtraGroupsEditor.tsx`); on the phone they are a list, one group
 * per row, and a group opens its own form. A group is made once and offered on any dish.
 */
import { useNavigation } from '@react-navigation/native';
import { View } from 'react-native';

import { useServices } from '../../../app/services';
import {
  AppText,
  EmptyState,
  ListCard,
  ListRow,
  Notice,
  PrimaryButton,
  RefreshScroll,
  Screen,
  SkeletonList,
} from '../../../components';
import { t } from '../../../i18n';
import { errorText } from '../../../lib/errors';
import { dotJoin, nb } from '../../../lib/text';
import { useFocusReload } from '../../../lib/useFocusReload';
import { useLoad } from '../../../lib/useLoad';
import type { RootNavigation } from '../../../navigation/routes';
import { useTheme } from '../../../theme';
import { groupOptionsText, groupRuleText } from './groupForm';
import { dishesUsing } from './menuOps';

export function ExtrasScreen() {
  const navigation = useNavigation<RootNavigation>();
  const { client } = useServices();
  const { tokens } = useTheme();
  const { state, refreshing, reload } = useLoad(() => client.menu(), [client]);
  useFocusReload(reload);
  const menu = state.data;
  const groups = menu?.extraGroups ?? [];

  return (
    <Screen
      title={t('menuEdit.extras')}
      onBack={() => navigation.goBack()}
      backTestID="extras-back"
      testID="extras"
      footer={
        menu ? (
          <PrimaryButton
            label={t('menuEdit.newGroup')}
            icon="plus"
            onPress={() => navigation.navigate('CafeExtraGroup', {})}
            testID="extras-new"
          />
        ) : undefined
      }
    >
      <RefreshScroll refreshing={refreshing} onRefresh={reload}>
        <View style={{ gap: tokens.space.md }}>
          <AppText color="textSecondary">{t('menuEdit.extrasIntro')}</AppText>
          {state.status === 'failed' && !menu ? (
            <Notice
              tone="danger"
              title={errorText(state.error).title}
              action={{ label: t('common.retry'), onPress: reload }}
              testID="extras-load-error"
            />
          ) : !menu ? (
            <SkeletonList rows={3} testID="extras-loading" />
          ) : groups.length === 0 ? (
            <EmptyState icon="dish" sentence={t('menuEdit.extrasEmpty')} testID="extras-empty" />
          ) : (
            <ListCard>
              {groups.map((g, i) => {
                const used = dishesUsing(menu, g.id).length;
                return (
                  <ListRow
                    key={g.id}
                    label={g.name}
                    line={dotJoin(
                      `${groupRuleText(g)}: ${groupOptionsText(g)}`,
                      nb(
                        used === 0
                          ? t('menuEdit.onNoDish')
                          : t('menuEdit.onDishes', { count: used }),
                      ),
                    )}
                    onPress={() => navigation.navigate('CafeExtraGroup', { groupId: g.id })}
                    last={i === groups.length - 1}
                    testID={`extras-${g.id}`}
                  />
                );
              })}
            </ListCard>
          )}
        </View>
      </RefreshScroll>
    </Screen>
  );
}

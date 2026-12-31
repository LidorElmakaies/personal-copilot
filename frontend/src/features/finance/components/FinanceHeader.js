import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import PillButton from '../../../shared/components/base/buttons/PillButton';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import MonthSwitcher from './MonthSwitcher';

// The Finance tab's month row (screen 1), under the tab's TabTitleBar: the month, Monthly check, and
// Finance settings as a card icon (cards and statement-day reminders) — the corner gear is the app's.
export default function FinanceHeader({
  month,
  onPrevious,
  onNext,
  onMonthlyCheck,
  onSettings,
}) {
  const { colors } = useAppTheme();
  const translate = useTranslate();

  return (
    <View style={styles.row}>
      <View style={styles.month}>
        <MonthSwitcher month={month} onPrevious={onPrevious} onNext={onNext} />
      </View>
      <PillButton
        label={translate('finance.monthlyCheck')}
        onPress={onMonthlyCheck}
      />
      <Pressable
        onPress={onSettings}
        accessibilityRole="button"
        accessibilityLabel={translate('financeSettings.title')}
        testID="finance-settings"
        style={({ pressed }) => [
          styles.settings,
          { backgroundColor: colors.card, borderColor: colors.cardBorder },
          pressed && styles.pressed,
        ]}
      >
        <Ionicons name="card-outline" size={22} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  month: { flex: 1 },
  settings: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import { entryDetails, formatShekels } from '../utils/format';

// One entry in the list (screen 1): "not sent" while it waits for the PC, "not saved" once the PC refused
// it (artboard 36).
export default function EntryRow({ entry, category, day, onPress }) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const received = entry.direction === 'income';
  const badge = (label, color, bg) => (
    <Text style={[styles.badge, { color, backgroundColor: bg }]}>{label}</Text>
  );

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.main}>
        <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
          {entry.description}
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.details, { color: colors.textMuted }]}
        >
          {entryDetails(translate, entry, category, day)}
        </Text>
      </View>
      {entry.refused
        ? badge(translate('finance.notSaved'), colors.error, colors.errorBg)
        : entry.notSent &&
          badge(translate('finance.notSent'), colors.pending, colors.pendingBg)}
      {entry.statementLine &&
        badge(translate('finance.matched'), colors.success, colors.successBg)}
      <Text
        style={[
          styles.amount,
          { color: received ? colors.success : colors.text },
        ]}
      >
        {received && '+'}
        {formatShekels(entry.amountAgorot)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  pressed: { opacity: 0.6 },
  main: { flex: 1, gap: 2 },
  title: { fontSize: 15 },
  details: { fontSize: 12 },
  badge: {
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  amount: { fontSize: 15, fontWeight: '500' },
});

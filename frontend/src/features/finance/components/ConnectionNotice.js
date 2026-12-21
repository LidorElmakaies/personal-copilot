import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Alert from '../../../shared/components/base/feedback/Alert';
import { count } from '../../../shared/i18n/format';
import { useIsRTL, useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';

// Screen 1's notes on the server link: unreachable, or entries still waiting to be sent; and, on its own, the
// entries the server refused (`refused`, artboard 36), which `onOpenRefused` opens. Both can show.
export default function ConnectionNotice({
  reachable,
  waiting = 0,
  refused = 0,
  onOpenRefused,
}) {
  const translate = useTranslate();
  const { colors } = useAppTheme();
  const rtl = useIsRTL();
  const link = !reachable || waiting > 0;
  if (!link && refused === 0) return null;
  return (
    <View style={styles.column}>
      {refused > 0 && (
        <Pressable
          onPress={onOpenRefused}
          disabled={!onOpenRefused}
          accessibilityRole="button"
          testID="refused-notice"
          style={({ pressed }) => [
            styles.refused,
            {
              backgroundColor: colors.errorBg,
              borderColor: colors.errorBorder,
            },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.refusedText, { color: colors.error }]}>
            {count(translate, 'count.refusedByServer', refused)}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={colors.error}
            style={rtl && styles.flip}
          />
        </Pressable>
      )}
      {link && (
        <Alert variant="warning">
          {reachable
            ? count(translate, 'count.waitingForServer', waiting)
            : translate('finance.unreachable')}
        </Alert>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: 10 },
  refused: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 44,
  },
  pressed: { opacity: 0.6 },
  refusedText: { flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  flip: { transform: [{ scaleX: -1 }] },
});

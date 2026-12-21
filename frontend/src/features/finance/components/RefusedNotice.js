import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import GradientButton from '../../../shared/components/base/buttons/GradientButton';
import { usePlainInHebrew, useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';

// Artboard 37: an entry the server refused — why (`reason`: `{ key, params }`, utils/refusal.js), Edit it, and
// Try again (sends it as it is; `retrying` while it's on its way, a second tap ignored).
export default function RefusedNotice({ reason, onEdit, onRetry, retrying }) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const plain = usePlainInHebrew();
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.box,
        { backgroundColor: colors.errorBg, borderColor: colors.errorBorder },
      ]}
    >
      <Text style={[styles.title, { color: colors.error }]}>
        {translate('finance.refusedTitle')}
      </Text>
      <Text style={[styles.reason, { color: colors.text }]}>
        {translate(reason.key, reason.params)}
      </Text>
      <View style={styles.buttons}>
        <GradientButton
          label={translate('finance.refusedEdit')}
          onPress={onEdit}
          style={styles.button}
          testID="refused-edit"
        />
        <Pressable
          onPress={retrying ? undefined : onRetry}
          accessibilityRole="button"
          accessibilityState={{ busy: !!retrying }}
          testID="refused-retry"
          style={({ pressed }) => [
            styles.button,
            styles.retry,
            { borderColor: colors.cardBorder },
            pressed && styles.pressed,
          ]}
        >
          {retrying ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <Text style={[styles.retryLabel, plain, { color: colors.text }]}>
              {translate('finance.refusedRetry')}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 },
  title: { fontSize: 15, fontWeight: '600' },
  reason: { fontSize: 14, lineHeight: 20 },
  buttons: { flexDirection: 'row', gap: 10 },
  button: { flex: 1 },
  retry: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // GradientButton's label beside it: capitals, letter-spaced (plain in Hebrew).
  retryLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  pressed: { opacity: 0.6 },
});

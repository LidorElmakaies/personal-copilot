import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import GradientButton from '../../../shared/components/base/buttons/GradientButton';
import GlowCard from '../../../shared/components/base/layout/GlowCard';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';

// What screen 1 shows while a month has nothing to show yet: loading, or why it can't load — the server out
// of reach or an error — with Retry. Screen 6 says it of its statement (`failedKey`, `unreachableKey`).
export default function FinanceStatus({
  state,
  unreachable = false,
  onRetry,
  failedKey = 'finance.loadFailed',
  unreachableKey = 'finance.unreachable',
}) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const failed = state === 'failed';
  return (
    <GlowCard>
      <View style={styles.card}>
        {!failed && <ActivityIndicator color={colors.accent} />}
        <Text
          style={[styles.message, { color: colors.textMuted }]}
          accessibilityLiveRegion="polite"
        >
          {translate(
            !failed
              ? 'finance.loading'
              : unreachable
                ? unreachableKey
                : failedKey,
          )}
        </Text>
        {failed && (
          <GradientButton
            label={translate('common.retry')}
            onPress={onRetry}
            contentStyle={styles.retry}
          />
        )}
      </View>
    </GlowCard>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', gap: 14 },
  message: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  retry: { paddingVertical: 8, paddingHorizontal: 24 },
});

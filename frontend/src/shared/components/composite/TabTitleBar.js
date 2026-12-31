import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePlainInHebrew, useTranslate } from '../../i18n/translate';
import { useAppTheme } from '../../theme/useAppTheme';

// The top of each tab (app-frame plan, look B): the tab's name, and in the corner the round buttons —
// Settings (a gear, opening the Settings screen), then `children` (the account button, F2). Sits
// above the tab's scroll view, so it stays put.
export default function TabTitleBar({ title, children }) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const plain = usePlainInHebrew();
  return (
    <View style={styles.bar}>
      <Text
        style={[styles.title, { color: colors.text }, plain]}
        numberOfLines={1}
        accessibilityRole="header"
      >
        {title}
      </Text>
      <View style={styles.buttons}>
        <Pressable
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel={translate('settings.title')}
          testID="open-settings"
          style={({ pressed }) => [
            styles.round,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="settings-outline" size={20} color={colors.text} />
        </Pressable>
        {children}
      </View>
    </View>
  );
}

// The size and look of a corner button, for the account button beside the gear.
export const ROUND_SIZE = 40;

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 52,
    paddingBottom: 8,
  },
  title: { flex: 1, fontSize: 32, fontWeight: '800', letterSpacing: 0.3 },
  buttons: { flexDirection: 'row', gap: 10 },
  round: {
    width: ROUND_SIZE,
    height: ROUND_SIZE,
    borderRadius: ROUND_SIZE / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});

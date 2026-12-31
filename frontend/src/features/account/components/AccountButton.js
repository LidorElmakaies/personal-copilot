import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useSelector } from 'react-redux';
import { ROUND_SIZE } from '../../../shared/components/composite/TabTitleBar';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import { selectUser } from '../store/authSlice';

// The corner button beside the gear (app-frame F2), passed to each tab's TabTitleBar. A guest: a
// person icon that opens login (AuthGate brings you back). Logged in: your initial, in the accent,
// opening Account.
export default function AccountButton() {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const user = useSelector(selectUser);
  const initial = user?.email?.[0]?.toUpperCase();

  return (
    <Pressable
      onPress={() => router.push(user ? '/account' : '/login')}
      accessibilityRole="button"
      accessibilityLabel={translate(user ? 'account.title' : 'auth.logIn')}
      testID="account-button"
      style={({ pressed }) => [
        styles.round,
        user
          ? { backgroundColor: colors.card, borderColor: colors.primary }
          : { backgroundColor: colors.card, borderColor: colors.cardBorder },
        pressed && styles.pressed,
      ]}
    >
      {user ? (
        <Text style={[styles.initial, { color: colors.primary }]}>{initial}</Text>
      ) : (
        <Ionicons name="person-outline" size={20} color={colors.text} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: {
    width: ROUND_SIZE,
    height: ROUND_SIZE,
    borderRadius: ROUND_SIZE / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});

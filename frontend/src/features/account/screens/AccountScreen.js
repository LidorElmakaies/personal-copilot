import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSelector } from 'react-redux';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import AccountCard from '../components/AccountCard';
import DeleteAccountCard from '../components/DeleteAccountCard';
import LogoutCard from '../components/LogoutCard';
import ProfileCard from '../components/ProfileCard';
import RequireAuthNotice from '../components/RequireAuthNotice';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { selectUser } from '../store/authSlice';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

// Account (app-frame F2; canvas: Account): a screen over the tabs, opened by the corner button with
// your initial — who you are, then email/password, profile, Log out and Delete account. Logging out
// (or deleting) here goes back to the tab, where the button turns into the guest's person icon.
// The cards only render while signed in, so signing out unmounts them — every open form starts
// closed for the next session, and ProfileCard refetches on its next mount.
export default function AccountScreen() {
  const isAuthenticated = useRequireAuth();
  const user = useSelector(selectUser);
  const profile = useSelector((state) => state.profile.profile);
  const { colors } = useAppTheme();
  const translate = useTranslate();

  const wasIn = useRef(isAuthenticated);
  useEffect(() => {
    if (wasIn.current && !isAuthenticated) back();
    wasIn.current = isAuthenticated;
  }, [isAuthenticated]);

  if (!isAuthenticated) {
    return (
      <RequireAuthNotice
        title={translate('account.title')}
        message={translate('account.logInToView')}
      />
    );
  }

  const name = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ');
  return (
    <AmbientBackground>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.title}>
          <BackButton onPress={back} />
          <Text style={[styles.heading, { color: colors.text }]}>
            {translate('account.title')}
          </Text>
        </View>
        <View style={styles.who}>
          <View
            style={[
              styles.avatar,
              { backgroundColor: colors.card, borderColor: colors.primary },
            ]}
          >
            <Text style={[styles.initial, { color: colors.primary }]}>
              {user?.email?.[0]?.toUpperCase()}
            </Text>
          </View>
          <View style={styles.whoText}>
            {name ? (
              <Text style={[styles.name, { color: colors.text }]}>{name}</Text>
            ) : null}
            <Text style={[styles.email, { color: colors.textMuted }]}>
              {user?.email}
            </Text>
          </View>
        </View>
        <AccountCard />
        <ProfileCard />
        <LogoutCard />
        <DeleteAccountCard />
      </ScrollView>
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, paddingTop: 52, gap: 14 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heading: { fontSize: 28, fontWeight: '600' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontSize: 22, fontWeight: '700' },
  whoText: { flex: 1, gap: 2 },
  name: { fontSize: 18, fontWeight: '700' },
  email: { fontSize: 14 },
});

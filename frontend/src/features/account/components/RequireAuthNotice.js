import { useRouter } from 'expo-router';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSelector } from 'react-redux';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import Alert from '../../../shared/components/base/feedback/Alert';
import GlowCard from '../../../shared/components/base/layout/GlowCard';
import GradientButton from '../../../shared/components/base/buttons/GradientButton';
import TabTitleBar from '../../../shared/components/composite/TabTitleBar';
import AccountButton from './AccountButton';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';

// Composite component — pairs with useRequireAuth (and useHasRole) as the standard fallback for any
// screen that needs login: Log In, and a link to register. `showLogin={false}` for a signed-in user
// who lacks the role. A session the server ended shows why here (the auth notice). `asTab`: a tab's
// view (the Finance tab), under the tab's TabTitleBar instead of a plain heading.
export default function RequireAuthNotice({
  title,
  message,
  showLogin = true,
  asTab = false,
}) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const notice = useSelector((state) => state.auth.notice);

  return (
    <AmbientBackground>
      {asTab ? (
        <TabTitleBar title={title}>
          <AccountButton />
        </TabTitleBar>
      ) : null}
      <View style={[styles.container, asTab && styles.underBar]}>
        {asTab ? null : (
          <Text style={[styles.heading, { color: colors.text }]}>{title}</Text>
        )}
        {showLogin && notice ? (
          <Alert variant="warning">{translate(notice)}</Alert>
        ) : null}
        <GlowCard>
          <Text style={[styles.message, { color: colors.text }]}>
            {message}
          </Text>
          {showLogin ? (
            <>
              <GradientButton
                label={translate('auth.logIn')}
                onPress={() => router.push('/login')}
                style={styles.button}
              />
              <TouchableOpacity
                onPress={() => router.push('/register')}
                style={styles.link}
              >
                <Text style={[styles.linkText, { color: colors.textMuted }]}>
                  {translate('auth.noAccount')}{' '}
                  <Text style={[styles.bold, { color: colors.primary }]}>
                    {translate('auth.register')}
                  </Text>
                </Text>
              </TouchableOpacity>
            </>
          ) : null}
        </GlowCard>
      </View>
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, paddingTop: 64, gap: 14 },
  underBar: { paddingTop: 8 },
  heading: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  message: { fontSize: 14, lineHeight: 20, marginBottom: 16 },
  button: { marginTop: 0 },
  link: { alignItems: 'center', paddingTop: 14 },
  linkText: { fontSize: 14, textAlign: 'center' },
  bold: { fontWeight: '700' },
});

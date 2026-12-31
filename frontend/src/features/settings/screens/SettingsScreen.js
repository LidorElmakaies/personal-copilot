import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import VersionInfo from '../../../shared/components/base/feedback/VersionInfo';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import ThemeCard from '../../../shared/components/composite/ThemeCard';
import { changeLanguage } from '../../../shared/i18n/languageSlice';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import LanguageCard from '../components/LanguageCard';
import NotificationsCard from '../components/NotificationsCard';

// Settings (app-frame plan F1; canvas: Settings): a screen over the tabs, opened by each tab's gear —
// the language, the theme, this phone's notifications and the app's version. All kept on the phone,
// no login.
export default function SettingsScreen() {
  const dispatch = useDispatch();
  const language = useSelector((state) => state.language.code);
  const { colors } = useAppTheme();
  const translate = useTranslate();

  return (
    <AmbientBackground>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.title}>
          <BackButton
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace('/')
            }
          />
          <Text style={[styles.heading, { color: colors.text }]}>
            {translate('settings.title')}
          </Text>
        </View>
        <LanguageCard
          value={language}
          onChange={(code) => dispatch(changeLanguage(code))}
        />
        <ThemeCard />
        <NotificationsCard />
        <VersionInfo />
      </ScrollView>
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 20, paddingTop: 52, gap: 16 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heading: { fontSize: 28, fontWeight: '600' },
});

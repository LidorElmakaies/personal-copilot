import { router } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import FinanceSettings from '../components/FinanceSettings';
import FinanceStatus from '../components/FinanceStatus';
import {
  addCard,
  fetchCards,
  reminderSettingsChanged,
  removeCard,
  selectCardList,
  selectReminderSettings,
  setBillingDay,
} from '../store/financeSlice';

// Screen 10, Finance's settings, opened from the header's icon: your cards from the server (asked again on
// every opening), the reminders' switch and time kept on the phone.
export default function FinanceSettingsScreen() {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const dispatch = useDispatch();
  const cards = useSelector(selectCardList);
  const { status, error } = useSelector((state) => state.finance.cards);
  const reminders = useSelector(selectReminderSettings);
  useEffect(() => {
    dispatch(fetchCards());
  }, [dispatch]);

  return (
    <AmbientBackground>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.title}>
          <BackButton onPress={() => router.back()} />
          <Text style={[styles.titleText, { color: colors.text }]}>
            {translate('financeSettings.title')}
          </Text>
        </View>
        {cards ? (
          <FinanceSettings
            cards={cards}
            reminders={reminders}
            onBillingDay={(card, billingDay) =>
              dispatch(
                setBillingDay({
                  id: card.id,
                  billingDay,
                  was: card.billingDay,
                }),
              ).unwrap()
            }
            onAddCard={(last4) => dispatch(addCard(last4)).unwrap()}
            onRemoveCard={(card) => dispatch(removeCard(card.id)).unwrap()}
            onRemindersChange={(part) =>
              dispatch(reminderSettingsChanged(part))
            }
            onCategories={() => router.push('/finance-categories')}
          />
        ) : (
          <FinanceStatus
            state={status === 'failed' ? 'failed' : 'loading'}
            unreachable={!!error?.unreachable}
            onRetry={() => dispatch(fetchCards())}
            failedKey="financeSettings.loadFailed"
            unreachableKey="financeSettings.unreachable"
          />
        )}
      </ScrollView>
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 64, gap: 16 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleText: { flex: 1, fontSize: 21, fontWeight: '600' },
});

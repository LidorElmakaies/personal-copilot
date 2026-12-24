import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useDispatch } from 'react-redux';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import CardChips from '../components/CardChips';
import StatementSource from '../components/StatementSource';
import { STATEMENT_CARDS } from '../mocks';
import { pickStatementFile, uploadStatement } from '../store/financeSlice';

// Screen 4, the monthly check: which card (example cards until L7.1), then its statement — Choose file…
// is Android's file picker. Check sends it; screen 5 follows it by its id.
export default function StatementCheckScreen() {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const dispatch = useDispatch();
  const [card, setCard] = useState(STATEMENT_CARDS[0]?.last4 ?? null);
  const [file, setFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState(null);

  const chooseFile = async () => {
    const picked = await dispatch(pickStatementFile()).unwrap();
    if (picked) {
      setFile(picked);
      setFailure(null);
    }
  };

  const check = async ({ source, text, totalAgorot }) => {
    setSending(true);
    setFailure(null);
    try {
      const { id } = await dispatch(
        uploadStatement(
          source === 'file'
            ? { cardLast4: card, file }
            : { cardLast4: card, text, declaredTotalAgorot: totalAgorot },
        ),
      ).unwrap();
      router.push({ pathname: '/finance-reading', params: { source, id } });
    } catch (error) {
      setFailure(error?.unreachable ? 'unreachable' : 'failed');
    } finally {
      setSending(false);
    }
  };
  const issuer = STATEMENT_CARDS.find((c) => c.last4 === card)?.issuer;
  return (
    <AmbientBackground>
      <View style={styles.container}>
        <StatementSource
          header={
            <>
              <View style={styles.title}>
                <BackButton onPress={() => router.back()} />
                <Text style={[styles.titleText, { color: colors.text }]}>
                  {translate('finance.monthlyCheck')}
                </Text>
              </View>
              <CardChips
                cards={STATEMENT_CARDS}
                value={card}
                onChange={setCard}
              />
            </>
          }
          card={card}
          issuer={issuer}
          file={file}
          onChooseFile={chooseFile}
          onCheck={check}
          sending={sending}
          failure={failure}
        />
      </View>
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 64, paddingBottom: 36 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleText: { fontSize: 21, fontWeight: '600' },
});

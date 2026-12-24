import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import CardChips from '../components/CardChips';
import StatementSource from '../components/StatementSource';
import {
  addCard,
  fetchCards,
  pickStatementFile,
  selectCards,
  uploadStatement,
} from '../store/financeSlice';

// Screen 4, the monthly check: which of your cards (the server's, asked again on opening; "+ Another card"
// adds one there), then its statement — Choose file… is Android's file picker. Check sends it; screen 5
// follows it by its id. `/finance-check?card=4821` (a statement-day reminder) starts on that card.
export default function StatementCheckScreen() {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const dispatch = useDispatch();
  const cards = useSelector(selectCards);
  // `?card=`: the statement-day reminder's card.
  const { card: asked } = useLocalSearchParams();
  const [card, setCard] = useState(asked ?? cards[0]?.last4 ?? null);
  useEffect(() => {
    dispatch(fetchCards());
  }, [dispatch]);
  // Your cards came after the screen opened: the most recently used one, as quick add picks.
  useEffect(() => {
    if (card === null && cards.length > 0) setCard(cards[0].last4);
  }, [card, cards]);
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
  const issuer = cards.find((c) => c.last4 === card)?.issuer;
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
                cards={cards}
                value={card}
                onChange={setCard}
                onAdd={(last4) => dispatch(addCard(last4)).unwrap()}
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

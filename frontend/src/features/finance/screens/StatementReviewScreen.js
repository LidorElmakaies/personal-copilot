import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import Alert from '../../../shared/components/base/feedback/Alert';
import GlowCard from '../../../shared/components/base/layout/GlowCard';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import { count } from '../../../shared/i18n/format';
import { usePlainInHebrew, useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import FinanceStatus from '../components/FinanceStatus';
import MatchQuestion from '../components/MatchQuestion';
import MonthClosed from '../components/MonthClosed';
import QuickAddSheet from '../components/QuickAddSheet';
import UnreportedRow from '../components/UnreportedRow';
import {
  answerCharge,
  confirmCharge,
  fetchCards,
  fetchCategories,
  fetchReview,
  pickPhotos,
  rejectCharge,
  selectCards,
  selectCategories,
  selectIssuer,
  selectReview,
  selectShownTotals,
} from '../store/financeSlice';
import { monthOf } from '../utils/days';
import { categoriesBySpending } from '../utils/spending';
import { today } from '../utils/today';

const layout = LinearTransition.duration(220);
const fadeIn = FadeIn.duration(220);
const fadeOut = FadeOut.duration(150);
const NO_LINES = [];

// Screen 6, the review of statement `id` from the finance slice: its charges still to answer — Yes / Neither
// on a suggested one, a row opens the answer sheet (screen 7) from it on and around. Each goes to the server
// at once; out of reach, nothing changes and it says so. Nothing left: MonthClosed (screen 8), whose button
// and Android's back go to the Finance tab, not screen 4.
export default function StatementReviewScreen({ id }) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const dispatch = useDispatch();
  const plain = usePlainInHebrew();
  const review = useSelector((s) => selectReview(s, id));
  const statement = review?.statement ?? null;
  const issuer = useSelector((s) => selectIssuer(s, statement?.cardLast4));
  const categories = useSelector(selectCategories);
  const totals = useSelector(selectShownTotals);
  const cards = useSelector(selectCards);
  const categoriesLoaded = useSelector(
    (s) => s.finance.categories.status === 'succeeded',
  );
  const cardsLoaded = useSelector(
    (s) => s.finance.cards.status === 'succeeded',
  );

  useEffect(() => {
    dispatch(fetchReview(id));
  }, [dispatch, id]);
  // Opened from a link before the tab: the sheet's categories and cards.
  useEffect(() => {
    if (!categoriesLoaded) dispatch(fetchCategories());
    if (!cardsLoaded) dispatch(fetchCards());
  }, [dispatch, categoriesLoaded, cardsLoaded]);

  const lines = review?.lines ?? NO_LINES;
  const questions = lines.filter((l) => l.matchStatus === 'suggested');
  const unreported = lines.filter((l) => l.matchStatus === 'unmatched');
  const entryOf = new Map((review?.entries ?? []).map((e) => [e.id, e]));
  const closed =
    !!statement && review.status !== 'failed' && lines.every(isAnswered);

  // Yes / Neither the server didn't take: why, over the questions, until the next one goes.
  const [failure, setFailure] = useState(null);
  const send = async (action) => {
    setFailure(null);
    try {
      await dispatch(action).unwrap();
    } catch (error) {
      setFailure(error?.unreachable ? 'unreachable' : 'failed');
    }
  };

  // The charges being answered (their lines) and which one it's at; null: the sheet is closed.
  const [answering, setAnswering] = useState(null);
  const open = (i) =>
    setAnswering({
      queue: [...unreported.slice(i), ...unreported.slice(0, i)],
      at: 0,
    });
  const next = () =>
    setAnswering(({ queue, at }) =>
      at + 1 < queue.length ? { queue, at: at + 1 } : null,
    );
  const charge = answering && {
    line: answering.queue[answering.at],
    cardLast4: statement.cardLast4,
    n: answering.at + 1,
    total: answering.queue.length,
  };

  useEffect(() => {
    if (!closed) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.dismissTo('/finance');
      return true;
    });
    return () => sub.remove();
  }, [closed]);

  const card = statement
    ? issuer
      ? translate('finance.issuerCard', { issuer, last4: statement.cardLast4 })
      : translate('review.card', { last4: statement.cardLast4 })
    : '';
  const month = statement?.month ? monthOf(statement.month) : null;

  if (!statement || (review.status === 'failed' && !review.lines)) {
    return (
      <AmbientBackground>
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.header}>
            <BackButton onPress={() => router.back()} />
            <Text style={[styles.title, { color: colors.text }]}>
              {translate('finance.monthlyCheck')}
            </Text>
          </View>
          <FinanceStatus
            state={review?.status === 'failed' ? 'failed' : 'loading'}
            unreachable={review?.error?.unreachable}
            onRetry={() => dispatch(fetchReview(id))}
            failedKey="review.loadFailed"
            unreachableKey="review.unreachable"
          />
        </ScrollView>
      </AmbientBackground>
    );
  }

  if (closed) {
    return (
      <AmbientBackground>
        <Animated.View entering={fadeIn} style={styles.closed}>
          <MonthClosed
            month={month}
            charges={statement.counts.lines}
            totalAgorot={statement.declaredTotalAgorot}
            reported={statement.counts.reported}
            answered={review.confirmed + review.answered}
            onBack={() => router.dismissTo('/finance')}
          />
        </Animated.View>
      </AmbientBackground>
    );
  }

  const heading = (key, n) => (
    <Animated.Text
      layout={layout}
      exiting={fadeOut}
      style={[styles.heading, plain, { color: colors.textMuted }]}
    >
      {translate(key, { n })}
    </Animated.Text>
  );

  return (
    <AmbientBackground>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} />
          <View style={styles.titles}>
            <Text style={[styles.title, { color: colors.text }]}>
              {month
                ? translate('review.title', {
                    month: translate(`month.${month.month}`),
                    card,
                  })
                : card}
            </Text>
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.summary, { color: colors.textMuted }]}
            >
              {translate('review.summary', {
                lines: count(translate, 'count.lines', statement.counts.lines),
                reported: count(
                  translate,
                  'count.alreadyReported',
                  statement.counts.reported + review.confirmed,
                ),
              })}
            </Text>
          </View>
        </View>
        {failure && (
          <View accessibilityLiveRegion="polite">
            <Alert>
              {translate(
                failure === 'unreachable'
                  ? 'statement.sendUnreachable'
                  : 'statement.sendFailed',
              )}
            </Alert>
          </View>
        )}
        {questions.length > 0 && heading('review.questions', questions.length)}
        {questions.map((line) => {
          const { candidateEntryIds } = line.suggestion;
          const candidates = candidateEntryIds
            .map((e) => entryOf.get(e))
            .filter(Boolean);
          if (candidates.length === 0) return null;
          return (
            <Animated.View
              // Starts over from the likeliest if its candidates change.
              key={`${line.id}-${candidateEntryIds.length}`}
              layout={layout}
              exiting={fadeOut}
            >
              <MatchQuestion
                line={line}
                candidates={candidates}
                onYes={(entryId) =>
                  send(confirmCharge({ lineId: line.id, entryId }))
                }
                onNeither={() => send(rejectCharge(line.id))}
              />
            </Animated.View>
          );
        })}
        {unreported.length > 0 &&
          heading('review.unreported', unreported.length)}
        {unreported.length > 0 && (
          <Animated.View layout={layout} entering={fadeIn}>
            <GlowCard>
              {unreported.map((line, i) => (
                <Animated.View
                  key={line.id}
                  layout={layout}
                  entering={fadeIn}
                  exiting={fadeOut}
                >
                  {i > 0 && (
                    <View
                      style={[
                        styles.divider,
                        { backgroundColor: colors.cardBorderSoft },
                      ]}
                    />
                  )}
                  <UnreportedRow line={line} onPress={() => open(i)} />
                </Animated.View>
              ))}
            </GlowCard>
          </Animated.View>
        )}
      </ScrollView>
      <QuickAddSheet
        visible={!!charge}
        onClose={() => setAnswering(null)}
        charge={charge}
        categories={categoriesBySpending(categories, totals)}
        cards={cards}
        today={today()}
        pickPhotos={(source) => dispatch(pickPhotos(source)).unwrap()}
        onSkip={next}
        onSave={async (fields, photos) => {
          await dispatch(
            answerCharge({ lineId: charge.line.id, fields, photos }),
          ).unwrap();
          next();
        }}
      />
    </AmbientBackground>
  );
}

// Answered, confirmed or matched: nothing left to say about it here.
const isAnswered = (line) =>
  line.matchStatus !== 'unmatched' && line.matchStatus !== 'suggested';

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 64, paddingBottom: 36, gap: 14 },
  closed: { flex: 1, padding: 24 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titles: { flex: 1, gap: 2 },
  title: { fontSize: 20, fontWeight: '600' },
  summary: { fontSize: 12 },
  heading: {
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  divider: { height: StyleSheet.hairlineWidth },
});

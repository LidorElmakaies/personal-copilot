import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import StatementError from '../components/StatementError';
import StatementProgress from '../components/StatementProgress';
import {
  fetchStatement,
  retryStatement,
  selectStatement,
} from '../store/financeSlice';

// How often the statement is asked while it's read, and how long its steps show all done before the review.
export const POLL_MS = 1000;
export const DONE_MS = 800;
const READ = new Set(['needs_review', 'closed']);
const READING = new Set(['received', 'parsing', 'matching']);
const toReview = (id) =>
  router.replace({ pathname: '/finance-review', params: { id } });

// Screen 5: the statement `id` asked every POLL_MS while it's read, its steps from its status; read, the
// review replaces this screen (so its Back skips it); `failed`, its error — Try again when the LLM was out of
// reach. Out of reach meanwhile, it keeps asking. Leaving stops it; the tab's banner shows it once read.
export default function StatementReadingScreen({
  id,
  source: sentAs = 'file',
  onDone = toReview,
}) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const dispatch = useDispatch();
  const { item, error: askError } = useSelector((s) => selectStatement(s, id));
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  const status = item?.status ?? 'received';
  const gone = !item && askError?.status === 404;
  const reading = !gone && (!item || READING.has(status));
  useEffect(() => {
    if (!reading) return undefined;
    dispatch(fetchStatement(id));
    const timer = setInterval(() => dispatch(fetchStatement(id)), POLL_MS);
    return () => clearInterval(timer);
  }, [dispatch, id, reading]);
  useEffect(() => {
    if (!READ.has(status)) return undefined;
    const timer = setTimeout(() => done.current(id), DONE_MS);
    return () => clearTimeout(timer);
  }, [status, id]);

  const source = item ? (item.source === 'paste' ? 'text' : 'file') : sentAs;
  const failed = gone
    ? { code: 'unknown' }
    : status === 'failed' && (item.error ?? { code: 'unknown' });
  const read = status === 'matching' || READ.has(status);

  return (
    <AmbientBackground>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.title}>
          <BackButton onPress={() => router.back()} />
          <Text style={[styles.titleText, { color: colors.text }]}>
            {translate('finance.monthlyCheck')}
          </Text>
        </View>
        {failed ? (
          <StatementError
            error={failed}
            source={source}
            onStartOver={() => router.back()}
            onRetry={() => dispatch(retryStatement(id))}
          />
        ) : (
          <StatementProgress
            status={status}
            source={source}
            lineCount={read ? item.counts.lines : undefined}
            totalAgorot={read ? item.declaredTotalAgorot : undefined}
          />
        )}
      </ScrollView>
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 64, gap: 16 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleText: { fontSize: 21, fontWeight: '600' },
});

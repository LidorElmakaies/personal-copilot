import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import GlowCard from '../../../shared/components/base/layout/GlowCard';
import ConfirmModal from '../../../shared/components/composite/ConfirmModal';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import { dayLabel, formatShekels, paidWithLabel } from '../utils/format';
import PhotosField from './PhotosField';
import RefusedNotice from './RefusedNotice';

// Screen 3, one entry; its statement line only for a card entry or a matched one. Delete asks, then
// "Are you sure?" (artboards 30–33); `onDelete()` may return a promise: the card waits on it (nothing
// closes it), and on a rejection (`{ unreachable }`) stays with why. Refused by the server (`entry.refused`,
// artboard 37): "not saved", and `RefusedNotice` with `refusedReason`, Edit it (`onEdit`) and Try again
// (`onRetry`, `retrying`).
export default function EntryDetails({
  entry,
  category,
  today,
  statementMonth,
  photos,
  onChangePhotos,
  pickPhotos,
  onRetryPhoto,
  onEdit,
  onDelete,
  onBack,
  refusedReason,
  onRetry,
  retrying,
}) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  // null, 'ask' (Delete "…"?) or 'sure' (Are you sure?).
  const [asking, setAsking] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState(null);
  const close = () => {
    setAsking(null);
    setFailure(null);
  };
  const remove = async () => {
    if (deleting) return;
    setDeleting(true);
    setFailure(null);
    try {
      await onDelete();
    } catch (error) {
      setFailure(error?.unreachable ? 'unreachable' : 'failed');
    }
    setDeleting(false);
  };
  const received = entry.direction === 'income';
  const matched = entry.statementLine;

  return (
    <View style={styles.column}>
      <View style={styles.header}>
        <BackButton onPress={onBack} />
        <Text style={[styles.title, { color: colors.text }]}>
          {entry.description}
        </Text>
        <Pressable
          onPress={onEdit}
          disabled={!onEdit}
          accessibilityRole="button"
          testID="entry-edit"
          style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
        >
          <Text style={[styles.editLabel, { color: colors.accent }]}>
            {translate('common.edit')}
          </Text>
        </Pressable>
      </View>
      <View style={styles.amountRow}>
        <Text
          style={[
            styles.amount,
            { color: received ? colors.success : colors.text },
          ]}
        >
          {received && '+'}
          {formatShekels(entry.amountAgorot)}
        </Text>
        {entry.refused ? (
          <Badge color={colors.error} bg={colors.errorBg}>
            {translate('finance.notSaved')}
          </Badge>
        ) : (
          entry.notSent && (
            <Badge color={colors.pending} bg={colors.pendingBg}>
              {translate('finance.notSent')}
            </Badge>
          )
        )}
      </View>
      {entry.refused && refusedReason && (
        <RefusedNotice
          reason={refusedReason}
          onEdit={onEdit}
          onRetry={onRetry}
          retrying={retrying}
        />
      )}
      <GlowCard>
        <View style={styles.lines}>
          <Line label={translate('finance.date')}>
            <Value>{dayLabel(translate, entry.occurredOn, today)}</Value>
          </Line>
          <Line label={translate('finance.category')}>
            <Value>{category}</Value>
          </Line>
          <Line
            label={translate(
              received ? 'finance.receivedWith' : 'finance.paidWithTitle',
            )}
          >
            <Value>{paidWithLabel(translate, entry)}</Value>
          </Line>
          {(matched || entry.paidWith === 'card') && (
            <Line label={translate('finance.statement')}>
              {matched ? (
                <Badge color={colors.success} bg={colors.successBg}>
                  {translate('finance.matchedLine', {
                    month: translate(`month.${statementMonth}`),
                    n: matched.lineNo,
                  })}
                </Badge>
              ) : (
                <Value muted>{translate('finance.notMatched')}</Value>
              )}
            </Line>
          )}
        </View>
      </GlowCard>
      <PhotosField
        large
        photos={photos}
        onChange={onChangePhotos}
        pickPhotos={pickPhotos}
        onRetry={onRetryPhoto}
      />
      <Pressable
        onPress={() => setAsking('ask')}
        accessibilityRole="button"
        testID="entry-delete"
        style={({ pressed }) => [styles.delete, pressed && styles.pressed]}
      >
        <Text style={[styles.editLabel, { color: colors.error }]}>
          {translate('finance.deleteEntry')}
        </Text>
      </Pressable>
      <ConfirmModal
        visible={asking !== null}
        {...(asking === 'sure'
          ? {
              title: translate('finance.deleteSureTitle'),
              message: translate('finance.deleteSureMessage', {
                title: entry.description,
              }),
              confirmLabel: translate('finance.deleteYes'),
              confirmVariant: 'danger',
              onConfirm: () => {
                remove();
              },
            }
          : {
              message: translate('finance.confirmDeleteEntry', {
                title: entry.description,
              }),
              onConfirm: () => setAsking('sure'),
            })}
        busy={deleting}
        error={
          failure &&
          translate(
            failure === 'unreachable'
              ? 'finance.deleteUnreachable'
              : 'finance.deleteFailed',
          )
        }
        onClose={close}
      />
    </View>
  );
}

function Line({ label, children }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.line}>
      <Text style={[styles.value, { color: colors.textMuted }]}>{label}</Text>
      <View style={styles.right}>{children}</View>
    </View>
  );
}

function Value({ muted, children }) {
  const { colors } = useAppTheme();
  return (
    <Text
      style={[styles.value, { color: muted ? colors.textMuted : colors.text }]}
    >
      {children}
    </Text>
  );
}

function Badge({ color, bg, children }) {
  return (
    <Text style={[styles.badge, { color, backgroundColor: bg }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  column: { gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flex: 1, fontSize: 21, fontWeight: '600' },
  edit: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  editLabel: { fontSize: 14, textAlign: 'center' },
  pressed: { opacity: 0.6 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  amount: { fontSize: 34, fontWeight: '600' },
  lines: { gap: 14 },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
  },
  right: { flexShrink: 1, alignItems: 'flex-end' },
  value: { fontSize: 14 },
  badge: {
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  delete: { minHeight: 44, justifyContent: 'center' },
});

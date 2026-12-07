import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Alert from '../base/feedback/Alert';
import GlowCard from '../base/layout/GlowCard';
import GradientButton from '../base/buttons/GradientButton';
import { useTranslate } from '../../i18n/translate';
import { useAppTheme } from '../../theme/useAppTheme';

// Reusable Yes/No confirm overlay — in-house replacement for Alert.alert so a prompt matches this
// app's themed look instead of the platform-native alert box. `icon` and `title` are optional.
// With `onClose` instead of `onCancel`: no No — an X in the corner, a tap outside or Back closes it.
// `busy`: the confirm button's spinner, nothing closes it; `error`: why the last try failed, above it;
// `confirmVariant`: GradientButton's (`'danger'`).
export default function ConfirmModal({
  visible,
  icon,
  title,
  message,
  confirmLabel,
  cancelLabel,
  confirmVariant,
  onConfirm,
  onCancel,
  onClose,
  busy = false,
  error,
}) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const dismiss = onClose ?? onCancel;
  const close = () => {
    if (!busy) dismiss?.();
  };

  const card = (
    <GlowCard style={styles.card}>
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <View style={styles.top}>
        <View style={styles.texts}>
          {title ? (
            <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          ) : null}
          <Text
            style={[
              styles.message,
              { color: title ? colors.textMuted : colors.text },
              title && styles.messageUnderTitle,
            ]}
          >
            {message}
          </Text>
        </View>
        {onClose ? (
          <Pressable
            onPress={close}
            disabled={busy}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={translate('common.close')}
            accessibilityState={{ disabled: busy }}
            testID="confirm-close"
            style={({ pressed }) => [
              styles.close,
              busy && styles.closeBusy,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="close" size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <View accessibilityLiveRegion="polite" style={styles.error}>
          <Alert>{error}</Alert>
        </View>
      ) : null}
      <View style={styles.actions}>
        <GradientButton
          label={confirmLabel ?? translate('common.yes')}
          onPress={onConfirm}
          loading={busy}
          variant={confirmVariant}
          style={styles.buttonFlex}
          contentStyle={styles.buttonContent}
          testID="confirm-yes"
        />
        {onClose ? null : (
          <GradientButton
            label={cancelLabel ?? translate('common.no')}
            onPress={onCancel}
            style={styles.buttonFlex}
            contentStyle={styles.buttonContent}
          />
        )}
      </View>
    </GlowCard>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      {onClose ? (
        // A tap outside the card closes it; the card itself takes its own taps (the responder).
        <Pressable
          style={styles.backdrop}
          onPress={close}
          accessible={false}
          testID="confirm-backdrop"
        >
          <View onStartShouldSetResponder={() => true} style={styles.cardBox}>
            {card}
          </View>
        </Pressable>
      ) : (
        <View style={styles.backdrop}>{card}</View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: { width: '100%', maxWidth: 360 },
  cardBox: { width: '100%', maxWidth: 360 },
  icon: { marginBottom: 12 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  texts: { flex: 1 },
  close: {
    width: 44,
    height: 44,
    marginTop: -12,
    marginEnd: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBusy: { opacity: 0.35 },
  pressed: { opacity: 0.6 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  message: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    marginBottom: 18,
  },
  messageUnderTitle: { fontSize: 14, fontWeight: '400', lineHeight: 20 },
  error: { marginTop: -4, marginBottom: 16 },
  actions: { flexDirection: 'row', gap: 12 },
  buttonFlex: { flex: 1 },
  buttonContent: { paddingVertical: 10 },
});

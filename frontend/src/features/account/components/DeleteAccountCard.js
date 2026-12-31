import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import Alert from '../../../shared/components/base/feedback/Alert';
import GlowCard from '../../../shared/components/base/layout/GlowCard';
import GradientButton from '../../../shared/components/base/buttons/GradientButton';
import InputField from '../../../shared/components/base/form/InputField';
import Row from '../../../shared/components/base/layout/Row';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import { deleteAccount, selectUser } from '../store/authSlice';

// Composite component (GlowCard/Row/InputField/GradientButton/Alert) — Delete opens the password
// confirmation in place.
export default function DeleteAccountCard() {
  const user = useSelector(selectUser);
  const translate = useTranslate();
  const [confirming, setConfirming] = useState(false);

  return (
    <GlowCard>
      {confirming ? (
        <ConfirmForm
          email={user?.email}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <Row
          title={translate('account.delete')}
          subtitle={translate('account.deleteHint')}
          right={
            <GradientButton
              label={translate('account.deleteButton')}
              onPress={() => setConfirming(true)}
              variant="danger"
              contentStyle={styles.rowButtonContent}
            />
          }
          last
        />
      )}
    </GlowCard>
  );
}

// Its own component so the typed password is dropped on Cancel. On success the thunk signs the
// user out and AccountScreen goes back to the tab — nothing to do here after that.
function ConfirmForm({ email, onCancel }) {
  const dispatch = useDispatch();
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleDelete = async () => {
    if (currentPassword.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await dispatch(deleteAccount({ email, currentPassword })).unwrap();
    } catch (err) {
      setError(err);
      setCurrentPassword('');
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.form}>
      <Text style={[styles.warning, { color: colors.text }]}>
        {translate('account.deleteWarning')}
      </Text>
      <InputField
        label={translate('auth.password')}
        value={currentPassword}
        onChangeText={setCurrentPassword}
        placeholder={translate('account.confirmPassword')}
        isPassword
      />
      {error ? (
        <Alert variant="error">
          {translate('account.deleteFailed', { error: translate(error) })}
        </Alert>
      ) : null}
      <View style={styles.actions}>
        <GradientButton
          label={translate('account.deleteButton')}
          onPress={handleDelete}
          loading={submitting}
          disabled={currentPassword.length === 0}
          variant="danger"
          style={styles.buttonFlex}
          contentStyle={styles.buttonContent}
        />
        <GradientButton
          label={translate('common.cancel')}
          onPress={onCancel}
          style={styles.buttonFlex}
          contentStyle={styles.buttonContent}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rowButtonContent: { paddingHorizontal: 18, paddingVertical: 9 },
  form: { gap: 14 },
  warning: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  actions: { flexDirection: 'row', gap: 12 },
  buttonFlex: { flex: 1 },
  buttonContent: { paddingVertical: 10 },
});

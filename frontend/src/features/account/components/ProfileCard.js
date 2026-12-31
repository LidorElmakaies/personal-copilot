import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import Alert from '../../../shared/components/base/feedback/Alert';
import GlowCard from '../../../shared/components/base/layout/GlowCard';
import GradientButton from '../../../shared/components/base/buttons/GradientButton';
import FormActions from '../../../shared/components/composite/FormActions';
import ProfileFields from './ProfileFields';
import Row from '../../../shared/components/base/layout/Row';
import { useTranslate } from '../../../shared/i18n/translate';
import { fetchProfile, updateProfile } from '../store/profileSlice';
import { fromE164, phoneError, toE164 } from '../utils/phone';

// Composite component (GlowCard/Row/GradientButton/ProfileFields/FormActions/Alert) — name and phone; Edit
// opens the profile form in place. Fetches the profile on mount, so render it only signed in.
export default function ProfileCard() {
  const dispatch = useDispatch();
  const { profile, status, error } = useSelector((state) => state.profile);
  const translate = useTranslate();
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    dispatch(fetchProfile());
  }, [dispatch]);

  return (
    <GlowCard>
      {editing ? (
        <EditForm profile={profile} onDone={() => setEditing(false)} />
      ) : (
        <Row
          title={translate('account.profile')}
          subtitle={profileSubtitle(translate, profile, status, error)}
          right={
            status === 'failed' ? (
              <GradientButton
                label={translate('common.retry')}
                onPress={() => dispatch(fetchProfile())}
                contentStyle={styles.rowButtonContent}
              />
            ) : (
              <GradientButton
                label={translate('common.edit')}
                onPress={() => setEditing(true)}
                disabled={!profile}
                contentStyle={styles.rowButtonContent}
              />
            )
          }
          last
        />
      )}
    </GlowCard>
  );
}

// Its own component so the typed values are dropped on Cancel. An emptied field is sent as null,
// which clears it — see docs/plans/go-backend/contract.md.
function EditForm({ profile, onDone }) {
  const dispatch = useDispatch();
  const translate = useTranslate();
  const [initial] = useState(() => {
    const { country, local } = fromE164(profile?.phone);
    return {
      firstName: profile?.firstName ?? '',
      lastName: profile?.lastName ?? '',
      country,
      phone: local,
    };
  });
  const [details, setDetails] = useState(initial);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const changed = Object.keys(initial).some((k) => details[k] !== initial[k]);
  const canSubmit = changed && !phoneError(details.country, details.phone);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await dispatch(
        updateProfile({
          firstName: details.firstName.trim() || null,
          lastName: details.lastName.trim() || null,
          phone: toE164(details.country, details.phone),
        }),
      ).unwrap();
      onDone();
    } catch (err) {
      setError(err);
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.form}>
      <ProfileFields value={details} onChange={setDetails} />
      {error ? (
        <Alert variant="error">
          {translate('account.saveFailed', { error: translate(error) })}
        </Alert>
      ) : null}
      <FormActions
        onSave={handleSubmit}
        onCancel={onDone}
        saving={submitting}
        canSave={canSubmit}
      />
    </View>
  );
}

// The phone is an isolate: in a Hebrew line "+972…" would read "…972+".
function profileSubtitle(translate, profile, status, error) {
  if (!profile) {
    return status === 'failed'
      ? translate('account.loadFailed', { error: translate(error) })
      : translate('account.loading');
  }
  const name = [profile.firstName, profile.lastName].filter(Boolean).join(' ');
  const phone = profile.phone ? `\u2066${profile.phone}\u2069` : null;
  const parts = [name, phone].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : translate('account.noProfile');
}

const styles = StyleSheet.create({
  rowButtonContent: { paddingHorizontal: 18, paddingVertical: 9 },
  form: { gap: 14 },
});

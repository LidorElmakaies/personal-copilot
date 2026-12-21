import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import GradientButton from '../../../shared/components/base/buttons/GradientButton';
import PillButton from '../../../shared/components/base/buttons/PillButton';
import PhotoStrip from '../../../shared/components/base/form/PhotoStrip';
import ConfirmModal from '../../../shared/components/composite/ConfirmModal';
import PhotoViewer from '../../../shared/components/composite/PhotoViewer';
import { usePlainInHebrew, useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import CameraBlockedNotice from './CameraBlockedNotice';

const SOURCES = [
  { source: 'camera', icon: 'camera-outline' },
  { source: 'gallery', icon: 'images-outline' },
];

// An entry's photos: the add sheet's strip (screen 2), or `large` (screen 3), where the X asks first
// ("Delete this photo?") — sent or not — and a photo the server refused has Try again (`onRetry(id)`).
export default function PhotosField({
  photos,
  onChange,
  pickPhotos,
  onAsk,
  onRetry,
  large,
}) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const plain = usePlainInHebrew();
  const [asking, setAsking] = useState(false);
  const [opened, setOpened] = useState(null);

  // The camera was refused: the notice under Camera / Gallery until the next pick.
  const [blocked, setBlocked] = useState(false);

  const toggle = () => {
    if (!asking) onAsk?.();
    setAsking(!asking);
    setBlocked(false);
  };
  const remove = (id) => onChange(photos.filter((p) => p.id !== id));
  const [removing, setRemoving] = useState(null);
  // The photos when the picker comes back, not when it opened.
  const latest = useRef(photos);
  latest.current = photos;
  // `pickPhotos` may return a promise (the real pickers); cancelled, or the camera refused (a rejection
  // with `denied`: the notice): nothing added.
  const pick = async (source) => {
    setAsking(false);
    setBlocked(false);
    let picked;
    try {
      picked = await pickPhotos(source);
    } catch (error) {
      if (error?.denied) setBlocked(true);
      return;
    }
    if (picked.length > 0) onChange([...latest.current, ...picked]);
  };

  return (
    <View style={styles.column}>
      <Text style={[styles.label, plain, { color: colors.textMuted }]}>
        {large && photos.length > 0
          ? translate('photos.titleCount', { n: photos.length })
          : translate('photos.title')}
      </Text>
      {(!large || photos.length > 0) && (
        <PhotoStrip
          photos={photos}
          onAdd={large ? undefined : toggle}
          onRemove={large ? setRemoving : remove}
          onRetry={onRetry}
          onPressPhoto={setOpened}
          large={large}
        />
      )}
      {large && (
        <GradientButton
          label={translate('photos.addButton')}
          onPress={toggle}
          style={styles.add}
          testID="photos-add"
        />
      )}
      {asking && (
        <View style={styles.sources}>
          {SOURCES.map(({ source, icon }) => (
            <PillButton
              key={source}
              label={translate(`photos.${source}`)}
              icon={(color) => <Ionicons name={icon} size={16} color={color} />}
              onPress={() => pick(source)}
              style={styles.source}
            />
          ))}
        </View>
      )}
      {blocked && <CameraBlockedNotice />}
      <ConfirmModal
        visible={removing !== null}
        message={translate('photos.confirmRemove')}
        onConfirm={() => {
          remove(removing);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
      <PhotoViewer
        photos={photos}
        index={opened}
        onClose={() => setOpened(null)}
        onRemove={remove}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: 6 },
  // As InputField's label.
  label: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  add: { marginTop: 8 },
  sources: { flexDirection: 'row', gap: 8, marginTop: 2 },
  source: { flex: 1, minHeight: 44 },
});

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useDispatch } from 'react-redux';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import { openCameraSettings } from '../store/financeSlice';

// Under Camera / Gallery once the camera was refused (artboards 34–35) — as Home's notifications notice.
export default function CameraBlockedNotice() {
  const dispatch = useDispatch();
  const { colors } = useAppTheme();
  const translate = useTranslate();

  return (
    <View
      accessibilityRole="alert"
      style={[styles.notice, { backgroundColor: colors.pendingBg }]}
    >
      <Text style={[styles.text, { color: colors.pending }]}>
        {translate('photos.cameraBlocked')}
      </Text>
      <Pressable
        onPress={() => dispatch(openCameraSettings())}
        accessibilityRole="button"
        hitSlop={8}
        style={styles.action}
      >
        <Text style={[styles.link, { color: colors.pending }]}>
          {translate('common.openSettings')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    padding: 10,
    marginTop: 2,
  },
  text: { flex: 1, fontSize: 12, lineHeight: 17 },
  action: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: 13, fontWeight: '700' },
});

import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useAppTheme } from '../../../shared/theme/useAppTheme';

// The canvas's filter chip (screens 11, 13): outlined, tinted while `on` — not PillButton's solid `selected`.
export default function FilterChip({
  label,
  icon,
  on,
  dashed,
  onPress,
  accessibilityLabel,
  testID,
}) {
  const { colors } = useAppTheme();
  const tint = on || dashed ? colors.accent : colors.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!on }}
      hitSlop={{ top: 4, bottom: 4 }} // 36 dp drawn, 44 dp to touch
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        {
          borderColor: on || dashed ? colors.accent : colors.cardBorder,
          backgroundColor: on ? `${colors.accent}1F` : 'transparent',
          borderStyle: dashed ? 'dashed' : 'solid',
        },
        pressed && styles.pressed,
      ]}
    >
      {icon && <Ionicons name={icon} size={14} color={tint} />}
      <Text numberOfLines={1} style={[styles.label, { color: tint }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    maxWidth: 180,
  },
  pressed: { opacity: 0.7 },
  label: { fontSize: 13, flexShrink: 1 },
});

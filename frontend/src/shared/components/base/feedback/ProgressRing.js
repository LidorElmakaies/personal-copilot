import { StyleSheet, View } from 'react-native';

// A ring filling clockwise from the top, `progress` 0..1 — drawn with Views (react-native-svg isn't in
// the app): each half of the circle shows a half ring turned as far as the progress reaches.
export default function ProgressRing({
  progress,
  size = 52,
  stroke = 4,
  color,
  trackColor,
}) {
  const p = Math.min(1, Math.max(0, progress || 0));
  const ring = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: stroke,
  };
  const half = { width: size / 2, height: size };
  // A half ring (its left side), turned about the ring's centre by `deg`, seen through the half at `left`.
  const arc = (left, deg) => (
    <View style={[styles.clip, half, { left }]} testID="ring-half">
      <View
        style={[
          styles.turn,
          { width: size, height: size, left: -left },
          { transform: [{ rotate: `${deg}deg` }] },
        ]}
      >
        <View style={[styles.clip, half]}>
          <View style={[ring, { borderColor: color }]} />
        </View>
      </View>
    </View>
  );
  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(p * 100) }}
    >
      <View style={[ring, styles.abs, { borderColor: trackColor }]} />
      {p > 0 && arc(size / 2, Math.min(p, 0.5) * 360)}
      {p > 0.5 && arc(0, (p - 0.5) * 360 + 180)}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  clip: { position: 'absolute', top: 0, overflow: 'hidden' },
  turn: { position: 'absolute', top: 0 },
});

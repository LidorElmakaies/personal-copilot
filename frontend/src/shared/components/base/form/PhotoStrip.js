import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useIsRTL, useTranslate } from '../../../i18n/translate';
import { useAppTheme } from '../../../theme/useAppTheme';
import ProgressRing from '../feedback/ProgressRing';

// Photos as thumbnails in one sideways row, each whole in its tile; one loading or broken shows an icon.
// A photo's `state` veils it: 'waiting' (a clock), 'sending' (a ring filling with its `progress`, 0..1)
// or 'refused' (Try again — `onRetry(id)`); large tiles say it in words too (artboards 36–37).
export default function PhotoStrip({
  photos,
  onAdd,
  onRemove,
  onRetry,
  onPressPhoto,
  large,
}) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const rtl = useIsRTL();
  const scroll = useRef(null);
  const shown = useRef(photos.length);
  const tile = { backgroundColor: colors.card, borderColor: colors.cardBorder };

  const offset = useRef(0);
  const width = useRef(0);

  const onContentSizeChange = (contentWidth) => {
    const end = Math.max(0, contentWidth - width.current);
    if (photos.length > shown.current) {
      // Right to left, the row's end is x = 0: scrollToEnd goes to its start.
      // A frame later: Android first moves a right-to-left row to keep its place.
      requestAnimationFrame(() => {
        if (rtl) scroll.current?.scrollTo({ x: 0 });
        else scroll.current?.scrollToEnd();
      });
    } else if (photos.length < shown.current && offset.current > end) {
      // Android stays scrolled past the end of a row that got shorter.
      scroll.current?.scrollTo({ x: end });
    }
    shown.current = photos.length;
  };

  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
      }}
      onScroll={(e) => {
        offset.current = e.nativeEvent.contentOffset.x;
      }}
      onContentSizeChange={onContentSizeChange}
    >
      {photos.map(({ id, source, state, progress }, i) => (
        <View key={id} style={[styles.cell, large && styles.largeCell]}>
          <Pressable
            onPress={() => onPressPhoto(i)}
            disabled={!onPressPhoto}
            accessibilityRole={onPressPhoto ? 'imagebutton' : 'image'}
            accessibilityLabel={translate('photos.photo', { n: i + 1 })}
            style={({ pressed }) => [
              styles.thumb,
              large && styles.large,
              tile,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="image-outline"
              size={22}
              color={colors.textFaint}
              style={styles.placeholder}
            />
            {source && (
              <Image
                source={source}
                resizeMode="contain"
                style={styles.image}
              />
            )}
            {state && (
              <Veil
                state={state}
                progress={progress}
                large={large}
                onRetry={onRetry && (() => onRetry(id))}
              />
            )}
          </Pressable>
          {onRemove && (
            <Pressable
              onPress={() => onRemove(id)}
              accessibilityRole="button"
              accessibilityLabel={translate('photos.remove', { n: i + 1 })}
              style={({ pressed }) => [
                styles.remove,
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.badge,
                  large && styles.largeBadge,
                  {
                    backgroundColor: colors.panel,
                    borderColor: colors.cardBorder,
                  },
                ]}
              >
                <Ionicons
                  name="close"
                  size={large ? 16 : 14}
                  color={colors.text}
                />
              </View>
            </Pressable>
          )}
        </View>
      ))}
      {onAdd && (
        <Pressable
          onPress={onAdd}
          accessibilityRole="button"
          accessibilityLabel={translate('photos.add')}
          testID="photos-add"
          style={({ pressed }) => [
            styles.thumb,
            styles.add,
            { borderColor: colors.textMuted },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="add" size={26} color={colors.accent} />
        </Pressable>
      )}
    </ScrollView>
  );
}

function Veil({ state, progress, large, onRetry }) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const color = {
    waiting: colors.veilPending,
    sending: colors.viewerAccent,
    refused: colors.veilError,
  }[state];
  const caption = {
    waiting: translate('photos.waiting'),
    sending: `${Math.round((progress || 0) * 100)}%`,
    refused: translate('photos.refused'),
  }[state];
  return (
    <View
      style={[styles.veil, { backgroundColor: colors.veil }]}
      accessibilityLabel={caption}
    >
      {state === 'sending' ? (
        <ProgressRing
          progress={progress}
          size={large ? 52 : 34}
          stroke={large ? 4 : 3}
          color={color}
          trackColor={colors.veilTrack}
        />
      ) : (
        <Ionicons
          name={state === 'waiting' ? 'time-outline' : 'alert-circle-outline'}
          size={large ? 32 : 24}
          color={color}
        />
      )}
      {large && <Text style={[styles.caption, { color }]}>{caption}</Text>}
      {large && state === 'refused' && onRetry && (
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.retry,
            { borderColor: color },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.retryLabel, { color }]}>
            {translate('photos.retry')}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const SIZE = 64;
// The × hangs over the thumbnail's corner by this much; also the gap between thumbnails.
const OVERHANG = 8;

const styles = StyleSheet.create({
  cell: { width: SIZE + OVERHANG, height: SIZE + OVERHANG },
  thumb: {
    width: SIZE,
    height: SIZE,
    marginTop: OVERHANG,
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  largeCell: { width: 150 + OVERHANG, height: 200 + OVERHANG },
  large: { width: 150, height: 200, borderRadius: 12 },
  add: { borderStyle: 'dashed' },
  placeholder: { position: 'absolute' },
  image: { width: '100%', height: '100%' },
  // The 44 dp touch target; only the badge in its corner shows.
  remove: {
    position: 'absolute',
    top: 0,
    end: 0,
    width: 44,
    height: 44,
    alignItems: 'flex-end',
  },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  largeBadge: { width: 28, height: 28, borderRadius: 14, margin: 4 },
  veil: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
  },
  caption: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    textAlign: 'center',
  },
  retry: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: 'center',
  },
  retryLabel: { fontSize: 13, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});

import { useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePlainInHebrew, useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import Alert from '../../../shared/components/base/feedback/Alert';
import CardDigitsField from './CardDigitsField';
import FilterChip from './FilterChip';

// A card row (screens 4 and 2); "+ Another card" opens the digits field, and its 4th digit picks that card.
// With `onAdd(last4)` (quick add, the monthly check: it saves the card to your cards, a promise) the card is picked once it
// resolves — or a 409 (you have it); any other rejection keeps the field open and says so.
// `onFocus`/`onBlur`: the digits field's, for a sheet that scrolls it into view.
export default function CardChips({
  cards,
  value,
  onChange,
  onAdd,
  onFocus,
  onBlur,
}) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const plain = usePlainInHebrew();
  const [typing, setTyping] = useState(false);
  const [digits, setDigits] = useState('');
  const [failed, setFailed] = useState(false);
  // Typed here: kept as chips when another is picked.
  const [added, setAdded] = useState(value ? [value] : []);
  const shown = [
    ...cards,
    ...added
      .filter((last4) => !cards.some((c) => c.last4 === last4))
      .map((last4) => ({ last4 })),
  ];

  const type = async (text) => {
    setFailed(false);
    if (text.length < 4) {
      setDigits(text);
      return;
    }
    if (onAdd && !cards.some((c) => c.last4 === text)) {
      setDigits(text);
      try {
        await onAdd(text);
      } catch (error) {
        if (error?.status !== 409) {
          setFailed(true);
          return;
        }
      }
    }
    // The field goes; without this the keyboard stays up with nothing to type in.
    Keyboard.dismiss();
    setDigits('');
    setTyping(false);
    if (!added.includes(text)) setAdded([...added, text]);
    onChange(text);
  };

  return (
    <View style={styles.column}>
      <Text style={[styles.label, plain, { color: colors.textMuted }]}>
        {translate('finance.card')}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.chips}
      >
        {shown.map(({ last4, issuer }) => (
          <FilterChip
            key={last4}
            label={
              issuer
                ? translate('finance.issuerCard', { issuer, last4 })
                : translate('paidWith.cardShort', { last4 })
            }
            accessibilityLabel={translate('paidWith.card', { last4 })}
            on={last4 === value}
            onPress={() => onChange(last4)}
            testID={`card-${last4}`}
          />
        ))}
        <FilterChip
          label={translate('finance.anotherCard')}
          dashed
          onPress={() => {
            setDigits('');
            setTyping(!typing);
          }}
          testID="card-another"
        />
      </ScrollView>
      {typing && (
        <CardDigitsField
          value={digits}
          onChange={type}
          autoFocus
          onFocus={onFocus}
          onBlur={onBlur}
        />
      )}
      {failed && (
        <View accessibilityLiveRegion="polite">
          <Alert>{translate('finance.cardAddFailed')}</Alert>
        </View>
      )}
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
  chips: { gap: 6 },
});

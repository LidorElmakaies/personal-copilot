import { useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Alert from '../../../shared/components/base/feedback/Alert';
import GradientButton from '../../../shared/components/base/buttons/GradientButton';
import BottomSheet from '../../../shared/components/base/layout/BottomSheet';
import InputField from '../../../shared/components/base/form/InputField';
import { usePlainInHebrew, useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import {
  entryDraft,
  entryFields,
  entryProblem,
  newClientId,
  RECEIVED_WITH,
} from '../utils/entry';
import { typedDescription } from '../utils/format';
import { chargeEntry } from '../utils/statement';
import AmountInput from './AmountInput';
import CardChips from './CardChips';
import CategoryChips from './CategoryChips';
import ChargeSummary from './ChargeSummary';
import DateField from './DateField';
import DayPicker from './DayPicker';
import DirectionPicker from './DirectionPicker';
import PaidWithPicker from './PaidWithPicker';
import PhotosField from './PhotosField';

// Screen 2, the add/edit sheet the + opens; with `charge`, the answer to a statement's charge (screen 7),
// where Save · next stays open and the next charge starts empty. `onSave(fields, photos)` may return a
// promise: Save waits on it (its spinner, a second tap ignored), closes when it resolves, and on a
// rejection (`{ unreachable }`) stays open with why. A new entry's fields carry the opening's `clientId`.
// `cards`: your cards (`[{ last4, issuer }]`, the most recently used first — a new entry starts on the
// first); paid by card, it's one of them, or one "+ Another card" adds through `onAddCard(last4)`.
export default function QuickAddSheet({
  visible,
  onClose,
  categories,
  cards,
  today,
  pickPhotos,
  entry,
  entryPhotos,
  charge,
  onSkip,
  onSave,
  onAddCard,
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} dragFromHandle>
      {visible && (
        <QuickAddForm
          key={charge?.line.id}
          charge={charge}
          onSkip={onSkip}
          categories={categories}
          cards={cards}
          onAddCard={onAddCard}
          today={today}
          pickPhotos={pickPhotos}
          entry={entry}
          entryPhotos={entryPhotos}
          onSave={async (fields, photos) => {
            await onSave?.(fields, photos);
            if (!charge) onClose();
          }}
        />
      )}
    </BottomSheet>
  );
}

function QuickAddForm({
  categories,
  cards = [],
  onAddCard,
  today,
  pickPhotos,
  entry,
  entryPhotos = [],
  charge,
  onSkip,
  onSave,
}) {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const plain = usePlainInHebrew();
  const { height } = useWindowDimensions();
  const [start] = useState(() =>
    entryDraft(
      charge ? chargeEntry(charge.line, charge.cardLast4) : entry,
      today,
    ),
  );
  const [amount, setAmount] = useState(start.amount);
  const [description, setDescription] = useState(start.description);
  const [categoryId, setCategoryId] = useState(start.categoryId);
  const [direction, setDirection] = useState(start.direction);
  const [paidWith, setPaidWith] = useState(start.paidWith);
  const [receivedWith, setReceivedWith] = useState(start.receivedWith);
  const [date, setDate] = useState(start.date);
  const [pickingDay, setPickingDay] = useState(false);
  const [cardDigits, setCardDigits] = useState(
    start.cardDigits || (entry ? '' : (cards[0]?.last4 ?? '')),
  );
  const [photos, setPhotos] = useState(entryPhotos);
  // Added by "+ Another card" in this opening: yours, whether or not `cards` has caught up.
  const [addedCards, setAddedCards] = useState([]);
  const addCard =
    onAddCard &&
    (async (last4) => {
      try {
        await onAddCard(last4);
      } catch (error) {
        if (error?.status !== 409) throw error; // 409: already yours
      }
      setAddedCards((added) => [...added, last4]);
    });
  // The message shows once Save was pressed, and follows the fields until nothing's missing.
  const [tried, setTried] = useState(false);
  // One per opening: Save sent twice still makes one entry.
  const [clientId] = useState(newClientId);
  const saving = useRef(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState(null);
  const received = direction === 'income';
  const problem = entryProblem({
    amount,
    description,
    descriptionRequired: !!charge,
    categoryId,
    paidWith: received ? receivedWith : paidWith,
    cardDigits,
    // An edit may keep the card it had, even one no longer yours.
    cards: [...cards.map((c) => c.last4), ...addedCards, entry?.cardLast4],
    date,
    today,
  });
  const save = async () => {
    if (problem) {
      setTried(true);
      return;
    }
    if (saving.current) return;
    const draft = {
      amount,
      description,
      categoryId,
      direction,
      paidWith,
      receivedWith,
      date,
      cardDigits,
    };
    const fields = entryFields(draft);
    saving.current = true;
    setSending(true);
    setFailure(null);
    try {
      await onSave(entry ? fields : { ...fields, clientId }, photos);
    } catch (error) {
      setFailure(error?.unreachable ? 'unreachable' : 'failed');
    }
    saving.current = false;
    setSending(false);
  };
  // The keyboard shrinks the body (BottomSheet): the card field, low in it, is scrolled back into view.
  const scroll = useRef(null);
  const typingCard = useRef(false);
  const cardTop = useRef(0);
  // "Camera / Gallery" opens at the body's end, perhaps below what shows.
  const askingPhotos = useRef(false);
  const toggleDays = () => {
    setPickingDay(!pickingDay);
    scroll.current?.scrollTo({ y: 0 });
  };
  return (
    <>
      <Pressable
        onPress={Keyboard.dismiss}
        accessible={false}
        style={styles.header}
      >
        {charge ? (
          <>
            <Text style={[styles.label, plain, { color: colors.textMuted }]}>
              {translate('charge.position', {
                n: charge.n,
                total: charge.total,
              })}
            </Text>
            <Pressable
              onPress={onSkip}
              accessibilityRole="button"
              testID="charge-skip"
              style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
            >
              <Text style={[styles.skipText, { color: colors.textMuted }]}>
                {translate('charge.skip')}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: colors.text }]}>
              {translate(entry ? 'finance.editEntry' : 'finance.newEntry')}
            </Text>
            <DateField value={date} today={today} onPress={toggleDays} />
          </>
        )}
      </Pressable>
      {/* Scrolls: under the keyboard (BottomSheet shrinks it) and past 60% of the screen. */}
      <ScrollView
        ref={scroll}
        onLayout={() => {
          if (typingCard.current) {
            // A frame later, after Android's own scroll to the focused field.
            requestAnimationFrame(() =>
              scroll.current?.scrollTo({ y: cardTop.current }),
            );
          }
        }}
        onContentSizeChange={() => {
          if (askingPhotos.current) scroll.current?.scrollToEnd();
          askingPhotos.current = false;
        }}
        style={[styles.body, { maxHeight: height * 0.6 }]}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
      >
        {pickingDay && (
          <DayPicker
            value={date}
            today={today}
            onChange={(day) => {
              setDate(day);
              setPickingDay(false);
            }}
          />
        )}
        {charge ? (
          <ChargeSummary line={charge.line} />
        ) : (
          <>
            <DirectionPicker value={direction} onChange={setDirection} />
            <AmountInput
              value={amount}
              onChangeText={setAmount}
              autoFocus={!entry}
              received={received}
            />
          </>
        )}
        <InputField
          label={translate('finance.whatFor')}
          value={description}
          onChangeText={(text) => setDescription(typedDescription(text))}
          placeholder={translate(
            received ? 'finance.receivedHint' : 'finance.whatForHint',
          )}
          autoCapitalize="sentences"
          testID="quick-add-description"
        />
        <View style={styles.section}>
          <Text style={[styles.label, plain, { color: colors.textMuted }]}>
            {translate('finance.category')}
          </Text>
          <CategoryChips
            categories={categories}
            selectedId={categoryId}
            onChange={setCategoryId}
          />
        </View>
        {!charge && (
          <View style={styles.section}>
            <Text style={[styles.label, plain, { color: colors.textMuted }]}>
              {translate(
                received
                  ? 'finance.receivedWithTitle'
                  : 'finance.paidWithTitle',
              )}
            </Text>
            {received ? (
              <PaidWithPicker
                value={receivedWith}
                onChange={setReceivedWith}
                options={RECEIVED_WITH}
              />
            ) : (
              <PaidWithPicker value={paidWith} onChange={setPaidWith} />
            )}
          </View>
        )}
        {!charge && !received && paidWith === 'card' && (
          <View
            onLayout={(e) => {
              cardTop.current = e.nativeEvent.layout.y;
            }}
          >
            <CardChips
              cards={cards}
              value={cardDigits}
              onChange={setCardDigits}
              onAdd={addCard}
              onFocus={() => {
                typingCard.current = true;
              }}
              onBlur={() => {
                typingCard.current = false;
              }}
            />
          </View>
        )}
        <PhotosField
          photos={photos}
          onChange={setPhotos}
          pickPhotos={pickPhotos}
          onAsk={() => {
            askingPhotos.current = true;
          }}
        />
      </ScrollView>
      {tried && problem ? (
        <View accessibilityLiveRegion="polite">
          <Alert>{translate(problem)}</Alert>
        </View>
      ) : (
        failure && (
          <View accessibilityLiveRegion="polite">
            <Alert>
              {translate(
                failure === 'unreachable'
                  ? 'finance.saveUnreachable'
                  : 'finance.saveFailed',
              )}
            </Alert>
          </View>
        )
      )}
      <GradientButton
        label={translate(
          charge && charge.n < charge.total ? 'charge.saveNext' : 'common.save',
        )}
        onPress={save}
        loading={sending}
        testID="quick-add-save"
      />
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  title: { fontSize: 18, fontWeight: '600' },
  skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  skipText: { fontSize: 13 },
  pressed: { opacity: 0.6 },
  body: { flexShrink: 1 },
  bodyContent: { gap: 14 },
  section: { gap: 6 },
  // As InputField's label.
  label: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
});

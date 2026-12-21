import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import EntryDetails from '../components/EntryDetails';
import QuickAddSheet from '../components/QuickAddSheet';
import { TODAY } from '../mocks';
import {
  addCard,
  changePhotos,
  deleteEntry,
  loadPhotoImages,
  pickPhotos,
  retryEntry,
  retryPhoto,
  selectCards,
  selectCategories,
  selectEntry,
  selectEntryPhotos,
  selectShownTotals,
  updateEntry,
} from '../store/financeSlice';
import { refusalReason } from '../utils/refusal';
import { categoriesBySpending } from '../utils/spending';

// Screen 3, an entry opened from the list, from the finance slice (not loaded, or an unknown `id`: only
// the back arrow). Edit and Delete go through it (Delete goes back once done); so do its photos (L5.3: the
// server's, then those from the phone waiting, sending or refused — `changePhotos`, `retryPhoto`). Refused by
// the server (L4.3): why, told from your cards and categories, and Try again.
export default function EntryScreen({ id }) {
  const dispatch = useDispatch();
  const entry = useSelector((s) => selectEntry(s, id));
  const categories = useSelector(selectCategories);
  const totals = useSelector(selectShownTotals);
  const cards = useSelector(selectCards);
  const sending = useSelector((s) => s.finance.sending);
  const pick = (source) => dispatch(pickPhotos(source)).unwrap();
  const [editing, setEditing] = useState(false);
  const photos = useSelector((s) => selectEntryPhotos(s, id));
  const setPhotos = (wanted) =>
    dispatch(changePhotos({ entryId: id, photos: wanted }));
  // The server's photos, each asked for once.
  const unloaded = photos
    .filter((p) => p.attachmentId && !p.source)
    .map((p) => p.attachmentId)
    .join(',');
  useEffect(() => {
    if (unloaded) dispatch(loadPhotoImages(unloaded.split(',')));
  }, [dispatch, unloaded]);
  // Deleted, it leaves the slice before the screen goes back: the last one shown stays meanwhile.
  const shown = useRef(entry);
  if (entry) shown.current = entry;
  const current = shown.current;
  const nameOf = (categoryId) =>
    categories.find((c) => c.id === categoryId)?.name;
  return (
    <AmbientBackground>
      <ScrollView contentContainerStyle={styles.container}>
        {current ? (
          <EntryDetails
            entry={current}
            category={nameOf(current.categoryId)}
            today={TODAY}
            statementMonth={Number(current.occurredOn.slice(5, 7))}
            photos={photos}
            onChangePhotos={setPhotos}
            pickPhotos={pick}
            onRetryPhoto={(photoId) => dispatch(retryPhoto(photoId))}
            onEdit={() => setEditing(true)}
            onDelete={async () => {
              await dispatch(deleteEntry(id)).unwrap();
              router.back();
            }}
            onBack={() => router.back()}
            refusedReason={
              current.refused && refusalReason(current, cards, categories)
            }
            onRetry={() => dispatch(retryEntry(id))}
            retrying={sending}
          />
        ) : (
          <BackButton onPress={() => router.back()} />
        )}
      </ScrollView>
      <QuickAddSheet
        visible={editing && !!entry}
        onClose={() => setEditing(false)}
        categories={categoriesBySpending(categories, totals)}
        cards={cards}
        onAddCard={(last4) => dispatch(addCard(last4)).unwrap()}
        today={TODAY}
        pickPhotos={pick}
        entry={entry}
        entryPhotos={photos}
        onSave={async (fields, changedPhotos) => {
          await dispatch(updateEntry({ id, changes: fields })).unwrap();
          await setPhotos(changedPhotos);
        }}
      />
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 64, paddingBottom: 48 },
});

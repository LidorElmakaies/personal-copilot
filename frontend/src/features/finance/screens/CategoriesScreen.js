import { router } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import BackButton from '../../../shared/components/base/buttons/BackButton';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import CategoryEditor from '../components/CategoryEditor';
import FinanceStatus from '../components/FinanceStatus';
import {
  createCategory,
  fetchCategories,
  updateCategory,
} from '../store/financeSlice';

// Screen 23, the categories, opened from Finance's settings: the server's (asked again on every opening);
// rename, add, archive and Restore go to it.
export default function CategoriesScreen() {
  const { colors } = useAppTheme();
  const translate = useTranslate();
  const dispatch = useDispatch();
  const { items, status, error } = useSelector(
    (state) => state.finance.categories,
  );
  useEffect(() => {
    dispatch(fetchCategories());
  }, [dispatch]);
  const update = (id, changes) =>
    dispatch(updateCategory({ id, changes })).unwrap();

  return (
    <AmbientBackground>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.title}>
          <BackButton onPress={() => router.back()} />
          <Text style={[styles.titleText, { color: colors.text }]}>
            {translate('financeSettings.categories')}
          </Text>
        </View>
        {items ? (
          <CategoryEditor
            categories={items}
            onCreate={(fields) => dispatch(createCategory(fields)).unwrap()}
            onEdit={(id, fields) => update(id, fields)}
            onArchive={(id) => update(id, { archived: true })}
            onRestore={(id) => update(id, { archived: false })}
          />
        ) : (
          <FinanceStatus
            state={status === 'failed' ? 'failed' : 'loading'}
            unreachable={!!error?.unreachable}
            onRetry={() => dispatch(fetchCategories())}
            failedKey="categories.loadFailed"
            unreachableKey="categories.unreachable"
          />
        )}
      </ScrollView>
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 64, paddingBottom: 36, gap: 16 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleText: { flex: 1, fontSize: 21, fontWeight: '600' },
});

import { router, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import FloatingButton from '../../../shared/components/base/buttons/FloatingButton';
import AmbientBackground from '../../../shared/components/composite/AmbientBackground';
import TabTitleBar from '../../../shared/components/composite/TabTitleBar';
import { AccountButton } from '../../account';
import { useTranslate } from '../../../shared/i18n/translate';
import { useAppTheme } from '../../../shared/theme/useAppTheme';
import { monthAt, monthIndex } from '../../../shared/utils/date';
import CategoryFilterChips from '../components/CategoryFilterChips';
import ConnectionNotice from '../components/ConnectionNotice';
import EntryList from '../components/EntryList';
import FilterSheet from '../components/FilterSheet';
import FilterSummary from '../components/FilterSummary';
import FinanceEmpty from '../components/FinanceEmpty';
import FinanceHeader from '../components/FinanceHeader';
import FinanceStatus from '../components/FinanceStatus';
import ListToolbar from '../components/ListToolbar';
import NewCategorySheet from '../components/NewCategorySheet';
import NoMatch from '../components/NoMatch';
import QuickAddSheet from '../components/QuickAddSheet';
import ReviewBanner from '../components/ReviewBanner';
import SpentCard from '../components/SpentCard';
import {
  addCard,
  changePhotos,
  createCategory,
  createEntry,
  fetchWaitingStatements,
  loadFinance,
  pickPhotos,
  refreshFinance,
  selectCards,
  selectCategories,
  selectMonthData,
  selectFirstRefusedId,
  selectIssuer,
  selectReachable,
  selectRefusedCount,
  selectShownMonth,
  selectShownStatus,
  selectShownTotals,
  selectWaitingCount,
  selectWaitingStatement,
  showMonth,
} from '../store/financeSlice';
import { monthKey, monthOf } from '../utils/days';
import {
  filterEntries,
  isFiltering,
  NO_FILTER,
  NO_SORT,
  sheetFiltering,
} from '../utils/filter';
import { categoriesBySpending } from '../utils/spending';
import { today } from '../utils/today';

const NO_ENTRIES = [];

// The Finance tab, screen 1: the shown month from the finance slice (services/api.js),
// loaded on opening, on ‹ ›, by pulling down and by Retry; Quick add's Save creates through it
// (its photos queued behind it — changePhotos; the server out of reach, it waits in the outbox — the notice says so, or counts
// what waits; one it refused has its own notice, which opens it — L4.3), its cards are yours from it and "+ Another card" adds one. The banner
// is the newest statement waiting for review, on its month — asked again whenever the tab shows. The list's search, filters and sort are the shown month's: they clear on another month or
// leaving the tab.
export default function FinanceScreen() {
  const dispatch = useDispatch();
  const { colors } = useAppTheme();
  const shownMonth = useSelector(selectShownMonth);
  const month = monthOf(shownMonth);
  const index = monthIndex(month);
  const data = useSelector((s) => selectMonthData(s, shownMonth));
  const status = useSelector(selectShownStatus);
  const categories = useSelector(selectCategories);
  const cards = useSelector(selectCards);
  const totals = useSelector(selectShownTotals);
  const reachable = useSelector(selectReachable);
  const waiting = useSelector(selectWaitingCount);
  const refused = useSelector(selectRefusedCount);
  const firstRefused = useSelector(selectFirstRefusedId);
  const waitingStatement = useSelector(selectWaitingStatement);
  const issuer = useSelector((s) =>
    selectIssuer(s, waitingStatement?.cardLast4),
  );
  const openEntry = (id) =>
    router.push({ pathname: '/finance-entry', params: { id } });
  const entries = data.entries ?? NO_ENTRIES;
  useEffect(() => {
    dispatch(loadFinance());
  }, [dispatch]);
  const translate = useTranslate();
  const [adding, setAdding] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [naming, setNaming] = useState(false);
  // Who opened the new-category sheet: chooses the category once added.
  const selectNew = useRef(null);
  const newCategory = (select) => {
    selectNew.current = select;
    setNaming(true);
  };
  const [filter, setFilter] = useState(NO_FILTER);
  const [sort, setSort] = useState(NO_SORT);
  const clear = () => {
    setFilter(NO_FILTER);
    setSort(NO_SORT);
  };
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) clear();
    else dispatch(fetchWaitingStatements()); // back from the review: answered or not
  }, [focused, dispatch]);
  const goTo = (i) => {
    dispatch(showMonth(monthKey(monthAt(i))));
    clear();
  };
  const set = (part) => setFilter({ ...filter, ...part });
  const shown = filterEntries(entries, filter);
  const ordered = categoriesBySpending(categories, totals);

  return (
    <AmbientBackground>
      <TabTitleBar title={translate('tabs.finance')}>
        <AccountButton />
      </TabTitleBar>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={data.refreshing}
            onRefresh={() => dispatch(refreshFinance())}
            colors={[colors.accent]}
            tintColor={colors.accent}
          />
        }
      >
        <FinanceHeader
          month={month}
          onPrevious={() => goTo(index - 1)}
          onNext={
            index < monthIndex(monthOf(today()))
              ? () => goTo(index + 1)
              : undefined
          }
          onMonthlyCheck={() => router.push('/finance-check')}
          onSettings={() => router.push('/finance-settings')}
        />
        {waitingStatement?.month &&
          monthIndex(monthOf(waitingStatement.month)) === index && (
            <ReviewBanner
              month={monthOf(waitingStatement.month)}
              toAnswer={waitingStatement.counts.toAnswer}
              issuer={issuer}
              cardLast4={waitingStatement.cardLast4}
              reported={waitingStatement.counts.reported}
              onPress={() =>
                router.push({
                  pathname: '/finance-review',
                  params: { id: waitingStatement.id },
                })
              }
            />
          )}
        {status.state !== 'ready' ? (
          <>
            <FinanceStatus
              state={status.state}
              unreachable={status.error?.unreachable}
              onRetry={() => dispatch(loadFinance())}
            />
            {/* Added with the month not here: only the count says it's kept. */}
            <ConnectionNotice
              reachable
              waiting={waiting}
              refused={refused}
              onOpenRefused={() => firstRefused && openEntry(firstRefused)}
            />
          </>
        ) : (
          <ConnectionNotice
            reachable={reachable}
            waiting={waiting}
            refused={refused}
            onOpenRefused={() => firstRefused && openEntry(firstRefused)}
          />
        )}
        {status.state !== 'ready' ? null : entries.length === 0 ? (
          <FinanceEmpty />
        ) : (
          <>
            <SpentCard spent={data.summary.spentAgorot} totals={totals} />
            <EntryList
              entries={shown}
              categories={categories}
              today={today()}
              sort={sort}
              onPressEntry={({ id }) => openEntry(id)}
              empty={
                <NoMatch
                  filter={filter}
                  month={month}
                  categories={categories}
                  onSearchAllCategories={() => set({ categoryIds: [] })}
                />
              }
              header={
                <View style={styles.listHeader}>
                  <ListToolbar
                    query={filter.query}
                    onChangeQuery={(query) => set({ query })}
                    onFilters={() => setFiltering(true)}
                    filtersActive={sheetFiltering(filter, sort)}
                  />
                  <CategoryFilterChips
                    categories={ordered}
                    selectedIds={filter.categoryIds}
                    onChange={(categoryIds) => set({ categoryIds })}
                    onNewCategory={() =>
                      newCategory((id) => set({ categoryIds: [id] }))
                    }
                  />
                  {isFiltering(filter, sort) && (
                    <FilterSummary
                      filter={filter}
                      sort={sort}
                      entries={shown}
                      categories={categories}
                      onClear={clear}
                    />
                  )}
                </View>
              }
            />
          </>
        )}
      </ScrollView>
      <FloatingButton
        accessibilityLabel={translate('finance.addEntry')}
        testID="add-entry"
        onPress={() => setAdding(true)}
        style={styles.fab}
      />
      <QuickAddSheet
        visible={adding}
        onClose={() => setAdding(false)}
        categories={ordered}
        cards={cards}
        onAddCard={(last4) => dispatch(addCard(last4)).unwrap()}
        today={today()}
        pickPhotos={(source) => dispatch(pickPhotos(source)).unwrap()}
        onSave={async (fields, photos) => {
          const entry = await dispatch(createEntry(fields)).unwrap();
          if (photos?.length > 0)
            dispatch(changePhotos({ entryId: entry.id, photos }));
        }}
      />
      <FilterSheet
        visible={filtering}
        onClose={() => setFiltering(false)}
        filter={filter}
        sort={sort}
        entries={entries}
        categories={ordered}
        onNewCategory={newCategory}
        onApply={(chosen) => {
          setFilter(chosen.filter);
          setSort(chosen.sort);
          setFiltering(false);
        }}
      />
      <NewCategorySheet
        visible={naming}
        onClose={() => setNaming(false)}
        categories={categories}
        onSave={async (fields) => {
          const category = await dispatch(createCategory(fields)).unwrap();
          selectNew.current?.(category.id);
          setNaming(false);
        }}
      />
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    paddingTop: 8,
    paddingBottom: 96, // the last row scrolls clear of the +
    gap: 16,
  },
  fab: { position: 'absolute', right: 20, bottom: 20 },
  listHeader: { gap: 10, paddingBottom: 4 },
});

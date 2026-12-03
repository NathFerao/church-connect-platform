import React, { useState, useMemo } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, Searchbar, ActivityIndicator } from 'react-native-paper';
import { useAppTheme } from '../hooks/useAppTheme';
import { usePaginatedList } from '../hooks/usePaginatedList';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import ListFooterSpinner from '../components/ListFooterSpinner';
import ScreenHeader from '../components/ScreenHeader';
import ListRow from '../components/ListRow';
import Avatar from '../components/Avatar';

interface Member {
  id: string; firstName: string; lastName: string;
  email: string; role: string; isActive: boolean; avatarUrl: string | null;
}

type RoleFilter = 'ALL' | 'MEMBER' | 'LEADER' | 'PASTOR' | 'CHURCH_ADMIN' | 'SUPER_ADMIN';

const ROLE_FILTERS: { label: string; value: RoleFilter }[] = [
  { label: 'All', value: 'ALL' }, { label: 'Member', value: 'MEMBER' },
  { label: 'Leader', value: 'LEADER' }, { label: 'Pastor', value: 'PASTOR' },
  { label: 'Admin', value: 'CHURCH_ADMIN' }, { label: 'Super Admin', value: 'SUPER_ADMIN' },
];

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin', CHURCH_ADMIN: 'Admin',
  PASTOR: 'Pastor', LEADER: 'Leader', MEMBER: 'Member',
};

export default function MembersScreen() {
  const { c, primary } = useAppTheme();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  // The server filters (search: first/last name or email, case-insensitive; role: exact).
  // Changing either reloads from page 1.
  const params = useMemo(
    () => ({ search: debouncedSearch || undefined, role: roleFilter === 'ALL' ? undefined : roleFilter }),
    [debouncedSearch, roleFilter]
  );
  const list = usePaginatedList<Member>({ path: '/users/church-members', params });
  const { items: members, loading, refreshing } = list;

  // Apply the same filters to what is already loaded, so typing or tapping a role chip responds
  // immediately instead of waiting for the debounce and the request. Server results already match.
  const filtered = useMemo(() => {
    let result = members;
    if (roleFilter !== 'ALL') result = result.filter((m) => m.role === roleFilter);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((m) =>
        m.firstName.toLowerCase().includes(q) ||
        m.lastName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q)
      );
    }
    return result;
  }, [members, search, roleFilter]);

  // Server total for the current filters, except while a new filter is still on its way (or when
  // everything is loaded anyway): then count what is on screen.
  const filtersPending = search.trim() !== debouncedSearch || list.reloading;
  const memberCount = filtersPending || !list.hasMore ? filtered.length : list.total;

  const renderMember = ({ item }: { item: Member }) => (
    <ListRow
      title={`${item.firstName} ${item.lastName}`}
      subtitle={item.email}
      left={<Avatar name={`${item.firstName} ${item.lastName}`} imageUrl={item.avatarUrl} size={40} />}
      right={<Text variant="bodySmall" style={{ color: c.textSecondary }}>{ROLE_LABELS[item.role] ?? item.role}</Text>}
    />
  );

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['top']}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['top']}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={list.refresh} />}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={<ListFooterSpinner visible={list.loadingMore} />}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View>
            <ScreenHeader title="Members" subtitle={`${memberCount} member${memberCount !== 1 ? 's' : ''}`} />
            <View style={styles.searchWrap}>
              <Searchbar placeholder="Search by name or email" value={search} onChangeText={setSearch}
                style={[styles.searchbar, { backgroundColor: c.surfaceMuted }]}
                inputStyle={[styles.searchInput, { color: c.text }]}
                placeholderTextColor={c.textSecondary} elevation={0} />
            </View>
            <View style={styles.filters}>
              {ROLE_FILTERS.map((f) => {
                const active = roleFilter === f.value;
                return (
                  <TouchableOpacity key={f.value}
                    style={[styles.filterChip, { borderColor: c.divider },
                      active && { borderColor: primary, backgroundColor: `${primary}15` }]}
                    onPress={() => setRoleFilter(f.value)}>
                    <Text style={[styles.filterChipText, { color: c.textSecondary },
                      active && { color: primary, fontWeight: '600' }]}>
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        }
        renderItem={renderMember}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: c.textSecondary }]}>
            {search || roleFilter !== 'ALL' ? 'No members match your search' : 'No members yet'}
          </Text>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { paddingBottom: 32 },
  searchWrap: { paddingHorizontal: 16, marginBottom: 12 },
  searchbar: { borderRadius: 10 },
  searchInput: { fontSize: 15 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 8, paddingHorizontal: 16, flexWrap: 'wrap' },
  filterChip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6 },
  filterChipText: { fontSize: 13 },
  empty: { textAlign: 'center', marginTop: 48 },
});

import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, IconButton, FAB, ActivityIndicator, Icon } from 'react-native-paper';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { format } from 'date-fns';
import { MoreStackParamList } from '../navigation/AppNavigator';
import api from '../services/api';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuthStore } from '../stores/auth.store';

interface Church {
  id: string; name: string; slug?: string;
  city?: string | null; state?: string | null; email?: string | null;
  createdAt: string;
  _count?: { users: number };
}

type Props = NativeStackScreenProps<MoreStackParamList, 'Churches'>;

/** Super admin only: every church on the platform (mirrors web /admin/churches). */
export default function ChurchesScreen({ navigation }: Props) {
  const { c, primary } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [churches, setChurches] = useState<Church[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchChurches = useCallback(async () => {
    try {
      // GET /churches is not paginated: data is the array itself
      const { data } = await api.get('/churches');
      setChurches(Array.isArray(data.data) ? data.data : []);
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || 'Failed to load churches');
    } finally {
      setLoading(false);
    }
  }, []);

  // Reload whenever the screen comes back into view (after creating or editing a church)
  useEffect(() => {
    if (!isSuperAdmin) return;
    fetchChurches();
    return navigation.addListener('focus', fetchChurches);
  }, [isSuperAdmin, navigation, fetchChurches]);

  const onRefresh = async () => { setRefreshing(true); await fetchChurches(); setRefreshing(false); };

  const handleDelete = (church: Church) => {
    const own = church.id === user?.churchId;
    Alert.alert(
      'Delete Church',
      `Delete "${church.name}"? This permanently deletes all of its data, including users, announcements and prayer requests.` +
        (own ? '\n\nThis is your own church: your account will be deleted too.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            setDeletingId(church.id);
            try {
              await api.delete(`/churches/${church.id}`);
              setChurches((prev) => prev.filter((ch) => ch.id !== church.id));
            } catch (error: any) {
              Alert.alert('Error', error?.response?.data?.error || 'Failed to delete church');
            } finally { setDeletingId(null); }
          },
        },
      ]
    );
  };

  if (!isSuperAdmin) {
    return (
      <SafeAreaView style={[styles.container, styles.centered, { backgroundColor: c.background }]} edges={['bottom']}>
        <Text style={{ color: c.textSecondary }}>Only super admins can manage churches.</Text>
      </SafeAreaView>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, styles.centered, { backgroundColor: c.background }]} edges={['bottom']}>
        <ActivityIndicator size="large" color={primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['bottom']}>
      <FlatList
        data={churches}
        keyExtractor={(ch) => ch.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListHeaderComponent={
          <Text variant="bodySmall" style={{ color: c.textSecondary, marginTop: 12, marginBottom: 8, paddingHorizontal: 16 }}>
            Manage churches across the platform
          </Text>
        }
        renderItem={({ item }) => (
          <View style={[styles.row, { borderBottomColor: c.divider }]}>
              <View style={[styles.iconBox, { backgroundColor: `${primary}15` }]}>
                <Icon source="church" size={24} color={primary} />
              </View>
              <View style={styles.info}>
                <Text variant="titleMedium" style={[styles.name, { color: c.text }]}>{item.name}</Text>
                {item.city && item.state ? (
                  <Text variant="bodySmall" style={{ color: c.textSecondary }}>{item.city}, {item.state}</Text>
                ) : null}
                {item.email ? (
                  <Text variant="bodySmall" style={{ color: c.textSecondary }} numberOfLines={1}>{item.email}</Text>
                ) : null}
                <Text variant="bodySmall" style={{ color: c.textSecondary, marginTop: 2 }}>
                  {item._count?.users ?? 0} members · Created {format(new Date(item.createdAt), 'MMM d, yyyy')}
                </Text>
              </View>
              <View>
                <IconButton icon="pencil" size={20} iconColor={c.textSecondary}
                  accessibilityLabel={`Edit ${item.name}`}
                  onPress={() => navigation.navigate('ChurchForm', { churchId: item.id })} />
                <IconButton icon="delete" size={20} iconColor="#EF4444"
                  accessibilityLabel={`Delete ${item.name}`}
                  disabled={deletingId === item.id}
                  onPress={() => handleDelete(item)} />
              </View>
          </View>
        )}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: c.textSecondary }]}>No churches yet. Tap + to create one.</Text>
        }
      />
      <FAB icon="plus" label="Add Church" style={[styles.fab, { backgroundColor: primary }]} color="white"
        onPress={() => navigation.navigate('ChurchForm')} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  list: { paddingBottom: 96 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  iconBox: { width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  info: { flex: 1 },
  name: { fontWeight: 'bold', marginBottom: 2 },
  empty: { textAlign: 'center', marginTop: 48, paddingHorizontal: 16 },
  fab: { position: 'absolute', bottom: 24, right: 24 },
});

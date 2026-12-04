import React, { useEffect, useState } from 'react';
import { StyleSheet, ScrollView, RefreshControl, Image, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, Icon } from 'react-native-paper';
import { useAuthStore } from '../stores/auth.store';
import { useAppTheme } from '../hooks/useAppTheme';
import api from '../services/api';
import { assetUrl } from '../utils/assetUrl';
import ScreenHeader from '../components/ScreenHeader';
import SectionHeader from '../components/SectionHeader';
import ListRow from '../components/ListRow';
import FeedPost from '../components/FeedPost';
import Avatar from '../components/Avatar';
import BirthdayCards from '../components/BirthdayCards';

interface Stats {
  announcements: number;
  prayers: number;
  events: number;
  testimonies: number;
  members: number;
}

interface LatestAnnouncement { id: string; title: string; content: string }

/** pagination.total from a settled list request, or 0 if it failed. */
const totalOf = (r: PromiseSettledResult<any>): number =>
  r.status === 'fulfilled' ? r.value.data.data?.pagination?.total ?? 0 : 0;

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin', CHURCH_ADMIN: 'Church Admin',
  PASTOR: 'Pastor', LEADER: 'Leader', MEMBER: 'Member',
};

// Passed by the tab navigator; the latest-announcement link switches to the Announcements tab
type Props = { navigation?: { navigate: (screen: string, params?: object) => void } };

export default function DashboardScreen({ navigation }: Props) {
  const { user, church } = useAuthStore();
  const { c } = useAppTheme();

  const [stats, setStats] = useState<Stats>({ announcements: 0, prayers: 0, events: 0, testimonies: 0, members: 0 });
  const [latestAnnouncement, setLatestAnnouncement] = useState<LatestAnnouncement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [birthdayReload, setBirthdayReload] = useState(0);

  const fetchStats = async () => {
    // Settled one by one, so a failing endpoint only zeroes its own stat.
    // Lists default to newest first, so the announcement page also gives the latest one.
    const [annRes, prayRes, evtRes, testRes, membersRes] = await Promise.allSettled([
      api.get('/announcements?limit=1'),
      api.get('/prayers?limit=1'),
      api.get('/events?limit=1'),
      api.get('/testimonies?limit=1'),
      api.get('/users/church-members?limit=1'),
    ]);
    setStats({
      announcements: totalOf(annRes),
      prayers: totalOf(prayRes),
      events: totalOf(evtRes),
      testimonies: totalOf(testRes),
      members: totalOf(membersRes),
    });
    setLatestAnnouncement(annRes.status === 'fulfilled' ? annRes.value.data.data?.data?.[0] ?? null : null);
    setLoaded(true);
  };

  useEffect(() => { fetchStats(); }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchStats();
    setBirthdayReload((n) => n + 1);
    setRefreshing(false);
  };

  const fullName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();

  const statRows = [
    { label: 'Announcements', value: stats.announcements, icon: 'bullhorn-outline' },
    { label: 'Prayer Requests', value: stats.prayers, icon: 'hands-pray' },
    { label: 'Events', value: stats.events, icon: 'calendar-blank-outline' },
    { label: 'Testimonies', value: stats.testimonies, icon: 'book-open-variant' },
    { label: 'Members', value: stats.members, icon: 'account-group-outline' },
  ];

  const headerRight = church?.logoUrl ? (
    <Image
      testID="church-logo"
      source={{ uri: assetUrl(church.logoUrl)! }}
      style={styles.churchLogo}
      resizeMode="contain"
    />
  ) : (
    <Avatar name={fullName || 'Member'} imageUrl={user?.avatarUrl} size={40} />
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: c.background }]} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <ScreenHeader
          title={`Welcome, ${user?.firstName ?? ''}`}
          subtitle={church?.name}
          right={headerRight}
        />
        {user?.role ? (
          <Text variant="bodySmall" style={[styles.role, { color: c.textSecondary }]}>
            {ROLE_LABELS[user.role] ?? user.role}
          </Text>
        ) : null}

        <SectionHeader title="Overview" />
        <View>
          {statRows.map((row) => (
            <ListRow
              key={row.label}
              title={row.label}
              left={<Icon source={row.icon} size={22} color={c.textSecondary} />}
              right={<Text variant="titleMedium" style={{ color: c.text, fontWeight: '600' }}>{row.value}</Text>}
            />
          ))}
        </View>

        <BirthdayCards navigation={navigation} reloadKey={birthdayReload} />

        <SectionHeader
          title="Latest"
          actionLabel={latestAnnouncement ? 'View all announcements →' : undefined}
          onActionPress={() => navigation?.navigate('Announcements')}
        />
        {!loaded ? (
          <Text variant="bodyMedium" style={[styles.muted, { color: c.textSecondary }]}>Loading…</Text>
        ) : latestAnnouncement ? (
          <FeedPost
            authorName={church?.name ?? 'Church'}
            meta="Announcement"
            title={latestAnnouncement.title}
            body={latestAnnouncement.content}
          />
        ) : (
          <Text variant="bodyMedium" style={[styles.muted, { color: c.textSecondary }]}>No announcements yet.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { paddingBottom: 32 },
  role: { paddingHorizontal: 16, marginTop: -4, marginBottom: 4 },
  muted: { paddingHorizontal: 16 },
  churchLogo: { width: 40, height: 40, borderRadius: 8 },
});

import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl, Image, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, Text, Avatar } from 'react-native-paper';
import { useAuthStore } from '../stores/auth.store';
import { useAppTheme } from '../hooks/useAppTheme';
import api from '../services/api';
import { assetUrl } from '../utils/assetUrl';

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

const ROLE_COLORS: Record<string, string> = {
  SUPER_ADMIN: '#DC2626', CHURCH_ADMIN: '#7C3AED',
  PASTOR: '#2563EB', LEADER: '#059669', MEMBER: '#6B7280',
};

// Passed by the tab navigator; the latest-announcement link switches to the Announcements tab
type Props = { navigation?: { navigate: (screen: string) => void } };

export default function DashboardScreen({ navigation }: Props) {
  const { user, church } = useAuthStore();
  const { isDark, c, primary } = useAppTheme();

  const [stats, setStats] = useState<Stats>({ announcements: 0, prayers: 0, events: 0, testimonies: 0, members: 0 });
  const [latestAnnouncement, setLatestAnnouncement] = useState<LatestAnnouncement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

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
    setRefreshing(false);
  };

  const initials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase();
  const roleColor = ROLE_COLORS[user?.role ?? ''] ?? '#6B7280';

  const statCards = [
    { label: 'Announcements', value: stats.announcements, icon: '📢', color: '#3B82F6' },
    { label: 'Prayer Requests', value: stats.prayers, icon: '🙏', color: '#8B5CF6' },
    { label: 'Events', value: stats.events, icon: '📅', color: '#059669' },
    { label: 'Testimonies', value: stats.testimonies, icon: '📖', color: '#F59E0B' },
    { label: 'Members', value: stats.members, icon: '👥', color: '#D97706' },
  ];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: c.background }]} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Welcome card */}
        <Card style={[styles.welcomeCard, { backgroundColor: c.surface }]}>
          <Card.Content>
            <View style={styles.welcomeRow}>
              {/* User avatar — photo if available, else initials */}
              {user?.avatarUrl ? (
                <Avatar.Image size={52} source={{ uri: user.avatarUrl }} />
              ) : (
                <Avatar.Text size={52} label={initials} style={{ backgroundColor: roleColor }} />
              )}
              <View style={styles.welcomeText}>
                <Text variant="headlineSmall" style={[styles.welcomeName, { color: c.text }]}>
                  Welcome, {user?.firstName}
                </Text>
                {church && (
                  <Text variant="bodyMedium" style={{ color: c.textSecondary }}>
                    {church.name}
                  </Text>
                )}
                <Text variant="bodySmall" style={[styles.roleTag, { color: roleColor }]}>
                  {ROLE_LABELS[user?.role ?? ''] ?? user?.role}
                </Text>
              </View>
            </View>
          </Card.Content>
        </Card>

        {/* Stats grid */}
        <Text variant="titleMedium" style={[styles.sectionTitle, { color: c.text }]}>Overview</Text>
        <View style={styles.statsGrid}>
          {statCards.map((stat) => (
            <Card key={stat.label} style={[styles.statCard, { backgroundColor: c.surface }]}>
              <Card.Content style={styles.statContent}>
                <Text style={styles.statIcon}>{stat.icon}</Text>
                <Text variant="headlineMedium" style={[styles.statValue, { color: stat.color }]}>
                  {stat.value}
                </Text>
                <Text variant="bodySmall" style={[styles.statLabel, { color: c.textSecondary }]}>
                  {stat.label}
                </Text>
              </Card.Content>
            </Card>
          ))}
        </View>

        {/* Latest announcement */}
        <Card style={[styles.latestCard, { backgroundColor: c.surface }]}>
          <Card.Content>
            <Text variant="labelMedium" style={[styles.latestLabel, { color: c.textSecondary }]}>
              LATEST ANNOUNCEMENT
            </Text>
            {!loaded ? (
              <Text variant="bodySmall" style={{ color: c.textSecondary }}>Loading…</Text>
            ) : latestAnnouncement ? (
              <>
                <Text variant="titleSmall" style={[styles.latestTitle, { color: c.text }]}>
                  {latestAnnouncement.title}
                </Text>
                <Text variant="bodySmall" style={{ color: c.textSecondary }} numberOfLines={2}>
                  {latestAnnouncement.content}
                </Text>
                <TouchableOpacity onPress={() => navigation?.navigate('Announcements')} accessibilityRole="link">
                  <Text variant="bodySmall" style={[styles.latestLink, { color: primary }]}>
                    View all announcements →
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <Text variant="bodySmall" style={{ color: c.textSecondary }}>No announcements yet.</Text>
            )}
          </Card.Content>
        </Card>

        {/* Church card — logo + branding colours */}
        {church && (
          <Card style={[styles.churchCard, { backgroundColor: c.surface }]}>
            <Card.Content>
              <View style={styles.churchRow}>
                {/* Church logo if available */}
                {church.logoUrl ? (
                  <Image
                    testID="church-logo"
                    source={{ uri: assetUrl(church.logoUrl)! }}
                    style={styles.churchLogo}
                    resizeMode="contain"
                  />
                ) : (
                  <View style={styles.churchLogoPlaceholder}>
                    <View style={[styles.colorDot, { backgroundColor: church.primaryColor }]} />
                    <View style={[styles.colorDot, { backgroundColor: church.secondaryColor, marginLeft: -6 }]} />
                  </View>
                )}
                <View style={styles.churchInfo}>
                  <Text variant="bodyMedium" style={[styles.churchCardName, { color: c.text }]}>
                    {church.name}
                  </Text>
                  <View style={styles.swatchRow}>
                    <View style={[styles.miniSwatch, { backgroundColor: church.primaryColor }]} />
                    <View style={[styles.miniSwatch, { backgroundColor: church.secondaryColor }]} />
                  </View>
                </View>
              </View>
            </Card.Content>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  welcomeCard: { marginBottom: 20, borderRadius: 14 },
  welcomeRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  welcomeText: { flex: 1 },
  welcomeName: { fontWeight: 'bold' },
  roleTag: { marginTop: 2, fontWeight: '600' },
  sectionTitle: { fontWeight: 'bold', marginBottom: 12 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 20 },
  statCard: { borderRadius: 12, width: '47%' },
  statContent: { alignItems: 'center', paddingVertical: 8 },
  statIcon: { fontSize: 24, marginBottom: 4 },
  statValue: { fontWeight: 'bold' },
  statLabel: { marginTop: 2, textAlign: 'center' },
  latestCard: { borderRadius: 12, marginBottom: 20 },
  latestLabel: { fontWeight: '600', letterSpacing: 0.5, marginBottom: 8 },
  latestTitle: { fontWeight: 'bold', marginBottom: 4 },
  latestLink: { marginTop: 8, fontWeight: '600' },
  churchCard: { borderRadius: 12 },
  churchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  churchLogo: { width: 44, height: 44, borderRadius: 8 },
  churchLogoPlaceholder: { flexDirection: 'row', alignItems: 'center' },
  colorDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: 'white' },
  churchInfo: { flex: 1 },
  churchCardName: { fontWeight: '500', marginBottom: 4 },
  swatchRow: { flexDirection: 'row', gap: 6 },
  miniSwatch: { width: 14, height: 14, borderRadius: 7 },
});
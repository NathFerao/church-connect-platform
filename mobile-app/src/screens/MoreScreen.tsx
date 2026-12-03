import React from 'react';
import { View, StyleSheet, TouchableOpacity, Alert, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, Icon } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MoreStackParamList } from '../navigation/AppNavigator';
import { useAuthStore } from '../stores/auth.store';
import { useAppTheme } from '../hooks/useAppTheme';
import ScreenHeader from '../components/ScreenHeader';
import ListRow from '../components/ListRow';
import Avatar from '../components/Avatar';
import { MANAGE_MEMBERS_ROLES } from './ManageMembersScreen';

type NavProp = NativeStackNavigationProp<MoreStackParamList, 'MoreMenu'>;

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin', CHURCH_ADMIN: 'Church Admin',
  PASTOR: 'Pastor', LEADER: 'Leader', MEMBER: 'Member',
};

// Roles that can manage the church's settings (matches the web app)
const CHURCH_SETTINGS_ROLES = ['CHURCH_ADMIN', 'SUPER_ADMIN'];

export default function MoreScreen() {
  const navigation = useNavigation<NavProp>();
  const { user, church, logout } = useAuthStore();
  const { c, primary } = useAppTheme();

  const fullName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();

  const menuItems = [
    { label: 'Members Directory', icon: 'account-group-outline', onPress: () => navigation.navigate('Members') },
    { label: 'Settings & Profile', icon: 'cog-outline', onPress: () => navigation.navigate('Settings') },
    ...(CHURCH_SETTINGS_ROLES.includes(user?.role ?? '')
      ? [{ label: 'Church Settings', icon: 'church-outline', onPress: () => navigation.navigate('ChurchSettings') }]
      : []),
    ...(MANAGE_MEMBERS_ROLES.includes(user?.role ?? '')
      ? [{ label: 'Manage Members', icon: 'account-cog-outline', onPress: () => navigation.navigate('ManageMembers') }]
      : []),
    ...(user?.role === 'SUPER_ADMIN'
      ? [{ label: 'All Churches', icon: 'domain', onPress: () => navigation.navigate('Churches') }]
      : []),
  ];

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: logout },
    ]);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['top']}>
      <ScrollView>
        <ScreenHeader title="More" />

        {/* Profile row: tapping opens Settings */}
        <TouchableOpacity
          onPress={() => navigation.navigate('Settings')}
          activeOpacity={0.75}
          accessibilityRole="button"
          style={[styles.profile, { borderBottomColor: c.divider }]}
        >
          <Avatar name={fullName || 'Member'} imageUrl={user?.avatarUrl} size={56} />
          <View style={styles.profileInfo}>
            <Text variant="titleMedium" style={[styles.name, { color: c.text }]}>
              {user?.firstName} {user?.lastName}
            </Text>
            <Text variant="bodySmall" style={{ color: c.textSecondary }} numberOfLines={1}>
              {user?.email}
            </Text>
            <Text variant="bodySmall" style={{ color: primary, fontWeight: '600', marginTop: 2 }}>
              {ROLE_LABELS[user?.role ?? ''] ?? user?.role}
              {church ? `  ·  ${church.name}` : ''}
            </Text>
          </View>
          <Icon source="chevron-right" size={22} color={c.textSecondary} />
        </TouchableOpacity>

        {/* Menu */}
        <View style={styles.section}>
          {menuItems.map((item) => (
            <ListRow
              key={item.label}
              title={item.label}
              left={<Icon source={item.icon} size={22} color={c.textSecondary} />}
              onPress={item.onPress}
            />
          ))}
        </View>

        <View style={styles.section}>
          <ListRow
            title="Sign Out"
            showDivider={false}
            destructive
            onPress={handleLogout}
            left={<Icon source="logout" size={22} color="#DC2626" />}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  profile: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingHorizontal: 16, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  profileInfo: { flex: 1 },
  name: { fontWeight: '700' },
  section: { marginTop: 20 },
});

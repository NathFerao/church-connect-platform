import React, { useCallback, useEffect, useState } from 'react';
import {
  View, StyleSheet, FlatList, RefreshControl, Alert, TouchableOpacity,
  KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Text, Avatar, Button, Portal, Modal, TextInput, SegmentedButtons, ActivityIndicator, Icon,
} from 'react-native-paper';
import api from '../services/api';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuthStore } from '../stores/auth.store';
import { usePaginatedList } from '../hooks/usePaginatedList';
import ListFooterSpinner from '../components/ListFooterSpinner';

interface Member {
  id: string; email: string; firstName: string; lastName: string;
  role: string; isActive: boolean; createdAt?: string;
}

/** Roles a church admin can give (same list as the web Manage Members page). */
const ROLES = ['MEMBER', 'LEADER', 'PASTOR', 'CHURCH_ADMIN'] as const;
type AssignableRole = typeof ROLES[number];

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin', CHURCH_ADMIN: 'Church Admin',
  PASTOR: 'Pastor', LEADER: 'Leader', MEMBER: 'Member',
};

const ROLE_COLORS: Record<string, string> = {
  SUPER_ADMIN: '#DC2626', CHURCH_ADMIN: '#7C3AED',
  PASTOR: '#2563EB', LEADER: '#059669', MEMBER: '#6B7280',
};

const ROLE_BUTTONS = [
  { value: 'MEMBER', label: 'Member' }, { value: 'LEADER', label: 'Leader' },
  { value: 'PASTOR', label: 'Pastor' }, { value: 'CHURCH_ADMIN', label: 'Admin' },
];

/** Roles allowed to manage members (the backend also enforces this). */
export const MANAGE_MEMBERS_ROLES = ['CHURCH_ADMIN', 'SUPER_ADMIN'];

/** Backend maximum for `limit`. A church with more admins than this is not expected. */
const ADMIN_COUNT_LIMIT = 200;

const EMPTY_FORM = { firstName: '', lastName: '', email: '', password: '', role: 'MEMBER' as AssignableRole };

function generatePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
  let pass = '';
  for (let i = 0; i < 12; i++) pass += chars.charAt(Math.floor(Math.random() * chars.length));
  return pass;
}

const errorText = (error: any, fallback: string) => error?.response?.data?.error || fallback;

export default function ManageMembersScreen() {
  const { isDark, c, primary } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const isAdmin = MANAGE_MEMBERS_ROLES.includes(user?.role ?? '');

  const list = usePaginatedList<Member>({ path: '/users/church-members' });
  const { items: members, setItems: setMembers, refreshing } = list;

  // The paged list may not include every admin, so the last-active-admin rule
  // counts admins from their own query. null = not known yet.
  const [activeAdminCount, setActiveAdminCount] = useState<number | null>(null);

  const [createVisible, setCreateVisible] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [creating, setCreating] = useState(false);

  const [assignVisible, setAssignVisible] = useState(false);
  const [assignEmail, setAssignEmail] = useState('');
  const [assignRole, setAssignRole] = useState<AssignableRole>('MEMBER');
  const [assigning, setAssigning] = useState(false);

  const [roleTarget, setRoleTarget] = useState<Member | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchActiveAdminCount = useCallback(async () => {
    try {
      const { data } = await api.get(`/users/church-members?role=CHURCH_ADMIN&limit=${ADMIN_COUNT_LIMIT}`);
      const admins: Member[] = data.data?.data ?? [];
      setActiveAdminCount(admins.filter((m) => m.role === 'CHURCH_ADMIN' && m.isActive).length);
    } catch {
      // Unknown count: assume no other active admin, which only locks more rows.
      // The server enforces the rule anyway.
      setActiveAdminCount(0);
    }
  }, []);

  useEffect(() => { fetchActiveAdminCount(); }, [fetchActiveAdminCount]);

  const reloadAll = async () => { await Promise.all([list.reload(), fetchActiveAdminCount()]); };
  const refreshAll = async () => { await Promise.all([list.refresh(), fetchActiveAdminCount()]); };

  /** Applies a successful role/status change to the loaded row and the admin count. */
  const applyMemberChange = (id: string, change: Partial<Pick<Member, 'role' | 'isActive'>>) => {
    const before = members.find((m) => m.id === id);
    if (before) {
      const after = { ...before, ...change };
      const wasActiveAdmin = before.role === 'CHURCH_ADMIN' && before.isActive;
      const isActiveAdmin = after.role === 'CHURCH_ADMIN' && after.isActive;
      if (wasActiveAdmin !== isActiveAdmin) {
        setActiveAdminCount((n) => Math.max(0, (n ?? 0) + (isActiveAdmin ? 1 : -1)));
      }
    }
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, ...change } : m)));
  };

  const isLastActiveAdmin = (m: Member) =>
    m.role === 'CHURCH_ADMIN' && m.isActive && (activeAdminCount ?? 0) <= 1;

  // ── Role ──────────────────────────────────────────────────────────────────

  const handleRoleChange = async (member: Member, role: AssignableRole) => {
    setRoleTarget(null);
    if (role === member.role) return;
    setBusyId(member.id);
    try {
      await api.patch(`/users/${member.id}/role`, { role });
      applyMemberChange(member.id, { role });
    } catch (error: any) {
      Alert.alert('Error', errorText(error, 'Failed to update role'));
    } finally { setBusyId(null); }
  };

  // ── Status ────────────────────────────────────────────────────────────────

  const setStatus = async (member: Member, isActive: boolean) => {
    setBusyId(member.id);
    try {
      await api.patch(`/users/${member.id}/status`, { isActive });
      applyMemberChange(member.id, { isActive });
    } catch (error: any) {
      Alert.alert('Error', errorText(error, 'Failed to update status'));
    } finally { setBusyId(null); }
  };

  const toggleStatus = (member: Member) => {
    if (!member.isActive) { setStatus(member, true); return; }
    // Deactivating locks the person out, so confirm it (activating does not need it)
    Alert.alert('Deactivate Member', `${member.firstName} ${member.lastName} will no longer be able to sign in.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Deactivate', style: 'destructive', onPress: () => setStatus(member, false) },
    ]);
  };

  // ── Create ────────────────────────────────────────────────────────────────

  const openCreate = () => { setForm(EMPTY_FORM); setShowPassword(false); setCreateVisible(true); };

  const handleCreate = async () => {
    if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim()) {
      Alert.alert('Error', 'Please fill in first name, last name and email'); return;
    }
    if (form.password.length < 8) { Alert.alert('Error', 'Password must be at least 8 characters'); return; }
    setCreating(true);
    try {
      await api.post('/users/create-member', {
        ...form,
        firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(),
      });
      setCreateVisible(false);
      Alert.alert('Member created', 'Share the email and password with them. They can change the password in Settings.');
      await reloadAll();
    } catch (error: any) {
      Alert.alert('Error', errorText(error, 'Failed to create member'));
    } finally { setCreating(false); }
  };

  // ── Assign existing ───────────────────────────────────────────────────────

  const openAssign = () => { setAssignEmail(''); setAssignRole('MEMBER'); setAssignVisible(true); };

  const handleAssign = async () => {
    if (!assignEmail.trim()) { Alert.alert('Error', 'Please enter an email address'); return; }
    setAssigning(true);
    try {
      // Email is sent as typed (trimmed only): normalising it broke lookups of Gmail addresses
      await api.post('/users/assign-to-church', { email: assignEmail.trim(), role: assignRole });
      setAssignVisible(false);
      Alert.alert('Done', 'User assigned to church successfully');
      await reloadAll();
    } catch (error: any) {
      Alert.alert('Error', errorText(error, 'Failed to assign user'));
    } finally { setAssigning(false); }
  };

  // ── Render ────────────────────────────────────────────────────────────────

  if (!isAdmin) {
    return (
      <SafeAreaView style={[styles.container, styles.centered, { backgroundColor: c.background }]} edges={['bottom']}>
        <Text style={{ color: c.textSecondary }}>Only church admins can manage members.</Text>
      </SafeAreaView>
    );
  }

  if (list.loading || activeAdminCount === null) {
    return (
      <SafeAreaView style={[styles.container, styles.centered, { backgroundColor: c.background }]} edges={['bottom']}>
        <ActivityIndicator size="large" color={primary} />
      </SafeAreaView>
    );
  }

  const borderColor = isDark ? '#374151' : '#E5E7EB';

  const renderMember = ({ item }: { item: Member }) => {
    const locked = isLastActiveAdmin(item);
    const busy = busyId === item.id;
    const roleColor = ROLE_COLORS[item.role] ?? '#6B7280';
    return (
      <View style={[styles.row, { backgroundColor: c.surface, borderColor }]}>
        <Avatar.Text size={40} label={`${item.firstName?.[0] ?? ''}${item.lastName?.[0] ?? ''}`.toUpperCase()}
          style={{ backgroundColor: roleColor }} labelStyle={styles.avatarLabel} />
        <View style={styles.info}>
          <Text variant="titleSmall" style={[styles.name, { color: c.text }]} numberOfLines={1}>
            {item.firstName} {item.lastName}
          </Text>
          <Text variant="bodySmall" style={{ color: c.textSecondary }} numberOfLines={1}>{item.email}</Text>
          <View style={styles.controls}>
            <TouchableOpacity
              testID={`role-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={`Change role for ${item.firstName} ${item.lastName}`}
              accessibilityState={{ disabled: locked || busy }}
              disabled={locked || busy}
              onPress={() => setRoleTarget(item)}
              style={[styles.pill, { backgroundColor: `${roleColor}20` }, (locked || busy) && styles.disabled]}>
              <Text style={[styles.pillText, { color: roleColor }]}>{ROLE_LABELS[item.role] ?? item.role}</Text>
              <Icon source="chevron-down" size={14} color={roleColor} />
            </TouchableOpacity>
            <TouchableOpacity
              testID={`status-${item.id}`}
              accessibilityRole="button"
              accessibilityState={{ disabled: locked || busy }}
              disabled={locked || busy}
              onPress={() => toggleStatus(item)}
              style={[styles.pill, { backgroundColor: item.isActive ? '#DCFCE7' : '#FEE2E2' },
                (locked || busy) && styles.disabled]}>
              <Text style={[styles.pillText, { color: item.isActive ? '#15803D' : '#B91C1C' }]}>
                {item.isActive ? 'Active' : 'Inactive'}
              </Text>
            </TouchableOpacity>
            {busy && <ActivityIndicator size={14} color={primary} />}
          </View>
          {locked && (
            <Text variant="bodySmall" style={[styles.lockNote, { color: c.textSecondary }]}>
              The church's only active admin
            </Text>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['bottom']}>
      <FlatList
        data={members}
        keyExtractor={(m) => m.id}
        renderItem={renderMember}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} />}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={<ListFooterSpinner visible={list.loadingMore} />}
        ListHeaderComponent={
          <View>
            <Text variant="bodySmall" style={{ color: c.textSecondary, marginBottom: 12 }}>
              Create accounts, add people who already registered, and change roles or access.
            </Text>
            <View style={styles.actions}>
              <Button mode="contained" icon="account-plus" onPress={openCreate}
                style={[styles.actionBtn, { backgroundColor: primary }]} compact>
                Create Member
              </Button>
              <Button mode="outlined" icon="email-plus" onPress={openAssign} style={styles.actionBtn} compact>
                Assign Existing
              </Button>
            </View>
            <Text variant="bodySmall" style={{ color: c.textSecondary, marginBottom: 8 }}>
              {list.total} member{list.total !== 1 ? 's' : ''}
            </Text>
          </View>
        }
        ListEmptyComponent={<Text style={[styles.empty, { color: c.textSecondary }]}>No members yet</Text>}
      />

      <Portal>
        {/* ── Change role ── */}
        <Modal visible={!!roleTarget} onDismiss={() => setRoleTarget(null)}
          contentContainerStyle={[styles.modal, { backgroundColor: c.surface }]}>
          <Text variant="titleMedium" style={[styles.modalTitle, { color: c.text }]}>
            Role for {roleTarget?.firstName} {roleTarget?.lastName}
          </Text>
          {ROLES.map((role) => {
            const current = roleTarget?.role === role;
            return (
              <TouchableOpacity key={role} testID={`role-option-${role}`} style={[styles.roleOption, { borderColor }]}
                onPress={() => roleTarget && handleRoleChange(roleTarget, role)}>
                <Text style={{ color: current ? primary : c.text, fontWeight: current ? '700' : '400', flex: 1 }}>
                  {ROLE_LABELS[role]}
                </Text>
                {current && <Icon source="check" size={18} color={primary} />}
              </TouchableOpacity>
            );
          })}
          <Button onPress={() => setRoleTarget(null)} style={{ marginTop: 8 }}>Cancel</Button>
        </Modal>

        {/* ── Create member ── */}
        <Modal visible={createVisible} onDismiss={() => setCreateVisible(false)}
          contentContainerStyle={[styles.modal, { backgroundColor: c.surface }]}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text variant="titleLarge" style={[styles.modalTitle, { color: c.text }]}>Create Member Account</Text>
              <TextInput label="First Name *" value={form.firstName} mode="outlined" style={styles.input}
                onChangeText={(v) => setForm((f) => ({ ...f, firstName: v }))} />
              <TextInput label="Last Name *" value={form.lastName} mode="outlined" style={styles.input}
                onChangeText={(v) => setForm((f) => ({ ...f, lastName: v }))} />
              <TextInput label="Email *" value={form.email} mode="outlined" style={styles.input}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
                onChangeText={(v) => setForm((f) => ({ ...f, email: v }))} />
              <Text variant="labelMedium" style={[styles.fieldLabel, { color: c.textSecondary }]}>Role</Text>
              <SegmentedButtons value={form.role} buttons={ROLE_BUTTONS} style={styles.input}
                onValueChange={(v) => setForm((f) => ({ ...f, role: v as AssignableRole }))} />
              <TextInput label="Password *" value={form.password} mode="outlined" style={styles.input}
                secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false}
                onChangeText={(v) => setForm((f) => ({ ...f, password: v }))}
                right={<TextInput.Icon icon={showPassword ? 'eye-off' : 'eye'}
                  onPress={() => setShowPassword((s) => !s)} />} />
              <Button compact mode="text" icon="key-variant" style={styles.generateBtn}
                onPress={() => { setForm((f) => ({ ...f, password: generatePassword() })); setShowPassword(true); }}>
                Generate Strong Password
              </Button>
              <Text variant="bodySmall" style={{ color: c.textSecondary, marginBottom: 12 }}>
                Minimum 8 characters. Share these credentials with the member.
              </Text>
              <View style={styles.modalActions}>
                <Button mode="outlined" onPress={() => setCreateVisible(false)} style={styles.flex} disabled={creating}>
                  Cancel
                </Button>
                <Button mode="contained" onPress={handleCreate} style={styles.flex} loading={creating} disabled={creating}>
                  Create
                </Button>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>

        {/* ── Assign existing user ── */}
        <Modal visible={assignVisible} onDismiss={() => setAssignVisible(false)}
          contentContainerStyle={[styles.modal, { backgroundColor: c.surface }]}>
          <Text variant="titleLarge" style={[styles.modalTitle, { color: c.text }]}>Assign Existing User</Text>
          <Text variant="bodySmall" style={{ color: c.textSecondary, marginBottom: 12 }}>
            If someone has already registered but isn't in a church yet, enter their email to add them.
          </Text>
          <TextInput label="Email Address *" value={assignEmail} onChangeText={setAssignEmail} mode="outlined"
            style={styles.input} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
          <Text variant="labelMedium" style={[styles.fieldLabel, { color: c.textSecondary }]}>Role</Text>
          <SegmentedButtons value={assignRole} buttons={ROLE_BUTTONS} style={styles.input}
            onValueChange={(v) => setAssignRole(v as AssignableRole)} />
          <View style={styles.modalActions}>
            <Button mode="outlined" onPress={() => setAssignVisible(false)} style={styles.flex} disabled={assigning}>
              Cancel
            </Button>
            <Button mode="contained" onPress={handleAssign} style={styles.flex} loading={assigning} disabled={assigning}>
              Assign
            </Button>
          </View>
        </Modal>
      </Portal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  list: { padding: 16, paddingBottom: 32 },
  actions: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  actionBtn: { flex: 1 },
  row: { flexDirection: 'row', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 10 },
  avatarLabel: { fontSize: 14, fontWeight: '700' },
  info: { flex: 1 },
  name: { fontWeight: '600' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  lockNote: { marginTop: 4, fontStyle: 'italic' },
  empty: { textAlign: 'center', marginTop: 48 },
  modal: { margin: 20, borderRadius: 16, padding: 24, maxHeight: '90%' },
  modalTitle: { fontWeight: 'bold', marginBottom: 16 },
  roleOption: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1 },
  input: { marginBottom: 12 },
  fieldLabel: { marginBottom: 6 },
  generateBtn: { alignSelf: 'flex-start', marginTop: -6 },
  modalActions: { flexDirection: 'row', gap: 12, marginTop: 8 },
  flex: { flex: 1 },
});

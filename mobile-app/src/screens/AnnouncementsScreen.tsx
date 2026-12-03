import React, { useState } from 'react';
import {
  View, StyleSheet, FlatList, RefreshControl, Alert,
  KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, FAB, Portal, Modal, TextInput, Button, SegmentedButtons } from 'react-native-paper';
import api from '../services/api';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuthStore } from '../stores/auth.store';
import { usePaginatedList } from '../hooks/usePaginatedList';
import ListFooterSpinner from '../components/ListFooterSpinner';
import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import FeedPost from '../components/FeedPost';
import { format } from 'date-fns';

interface Announcement {
  id: string; title: string; content: string;
  priority: string; createdAt: string;
  author: { firstName: string; lastName: string };
  /** null for an app-wide announcement (posted by a super admin to every church) */
  churchId?: string | null;
}

type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

const PRIORITY_OPTIONS: { label: string; value: Priority }[] = [
  { label: 'Low', value: 'LOW' }, { label: 'Medium', value: 'MEDIUM' },
  { label: 'High', value: 'HIGH' }, { label: 'Urgent', value: 'URGENT' },
];

// A SUPER_ADMIN's announcement is app-wide (the backend files it under no church)
const CREATOR_ROLES = ['SUPER_ADMIN', 'CHURCH_ADMIN', 'PASTOR', 'LEADER'];

export default function AnnouncementsScreen() {
  const { c, primary } = useAppTheme();
  const { user } = useAuthStore();
  const canCreate = CREATOR_ROLES.includes(user?.role ?? '');
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const list = usePaginatedList<Announcement>({ path: '/announcements' });
  const { items: announcements, loading, refreshing } = list;
  const [modalVisible, setModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState<Priority>('MEDIUM');
  const [submitting, setSubmitting] = useState(false);

  const openModal = () => { setTitle(''); setContent(''); setPriority('MEDIUM'); setModalVisible(true); };

  const handleSubmit = async () => {
    if (!title.trim() || !content.trim()) { Alert.alert('Error', 'Please fill in the title and content'); return; }
    setSubmitting(true);
    try {
      await api.post('/announcements', { title: title.trim(), content: content.trim(), priority, isPublished: true });
      setModalVisible(false);
      await list.reload(); // new announcements sort to the top of page 1
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || 'Could not post announcement');
    } finally { setSubmitting(false); }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['top']}>
      <FlatList
        data={announcements}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={list.refresh} />}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={<ListFooterSpinner visible={list.loadingMore} />}
        ListHeaderComponent={<ScreenHeader title="Announcements" />}
        renderItem={({ item }) => (
          <FeedPost
            authorName={`${item.author.firstName} ${item.author.lastName}`}
            meta={format(new Date(item.createdAt), 'MMM d, yyyy')}
            title={item.title}
            body={item.content}
            footer={
              <View style={styles.footer}>
                <Text variant="labelSmall" style={{ color: c.textSecondary, letterSpacing: 0.5 }}>{item.priority}</Text>
                {item.churchId === null && (
                  <Text variant="labelSmall" style={{ color: primary, fontWeight: '600' }}>All churches</Text>
                )}
              </View>
            }
          />
        )}
        ListEmptyComponent={!loading ? <EmptyState icon="bullhorn-outline" message="No announcements yet" /> : null}
      />

      {canCreate && <FAB icon="plus" style={[styles.fab, { backgroundColor: primary }]} onPress={openModal} />}

      <Portal>
        <Modal visible={modalVisible} onDismiss={() => setModalVisible(false)}
          contentContainerStyle={[styles.modal, { backgroundColor: c.background }]}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text variant="titleLarge" style={[styles.modalTitle, { color: c.text }]}>New Announcement</Text>
              {isSuperAdmin && (
                <Text variant="bodySmall" style={[styles.fieldLabel, { color: c.textSecondary }]}>
                  This announcement goes to every church on the platform.
                </Text>
              )}
              <TextInput label="Title" value={title} onChangeText={setTitle} style={styles.input} mode="outlined" />
              <TextInput label="Content" value={content} onChangeText={setContent}
                style={styles.input} mode="outlined" multiline numberOfLines={5} />
              <Text variant="labelMedium" style={[styles.fieldLabel, { color: c.textSecondary }]}>Priority</Text>
              <SegmentedButtons value={priority} onValueChange={(v) => setPriority(v as Priority)}
                buttons={PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                style={styles.segmented} />
              <View style={styles.modalActions}>
                <Button mode="outlined" onPress={() => setModalVisible(false)} style={styles.modalBtn} disabled={submitting}>Cancel</Button>
                <Button mode="contained" onPress={handleSubmit} style={styles.modalBtn}
                  loading={submitting} disabled={submitting || !title.trim() || !content.trim()}>Post</Button>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>
      </Portal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { paddingBottom: 96 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fab: { position: 'absolute', bottom: 24, right: 20 },
  modal: { margin: 20, borderRadius: 16, padding: 24, maxHeight: '90%' },
  modalTitle: { fontWeight: '700', marginBottom: 20 },
  input: { marginBottom: 16 },
  fieldLabel: { marginBottom: 10 },
  segmented: { marginBottom: 20 },
  modalActions: { flexDirection: 'row', gap: 12 },
  modalBtn: { flex: 1 },
});

import React, { useState } from 'react';
import {
  View, StyleSheet, FlatList, RefreshControl, Alert,
  KeyboardAvoidingView, Platform, ScrollView, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, IconButton, FAB, Portal, Modal, TextInput, Button, SegmentedButtons } from 'react-native-paper';
import api from '../services/api';
import { useAppTheme } from '../hooks/useAppTheme';
import { usePaginatedList } from '../hooks/usePaginatedList';
import ListFooterSpinner from '../components/ListFooterSpinner';
import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import FeedPost from '../components/FeedPost';
import { format } from 'date-fns';

interface PrayerRequest {
  id: string; title: string; description: string;
  category: string; status: string; createdAt: string;
  isAnonymous?: boolean;
  // null for anonymous requests made by someone else
  requester: { firstName: string; lastName: string } | null;
  _count: { prayers: number };
  // Whether the current user has prayed for this request (set by the backend)
  hasPrayed?: boolean;
}

type Category = 'HEALING' | 'FAMILY' | 'FINANCES' | 'GUIDANCE' | 'THANKSGIVING' | 'OTHER';

const CATEGORY_OPTIONS = [
  { value: 'HEALING', label: 'Healing' }, { value: 'FAMILY', label: 'Family' },
  { value: 'FINANCES', label: 'Finances' }, { value: 'GUIDANCE', label: 'Guidance' },
  { value: 'THANKSGIVING', label: 'Thanks' }, { value: 'OTHER', label: 'Other' },
];

export default function PrayersScreen() {
  const { c, primary } = useAppTheme();
  const list = usePaginatedList<PrayerRequest>({ path: '/prayers' });
  const { items: prayers, setItems: setPrayers, loading, refreshing } = list;
  const [modalVisible, setModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Category>('OTHER');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const openModal = () => {
    setTitle(''); setDescription(''); setCategory('OTHER'); setIsAnonymous(false); setModalVisible(true);
  };

  const handleSubmit = async () => {
    if (!title.trim() || !description.trim()) { Alert.alert('Error', 'Please fill in the title and description'); return; }
    setSubmitting(true);
    try {
      await api.post('/prayers', {
        title: title.trim(), description: description.trim(), category,
        // Sent only when set; the backend defaults isAnonymous to false
        ...(isAnonymous && { isAnonymous: true }),
      });
      setModalVisible(false);
      await list.reload(); // new requests sort to the top of page 1
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || 'Could not submit prayer request');
    } finally { setSubmitting(false); }
  };

  const togglePray = async (prayer: PrayerRequest) => {
    const { id } = prayer;
    const hasPrayed = prayer.hasPrayed === true;
    try {
      if (hasPrayed) {
        await api.delete(`/prayers/${id}/pray`);
      } else {
        await api.post(`/prayers/${id}/pray`);
      }
      setPrayers((prev) => prev.map((p) => (p.id !== id ? p : {
        ...p,
        hasPrayed: !hasPrayed,
        _count: { ...p._count, prayers: Math.max(0, (p._count?.prayers ?? 0) + (hasPrayed ? -1 : 1)) },
      })));
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || 'Failed to update prayer');
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['top']}>
      <FlatList
        data={prayers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={list.refresh} />}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={<ListFooterSpinner visible={list.loadingMore} />}
        ListHeaderComponent={<ScreenHeader title="Prayer Requests" />}
        renderItem={({ item }) => {
          const prayed = item.hasPrayed === true;
          const author = item.isAnonymous || !item.requester
            ? 'Anonymous'
            : `${item.requester.firstName} ${item.requester.lastName}`;
          return (
            <FeedPost
              testID="card"
              authorName={author}
              meta={format(new Date(item.createdAt), 'MMM d')}
              title={item.title}
              body={item.description}
              footer={
                <View style={styles.footer}>
                  <View style={styles.prayRow}>
                    <IconButton icon={prayed ? 'heart' : 'heart-outline'}
                      iconColor={prayed ? primary : c.textSecondary}
                      size={20} onPress={() => togglePray(item)} style={styles.prayIcon} />
                    <Text variant="bodyMedium" style={{ color: c.textSecondary }}>{item._count.prayers}</Text>
                  </View>
                  <Text variant="labelSmall" style={{ color: c.textSecondary, letterSpacing: 0.5 }}>{item.category}</Text>
                </View>
              }
            />
          );
        }}
        ListEmptyComponent={!loading ? <EmptyState icon="hands-pray" message="No prayer requests yet" /> : null}
      />

      <FAB icon="plus" style={[styles.fab, { backgroundColor: primary }]} onPress={openModal} />

      <Portal>
        <Modal visible={modalVisible} onDismiss={() => setModalVisible(false)}
          contentContainerStyle={[styles.modal, { backgroundColor: c.background }]}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text variant="titleLarge" style={[styles.modalTitle, { color: c.text }]}>Submit Prayer Request</Text>
              <TextInput label="Title" value={title} onChangeText={setTitle} style={styles.input} mode="outlined" />
              <TextInput label="Description" value={description} onChangeText={setDescription}
                style={styles.input} mode="outlined" multiline numberOfLines={4} />
              <Text variant="labelMedium" style={[styles.fieldLabel, { color: c.textSecondary }]}>Category</Text>
              <SegmentedButtons value={category} onValueChange={(v) => setCategory(v as Category)}
                buttons={CATEGORY_OPTIONS.slice(0, 3).map((o) => ({ value: o.value, label: o.label }))}
                style={styles.segmented} />
              <SegmentedButtons value={category} onValueChange={(v) => setCategory(v as Category)}
                buttons={CATEGORY_OPTIONS.slice(3).map((o) => ({ value: o.value, label: o.label }))}
                style={styles.segmented} />
              <View style={styles.toggleRow}>
                <Text variant="bodyMedium" style={{ color: c.text, flex: 1 }}>Post anonymously</Text>
                <Switch value={isAnonymous} onValueChange={setIsAnonymous}
                  trackColor={{ true: primary }} testID="anonymous-switch" />
              </View>
              <View style={styles.modalActions}>
                <Button mode="outlined" onPress={() => setModalVisible(false)} style={styles.modalBtn} disabled={submitting}>Cancel</Button>
                <Button mode="contained" onPress={handleSubmit} style={styles.modalBtn}
                  loading={submitting} disabled={submitting || !title.trim() || !description.trim()}>Submit</Button>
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
  prayRow: { flexDirection: 'row', alignItems: 'center' },
  prayIcon: { margin: 0 },
  fab: { position: 'absolute', bottom: 24, right: 20 },
  modal: { margin: 20, borderRadius: 16, padding: 24, maxHeight: '90%' },
  modalTitle: { fontWeight: '700', marginBottom: 20 },
  input: { marginBottom: 16 },
  fieldLabel: { marginBottom: 8 },
  segmented: { marginBottom: 8 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 16 },
  modalBtn: { flex: 1 },
});

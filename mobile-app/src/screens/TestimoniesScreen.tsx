import React, { useState } from 'react';
import {
  View, StyleSheet, FlatList, RefreshControl, Alert,
  KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, Text, Chip, FAB, Portal, Modal, TextInput, Button, SegmentedButtons, Icon } from 'react-native-paper';
import { format } from 'date-fns';
import api from '../services/api';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuthStore } from '../stores/auth.store';
import { usePaginatedList } from '../hooks/usePaginatedList';
import ListFooterSpinner from '../components/ListFooterSpinner';

interface Testimony {
  id: string; title: string; content: string; category: string;
  isApproved: boolean; isPublished?: boolean; isFeatured?: boolean; createdAt: string;
  authorId?: string;
  author: { id?: string; firstName: string; lastName: string };
}

type Category = 'SALVATION' | 'HEALING' | 'PROVISION' | 'RELATIONSHIPS' | 'OTHER';

const CATEGORY_COLORS: Record<Category, string> = {
  SALVATION: '#8B5CF6', HEALING: '#10B981', PROVISION: '#F59E0B',
  RELATIONSHIPS: '#EC4899', OTHER: '#6B7280',
};

const CATEGORY_OPTIONS = [
  { value: 'SALVATION', label: 'Salvation' }, { value: 'HEALING', label: 'Healing' },
  { value: 'PROVISION', label: 'Provision' }, { value: 'RELATIONSHIPS', label: 'Relationships' },
  { value: 'OTHER', label: 'Other' },
];

export default function TestimoniesScreen() {
  const { c, primary } = useAppTheme();
  const list = usePaginatedList<Testimony>({ path: '/testimonies' });
  const { items: testimonies, setItems: setTestimonies, loading, refreshing } = list;
  const [modalVisible, setModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<Category>('OTHER');
  const [submitting, setSubmitting] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const { user } = useAuthStore();

  const openModal = () => { setTitle(''); setContent(''); setCategory('OTHER'); setModalVisible(true); };

  const handleSubmit = async () => {
    if (!title.trim() || !content.trim()) return;
    setSubmitting(true);
    try {
      await api.post('/testimonies', { title: title.trim(), content: content.trim(), category, isPublished: true });
      setModalVisible(false);
      await list.reload(); // new testimonies sort to the top of page 1
    } catch (error: any) {
      // Keep the modal open so the user can retry
      Alert.alert('Error', error?.response?.data?.error || 'Could not share testimony');
    } finally { setSubmitting(false); }
  };

  const handlePublish = async (id: string) => {
    setPublishingId(id);
    try {
      await api.put(`/testimonies/${id}`, { isPublished: true });
      // Update in place so the user keeps their scroll position and any later pages.
      setTestimonies((prev) => prev.map((t) => (t.id === id ? { ...t, isPublished: true } : t)));
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || 'Could not publish testimony');
    } finally { setPublishingId(null); }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['top']}>
      <FlatList
        data={testimonies}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={list.refresh} />}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={<ListFooterSpinner visible={list.loadingMore} />}
        ListHeaderComponent={
          <Text variant="headlineSmall" style={[styles.heading, { color: c.text }]}>Testimonies</Text>
        }
        renderItem={({ item }) => (
          <Card style={[styles.card, { backgroundColor: c.surface }]}>
            <Card.Content>
              <View style={styles.cardHeader}>
                <Text variant="titleMedium" style={[styles.cardTitle, { color: c.text }]} numberOfLines={2}>
                  {item.title}
                </Text>
                {item.isFeatured && (
                  <View accessibilityLabel="Featured" testID={`featured-${item.id}`} style={styles.featured}>
                    <Icon source="star" size={18} color="#EAB308" />
                  </View>
                )}
                <Chip compact textStyle={{ color: 'white', fontSize: 10 }}
                  style={{ backgroundColor: CATEGORY_COLORS[item.category as Category] ?? '#6B7280' }}>
                  {item.category}
                </Chip>
              </View>
              <Text variant="bodyMedium" style={[styles.excerpt, { color: c.textSecondary }]} numberOfLines={3}>
                {item.content}
              </Text>
              <Text variant="bodySmall" style={{ color: c.textSecondary, fontSize: 12 }}>
                {item.author.firstName} {item.author.lastName} • {format(new Date(item.createdAt), 'MMM d, yyyy')}
              </Text>
              {item.isPublished === false && (item.authorId ?? item.author.id) === user?.id && (
                <View style={styles.draftRow}>
                  <Text variant="bodySmall" style={{ color: c.textSecondary }}>Only you can see this draft</Text>
                  <Button mode="outlined" compact icon="send" textColor={primary}
                    onPress={() => handlePublish(item.id)}
                    loading={publishingId === item.id} disabled={publishingId === item.id}>
                    Publish
                  </Button>
                </View>
              )}
            </Card.Content>
          </Card>
        )}
        ListEmptyComponent={!loading ? (
          <Text style={[styles.empty, { color: c.textSecondary }]}>No testimonies yet. Be the first to share!</Text>
        ) : null}
      />

      <FAB icon="plus" style={[styles.fab, { backgroundColor: primary }]} onPress={openModal} />

      <Portal>
        <Modal visible={modalVisible} onDismiss={() => setModalVisible(false)}
          contentContainerStyle={[styles.modal, { backgroundColor: c.surface }]}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text variant="titleLarge" style={[styles.modalTitle, { color: c.text }]}>Share Your Testimony</Text>
              <TextInput label="Title" value={title} onChangeText={setTitle} style={styles.input} mode="outlined" />
              <TextInput label="Your testimony" value={content} onChangeText={setContent}
                style={styles.input} mode="outlined" multiline numberOfLines={6} />
              <Text variant="labelMedium" style={[styles.categoryLabel, { color: c.textSecondary }]}>Category</Text>
              <SegmentedButtons value={category} onValueChange={(v) => setCategory(v as Category)}
                buttons={CATEGORY_OPTIONS.slice(0, 3).map((o) => ({ value: o.value, label: o.label }))}
                style={styles.segmented} />
              <SegmentedButtons value={category} onValueChange={(v) => setCategory(v as Category)}
                buttons={CATEGORY_OPTIONS.slice(3).map((o) => ({ value: o.value, label: o.label }))}
                style={styles.segmented} />
              <View style={styles.modalActions}>
                <Button mode="outlined" onPress={() => setModalVisible(false)} style={styles.modalBtn} disabled={submitting}>Cancel</Button>
                <Button mode="contained" onPress={handleSubmit} style={styles.modalBtn}
                  loading={submitting} disabled={submitting || !title.trim() || !content.trim()}>Share</Button>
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
  list: { padding: 16, paddingBottom: 80 },
  heading: { fontWeight: 'bold', marginBottom: 16 },
  card: { marginBottom: 12 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8, gap: 8 },
  cardTitle: { flex: 1, fontWeight: 'bold' },
  featured: { paddingTop: 2 },
  excerpt: { marginBottom: 8, lineHeight: 20 },
  draftRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, gap: 8 },
  empty: { textAlign: 'center', marginTop: 48 },
  fab: { position: 'absolute', bottom: 24, right: 24 },
  modal: { margin: 20, borderRadius: 16, padding: 24, maxHeight: '90%' },
  modalTitle: { fontWeight: 'bold', marginBottom: 20 },
  input: { marginBottom: 16 },
  categoryLabel: { marginBottom: 8 },
  segmented: { marginBottom: 8 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 16 },
  modalBtn: { flex: 1 },
});
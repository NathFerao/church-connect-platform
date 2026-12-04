import React, { useState } from 'react';
import {
  View, StyleSheet, FlatList, RefreshControl,
  ScrollView, TouchableOpacity, Alert, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Text, FAB, Portal, Modal, TextInput,
  Button, Divider, ActivityIndicator, IconButton,
} from 'react-native-paper';
import DateTimePicker from '@react-native-community/datetimepicker';
import {
  format, startOfMonth, endOfMonth,
  eachDayOfInterval, getDay, isSameDay,
} from 'date-fns';
import api from '../services/api';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuthStore } from '../stores/auth.store';
import { usePaginatedList } from '../hooks/usePaginatedList';
import ListFooterSpinner from '../components/ListFooterSpinner';
import ScreenHeader from '../components/ScreenHeader';
import SectionHeader from '../components/SectionHeader';
import EmptyState from '../components/EmptyState';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Event {
  id: string; title: string; description: string; type: string;
  location: string | null; startTime: string; endTime: string;
  isAllDay: boolean; isPublic: boolean; maxCapacity: number | null;
  recurrenceGroupId: string | null;
  // Set by the backend for the current user
  isRegistered?: boolean;
  _count?: { registrations: number };
}

type EventType =
  | 'SERVICE' | 'PRAYER_MEETING' | 'BIBLE_STUDY' | 'YOUTH_EVENT'
  | 'CONFERENCE' | 'WORKSHOP' | 'OUTREACH' | 'SOCIAL' | 'OTHER';

type RecurrenceType = 'none' | 'weekly' | 'custom';

// ─── Constants ────────────────────────────────────────────────────────────────

const EVENT_TYPES: EventType[] = [
  'SERVICE', 'PRAYER_MEETING', 'BIBLE_STUDY', 'YOUTH_EVENT',
  'CONFERENCE', 'WORKSHOP', 'OUTREACH', 'SOCIAL', 'OTHER',
];

const TYPE_LABELS: Record<string, string> = {
  SERVICE: 'Service', PRAYER_MEETING: 'Prayer Meeting', BIBLE_STUDY: 'Bible Study',
  YOUTH_EVENT: 'Youth Event', CONFERENCE: 'Conference', WORKSHOP: 'Workshop',
  OUTREACH: 'Outreach', SOCIAL: 'Social', OTHER: 'Other',
};

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
// Matches the backend's authorize() on POST/PUT/DELETE /events. Super admins do not
// manage events (they post app-wide announcements instead).
const CREATOR_ROLES = ['CHURCH_ADMIN', 'PASTOR', 'LEADER'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getRegCount(event: Event): number {
  return event._count?.registrations ?? 0;
}

/** Sets the current user's registration on an event and adjusts the count to match. */
function withRegistration(event: Event, registered: boolean): Event {
  const delta = registered ? 1 : -1;
  return {
    ...event,
    isRegistered: registered,
    _count: { ...event._count, registrations: Math.max(0, getRegCount(event) + delta) },
  };
}

// Sort order the list is requested in; month grouping relies on it holding across pages.
const EVENT_LIST_PARAMS = { sortBy: 'startTime', sortOrder: 'asc' };
const logFetchError = (err: unknown) => console.error('fetchEvents error:', err);

function groupByMonth(events: Event[]) {
  const groups: { title: string; data: Event[] }[] = [];
  let currentMonth = '';
  events.forEach((event) => {
    const month = format(new Date(event.startTime), 'MMMM yyyy');
    if (month !== currentMonth) {
      currentMonth = month;
      groups.push({ title: month, data: [] });
    }
    groups[groups.length - 1].data.push(event);
  });
  return groups;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function EventsScreen() {
  const { user } = useAuthStore();
  const { c, primary } = useAppTheme();

  const userRole: string = user?.role ?? '';
  const canCreate = CREATOR_ROLES.includes(userRole);

  const list = usePaginatedList<Event>({ path: '/events', params: EVENT_LIST_PARAMS, onError: logFetchError });
  const { items: events, setItems: setEvents, loading, refreshing } = list;
  const [registeringId, setRegisteringId] = useState<string | null>(null);
  const [createVisible, setCreateVisible] = useState(false);
  // Set while the modal edits an existing event instead of creating one
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState<EventType>('SERVICE');
  const [location, setLocation] = useState('');
  const [startTime, setStartTime] = useState(new Date());
  const [endTime, setEndTime] = useState(new Date(Date.now() + 3600000));
  const [isAllDay, setIsAllDay] = useState(false);
  const [isPublic, setIsPublic] = useState(true);
  const [maxCapacity, setMaxCapacity] = useState('');
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>('none');
  const [weekDays, setWeekDays] = useState<number[]>([]);
  const [weeksCount, setWeeksCount] = useState('4');
  const [customDates, setCustomDates] = useState<Date[]>([]);
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [submitting, setSubmitting] = useState(false);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [showStartDate, setShowStartDate] = useState(false);
  const [showStartTime, setShowStartTime] = useState(false);
  const [showEndDate, setShowEndDate] = useState(false);
  const [showEndTime, setShowEndTime] = useState(false);

  // ── Fetch ─────────────────────────────────────────────────────────────────

  // Creating or deleting shifts every later page, so those reload from page 1.
  const fetchEvents = list.reload;

  // ── Registration (optimistic) ─────────────────────────────────────────────

  const isRegistered = (event: Event) => event.isRegistered === true;
  const isFull = (event: Event) =>
    event.maxCapacity !== null && getRegCount(event) >= event.maxCapacity;

  const handleRegister = async (event: Event) => {
    const wasRegistered = isRegistered(event);

    // Optimistically update UI immediately
    setEvents((prev) =>
      prev.map((e) => (e.id === event.id ? withRegistration(e, !wasRegistered) : e))
    );

    setRegisteringId(event.id);
    try {
      if (wasRegistered) {
        await api.delete(`/events/${event.id}/register`);
      } else {
        await api.post(`/events/${event.id}/register`);
      }
    } catch (error: any) {
      // Revert optimistic update on failure
      setEvents((prev) =>
        prev.map((e) => (e.id === event.id ? withRegistration(e, wasRegistered) : e))
      );
      Alert.alert('Error', error?.response?.data?.error || 'Action failed');
    } finally {
      setRegisteringId(null);
    }
  };

  // ── Delete ────────────────────────────────────────────────────────────────

  const handleDelete = (event: Event) => {
    const options: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete This Event', style: 'destructive',
        onPress: async () => {
          try { await api.delete(`/events/${event.id}`); await fetchEvents(); }
          catch { Alert.alert('Error', 'Could not delete event'); }
        },
      },
    ];
    if (event.recurrenceGroupId) {
      options.push({
        text: 'Delete Entire Series', style: 'destructive',
        onPress: async () => {
          try { await api.delete(`/events/series/${event.recurrenceGroupId}`); await fetchEvents(); }
          catch { Alert.alert('Error', 'Could not delete series'); }
        },
      });
    }
    Alert.alert('Delete Event', 'What would you like to delete?', options);
  };

  // ── Recurrence ────────────────────────────────────────────────────────────

  const toggleWeekDay = (day: number) =>
    setWeekDays((p) => p.includes(day) ? p.filter((d) => d !== day) : [...p, day]);

  const toggleCustomDate = (date: Date) =>
    setCustomDates((p) => {
      const exists = p.some((d) => isSameDay(d, date));
      return exists ? p.filter((d) => !isSameDay(d, date)) : [...p, date];
    });

  const calendarDays = eachDayOfInterval({
    start: startOfMonth(calendarMonth), end: endOfMonth(calendarMonth),
  });
  const calendarOffset = getDay(startOfMonth(calendarMonth));

  const computedEventCount = () => {
    if (recurrenceType === 'none') return 1;
    if (recurrenceType === 'weekly') return Math.max(1, weekDays.length * parseInt(weeksCount || '1', 10));
    return Math.max(1, customDates.length);
  };

  const resetForm = () => {
    setTitle(''); setDescription(''); setEventType('SERVICE'); setLocation('');
    setStartTime(new Date()); setEndTime(new Date(Date.now() + 3600000));
    setIsAllDay(false); setIsPublic(true); setMaxCapacity('');
    setRecurrenceType('none'); setWeekDays([]); setWeeksCount('4');
    setCustomDates([]); setCalendarMonth(new Date()); setShowTypePicker(false);
    setEditingEvent(null);
  };

  const closeModal = () => { setCreateVisible(false); setEditingEvent(null); };

  // ── Edit ──────────────────────────────────────────────────────────────────

  const openEdit = (event: Event) => {
    resetForm();
    setEditingEvent(event);
    setTitle(event.title); setDescription(event.description ?? '');
    setEventType((EVENT_TYPES as string[]).includes(event.type) ? (event.type as EventType) : 'OTHER');
    setLocation(event.location ?? '');
    setStartTime(new Date(event.startTime)); setEndTime(new Date(event.endTime));
    setIsAllDay(event.isAllDay); setIsPublic(event.isPublic);
    setMaxCapacity(event.maxCapacity != null ? String(event.maxCapacity) : '');
    setCreateVisible(true);
  };

  // ── Create / update ───────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!title.trim() || !description.trim()) {
      Alert.alert('Error', 'Title and description are required'); return;
    }
    if (endTime <= startTime) {
      Alert.alert('Error', 'End time must be after start time'); return;
    }
    const payload: Record<string, any> = {
      title: title.trim(), description: description.trim(), type: eventType,
      location: location.trim() || undefined,
      startTime: startTime.toISOString(), endTime: endTime.toISOString(),
      isAllDay, isPublic,
      maxCapacity: maxCapacity ? parseInt(maxCapacity, 10) : undefined,
    };
    if (editingEvent) {
      // An edit changes this one event only (as on web); recurrence applies to creation.
      // null clears an optional field that was set before.
      payload.location = location.trim() || null;
      payload.maxCapacity = maxCapacity ? parseInt(maxCapacity, 10) : null;
      setSubmitting(true);
      try {
        await api.put(`/events/${editingEvent.id}`, payload);
        closeModal();
        await fetchEvents();
      } catch (error: any) {
        Alert.alert('Error', error?.response?.data?.error || 'Could not update event');
      } finally {
        setSubmitting(false);
      }
      return;
    }
    if (recurrenceType === 'weekly' && weekDays.length > 0) {
      payload.recurrence = { type: 'weekly', weekDays, weeksCount: parseInt(weeksCount || '4', 10), customDates: [] };
    } else if (recurrenceType === 'custom' && customDates.length > 0) {
      payload.recurrence = { type: 'custom', weekDays: [], weeksCount: 0, customDates: customDates.map((d) => d.toISOString()) };
    }
    setSubmitting(true);
    try {
      await api.post('/events', payload);
      setCreateVisible(false);
      await fetchEvents();
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || 'Could not create event');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Render event row ──────────────────────────────────────────────────────

  const renderEvent = ({ item }: { item: Event }) => {
    const registered = isRegistered(item);
    const full = isFull(item);
    const busy = registeringId === item.id;
    const regCount = getRegCount(item);

    return (
      <TouchableOpacity testID="card" onLongPress={() => canCreate && handleDelete(item)} activeOpacity={0.85}
        style={[styles.row, { borderBottomColor: c.divider }]}>
        <View style={styles.dateBlock}>
          <Text style={[styles.dateMonth, { color: primary }]}>
            {format(new Date(item.startTime), 'MMM').toUpperCase()}
          </Text>
          <Text style={[styles.dateDay, { color: c.text }]}>
            {format(new Date(item.startTime), 'd')}
          </Text>
        </View>

        <View style={styles.details}>
          <Text variant="titleSmall" style={[styles.eventTitle, { color: c.text }]} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={styles.metaRow}>
            <Text variant="bodySmall" style={{ color: c.textSecondary }}>{TYPE_LABELS[item.type] ?? item.type}</Text>
            {item.recurrenceGroupId && (
              <Text variant="bodySmall" style={{ color: c.textSecondary }}>Recurring</Text>
            )}
          </View>
          <Text variant="bodySmall" style={{ color: c.textSecondary }}>
            {item.isAllDay
              ? 'All day'
              : `${format(new Date(item.startTime), 'h:mm a')} – ${format(new Date(item.endTime), 'h:mm a')}`}
          </Text>
          {item.location ? (
            <Text variant="bodySmall" style={{ color: c.textSecondary }}>{item.location}</Text>
          ) : null}
          {item.maxCapacity !== null && (
            <Text variant="bodySmall" style={{ color: full ? '#DC2626' : c.textSecondary, fontWeight: full ? '600' : '400' }}>
              {regCount}/{item.maxCapacity} spots{full ? ' · FULL' : ''}
            </Text>
          )}
        </View>

        <View style={styles.actions}>
          {canCreate && (
            <IconButton icon="pencil" size={18} iconColor={c.textSecondary}
              style={styles.editBtn} onPress={() => openEdit(item)}
              accessibilityLabel={`Edit ${item.title}`} testID={`edit-event-${item.id}`} />
          )}
          <Button
            mode={registered ? 'outlined' : 'contained'}
            compact
            onPress={() => handleRegister(item)}
            disabled={busy || (!registered && full)}
            loading={busy}
            style={styles.regButton}
            labelStyle={styles.regButtonLabel}
          >
            {full && !registered ? 'Full' : registered ? 'Leave' : 'Register'}
          </Button>
        </View>
      </TouchableOpacity>
    );
  };

  // ── Flat grouped data ─────────────────────────────────────────────────────

  // Pages arrive in startTime order; sorting the merged list again keeps one header per month
  // even if an event shifted between pages while loading.
  const sorted = [...events].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );
  const groups = groupByMonth(sorted);
  const flatData: (string | Event)[] = [];
  groups.forEach((g) => { flatData.push(g.title); g.data.forEach((e) => flatData.push(e)); });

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
        data={flatData}
        keyExtractor={(item) => (typeof item === 'string' ? `header-${item}` : item.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={list.refresh} />}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={<ListFooterSpinner visible={list.loadingMore} />}
        renderItem={({ item }) =>
          typeof item === 'string' ? (
            <SectionHeader title={item} />
          ) : (
            renderEvent({ item })
          )
        }
        ListHeaderComponent={<ScreenHeader title="Events" />}
        ListEmptyComponent={
          <EmptyState icon="calendar-blank-outline" message="No events found" />
        }
      />

      {canCreate && (
        <FAB icon="plus" style={[styles.fab, { backgroundColor: primary }]}
          onPress={() => { resetForm(); setCreateVisible(true); }} />
      )}

      {/* ─── Create Modal ─── */}
      <Portal>
        <Modal visible={createVisible} onDismiss={closeModal}
          contentContainerStyle={[styles.modal, { backgroundColor: c.background }]}>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text variant="titleLarge" style={[styles.modalTitle, { color: c.text }]}>
              {editingEvent ? 'Edit Event' : 'Create Event'}
            </Text>
            {editingEvent?.recurrenceGroupId ? (
              <Text variant="bodySmall" style={[styles.fieldLabel, { color: c.textSecondary }]}>
                This is part of a recurring series. Changes apply to this event only.
              </Text>
            ) : null}

            <TextInput label="Title *" value={title} onChangeText={setTitle} style={styles.input} mode="outlined" />
            <TextInput label="Description *" value={description} onChangeText={setDescription}
              style={styles.input} mode="outlined" multiline numberOfLines={3} />
            <TextInput label="Location" value={location} onChangeText={setLocation} style={styles.input} mode="outlined" />

            {/* Event type */}
            <Text variant="labelMedium" style={[styles.fieldLabel, { color: c.textSecondary }]}>Event Type</Text>
            <TouchableOpacity
              style={[styles.typeSelectorBtn, { borderColor: c.divider }]}
              onPress={() => setShowTypePicker((v) => !v)}>
              <Text style={{ color: c.text }}>{TYPE_LABELS[eventType]}</Text>
            </TouchableOpacity>
            {showTypePicker && (
              <View style={styles.typeGrid}>
                {EVENT_TYPES.map((t) => (
                  <TouchableOpacity key={t}
                    style={[styles.typeOption, { borderColor: c.divider }, eventType === t && { borderColor: primary }]}
                    onPress={() => { setEventType(t); setShowTypePicker(false); }}>
                    <Text style={[styles.typeOptionText, { color: eventType === t ? primary : c.text }]}>{TYPE_LABELS[t]}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Start */}
            <Text variant="labelMedium" style={[styles.fieldLabel, { color: c.textSecondary }]}>Start</Text>
            <View style={styles.dateRow}>
              <Button mode="outlined" compact onPress={() => setShowStartDate(true)} style={styles.dateBtn}>
                {format(startTime, 'MMM d, yyyy')}
              </Button>
              {!isAllDay && (
                <Button mode="outlined" compact onPress={() => setShowStartTime(true)} style={styles.dateBtn}>
                  {format(startTime, 'h:mm a')}
                </Button>
              )}
            </View>
            {showStartDate && (
              <DateTimePicker value={startTime} mode="date"
                onChange={(_, d) => { setShowStartDate(false); if (d) setStartTime(d); }} />
            )}
            {showStartTime && (
              <DateTimePicker value={startTime} mode="time"
                onChange={(_, d) => { setShowStartTime(false); if (d) setStartTime(d); }} />
            )}

            {/* End */}
            <Text variant="labelMedium" style={[styles.fieldLabel, { color: c.textSecondary }]}>End</Text>
            <View style={styles.dateRow}>
              <Button mode="outlined" compact onPress={() => setShowEndDate(true)} style={styles.dateBtn}>
                {format(endTime, 'MMM d, yyyy')}
              </Button>
              {!isAllDay && (
                <Button mode="outlined" compact onPress={() => setShowEndTime(true)} style={styles.dateBtn}>
                  {format(endTime, 'h:mm a')}
                </Button>
              )}
            </View>
            {showEndDate && (
              <DateTimePicker value={endTime} mode="date"
                onChange={(_, d) => { setShowEndDate(false); if (d) setEndTime(d); }} />
            )}
            {showEndTime && (
              <DateTimePicker value={endTime} mode="time"
                onChange={(_, d) => { setShowEndTime(false); if (d) setEndTime(d); }} />
            )}

            {/* Toggles */}
            <View style={styles.toggleRow}>
              <Text variant="bodyMedium" style={{ color: c.text }}>All Day</Text>
              <Switch value={isAllDay} onValueChange={setIsAllDay} trackColor={{ true: primary }} />
            </View>
            <View style={styles.toggleRow}>
              <Text variant="bodyMedium" style={{ color: c.text }}>Public Event</Text>
              <Switch value={isPublic} onValueChange={setIsPublic} trackColor={{ true: primary }} />
            </View>

            <TextInput label="Max Capacity (optional)" value={maxCapacity}
              onChangeText={setMaxCapacity} keyboardType="numeric" style={styles.input} mode="outlined" />

            {/* Recurrence (creation only) */}
            {!editingEvent && (<>
            <Text variant="labelMedium" style={[styles.fieldLabel, { color: c.textSecondary }]}>Recurrence</Text>
            <View style={styles.recurrenceRow}>
              {(['none', 'weekly', 'custom'] as RecurrenceType[]).map((type) => (
                <TouchableOpacity key={type}
                  style={[styles.recurrenceBtn, { borderColor: c.divider }, recurrenceType === type && { borderColor: primary }]}
                  onPress={() => setRecurrenceType(type)}>
                  <Text style={[styles.recurrenceBtnText, { color: recurrenceType === type ? primary : c.textSecondary },
                    recurrenceType === type && { fontWeight: '600' }]}>
                    {type === 'none' ? 'No repeat' : type === 'weekly' ? 'Weekly' : 'Custom'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {recurrenceType === 'weekly' && (
              <View style={styles.weeklySection}>
                <Text variant="bodySmall" style={[styles.fieldLabel, { color: c.textSecondary }]}>Days of week</Text>
                <View style={styles.daysRow}>
                  {DAYS.map((day, i) => (
                    <TouchableOpacity key={i}
                      style={[styles.dayBtn, { borderColor: c.divider }, weekDays.includes(i) && { backgroundColor: primary, borderColor: primary }]}
                      onPress={() => toggleWeekDay(i)}>
                      <Text style={[styles.dayBtnText, { color: c.textSecondary },
                        weekDays.includes(i) && { color: 'white', fontWeight: '600' }]}>
                        {day}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput label="For how many weeks?" value={weeksCount}
                  onChangeText={setWeeksCount} keyboardType="numeric" style={styles.input} mode="outlined" />
              </View>
            )}

            {recurrenceType === 'custom' && (
              <View style={styles.calendarSection}>
                <View style={styles.calNavRow}>
                  <Button compact onPress={() => setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}>{'<'}</Button>
                  <Text variant="bodyMedium" style={{ fontWeight: '600', color: c.text }}>{format(calendarMonth, 'MMMM yyyy')}</Text>
                  <Button compact onPress={() => setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}>{'>'}</Button>
                </View>
                <View style={styles.calGrid}>
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                    <Text key={d} style={[styles.calDayLabel, { color: c.textSecondary }]}>{d}</Text>
                  ))}
                  {Array.from({ length: calendarOffset }).map((_, i) => (
                    <View key={`pad-${i}`} style={styles.calCell} />
                  ))}
                  {calendarDays.map((day) => {
                    const selected = customDates.some((d) => isSameDay(d, day));
                    return (
                      <TouchableOpacity key={day.toISOString()}
                        style={[styles.calCell, selected && { backgroundColor: primary, borderRadius: 100 }]}
                        onPress={() => toggleCustomDate(day)}>
                        <Text style={[styles.calCellText, { color: c.text },
                          selected && { color: 'white', fontWeight: '600' }]}>
                          {format(day, 'd')}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {customDates.length > 0 && (
                  <Text variant="bodySmall" style={[styles.fieldLabel, { color: c.textSecondary }]}>
                    {customDates.length} date{customDates.length > 1 ? 's' : ''} selected
                  </Text>
                )}
              </View>
            )}
            </>)}

            <Divider style={{ marginVertical: 16 }} />

            <View style={styles.modalActions}>
              <Button mode="outlined" onPress={closeModal}
                style={styles.modalBtn} disabled={submitting}>Cancel</Button>
              <Button mode="contained" onPress={handleSubmit}
                style={styles.modalBtn} loading={submitting} disabled={submitting}>
                {editingEvent
                  ? 'Update Event'
                  : `Create${computedEventCount() > 1 ? ` ${computedEventCount()} Events` : ' Event'}`}
              </Button>
            </View>
          </ScrollView>
        </Modal>
      </Portal>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { paddingBottom: 96 },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 16, paddingVertical: 14, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  dateBlock: { alignItems: 'center', minWidth: 40, paddingTop: 2 },
  dateMonth: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  dateDay: { fontSize: 22, fontWeight: '700', lineHeight: 26 },
  details: { flex: 1, gap: 2 },
  eventTitle: { fontWeight: '600', marginBottom: 2 },
  metaRow: { flexDirection: 'row', gap: 8 },
  actions: { alignItems: 'flex-end', gap: 4 },
  editBtn: { margin: 0 },
  regButton: { minWidth: 84 },
  regButtonLabel: { fontSize: 12 },
  fab: { position: 'absolute', bottom: 24, right: 20 },
  modal: { margin: 16, borderRadius: 16, padding: 24, maxHeight: '92%' },
  modalTitle: { fontWeight: '700', marginBottom: 20 },
  input: { marginBottom: 12 },
  fieldLabel: { marginBottom: 6, marginTop: 4 },
  typeSelectorBtn: { borderWidth: 1, borderRadius: 8, padding: 12, marginBottom: 8 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  typeOption: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  typeOptionText: { fontSize: 12 },
  dateRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  dateBtn: { flex: 1 },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, marginBottom: 8 },
  recurrenceRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  recurrenceBtn: { flex: 1, borderWidth: 1, borderRadius: 8, paddingVertical: 8, alignItems: 'center' },
  recurrenceBtnText: { fontSize: 12 },
  weeklySection: { marginBottom: 8 },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  dayBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  dayBtnText: { fontSize: 11 },
  calendarSection: { marginBottom: 8 },
  calNavRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calDayLabel: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 11, paddingVertical: 4 },
  calCell: { width: `${100 / 7}%`, aspectRatio: 1, justifyContent: 'center', alignItems: 'center' },
  calCellText: { fontSize: 13 },
  modalActions: { flexDirection: 'row', gap: 12 },
  modalBtn: { flex: 1 },
});

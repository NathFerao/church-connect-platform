import React, { useEffect, useState } from 'react';
import {
  View, StyleSheet, ScrollView, Alert, TouchableOpacity, Image,
} from 'react-native';
import { Text, TextInput, Button, Surface, Divider, ActivityIndicator, Icon } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MoreStackParamList } from '../navigation/AppNavigator';
import api from '../services/api';
import { assetUrl } from '../utils/assetUrl';
import { useAuthStore } from '../stores/auth.store';
import { useAppTheme } from '../hooks/useAppTheme';
import ColorPickerRow, { HEX_COLOR } from '../components/ColorPickerRow';

type Props = NativeStackScreenProps<MoreStackParamList, 'ChurchSettings'>;

interface ChurchForm {
  name: string; description: string; email: string; phone: string;
  address: string; city: string; state: string; country: string;
  zipCode: string; primaryColor: string; secondaryColor: string;
}

type DayKey = 'announcementDisplayDays' | 'prayerDisplayDays' | 'testimonyDisplayDays' | 'eventDisplayDays';

/** How long each content type stays in the lists, in days (0 = no limit). */
const DAY_FIELDS: { key: DayKey; label: string; testId: string }[] = [
  { key: 'announcementDisplayDays', label: 'Announcements', testId: 'announcements' },
  { key: 'prayerDisplayDays', label: 'Prayer requests', testId: 'prayers' },
  { key: 'testimonyDisplayDays', label: 'Testimonies', testId: 'testimonies' },
  { key: 'eventDisplayDays', label: 'Events', testId: 'events' },
];

export default function ChurchSettingsScreen({ navigation }: Props) {
  const { c, primary } = useAppTheme();
  const { user, church, token, setAuth } = useAuthStore();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoUri, setLogoUri] = useState<string | null>(null);
  const [form, setForm] = useState<ChurchForm>({
    name: '', description: '', email: '', phone: '',
    address: '', city: '', state: '', country: '', zipCode: '',
    primaryColor: '#4F46E5', secondaryColor: '#10B981',
  });
  // Kept as text while typing; converted to whole numbers on save
  const [displayDays, setDisplayDays] = useState<Record<DayKey, string>>({
    announcementDisplayDays: '30', prayerDisplayDays: '30',
    testimonyDisplayDays: '30', eventDisplayDays: '30',
  });

  useEffect(() => { fetchSettings(); }, []);

  const fetchSettings = async () => {
    try {
      const { data } = await api.get('/churches/settings');
      const ch = data.data;
      setForm({
        name: ch.name ?? '', description: ch.description ?? '',
        email: ch.email ?? '', phone: ch.phone ?? '',
        address: ch.address ?? '', city: ch.city ?? '',
        state: ch.state ?? '', country: ch.country ?? '',
        zipCode: ch.zipCode ?? '',
        primaryColor: ch.primaryColor ?? '#4F46E5',
        secondaryColor: ch.secondaryColor ?? '#10B981',
      });
      setDisplayDays({
        announcementDisplayDays: String(ch.announcementDisplayDays ?? 30),
        prayerDisplayDays: String(ch.prayerDisplayDays ?? 30),
        testimonyDisplayDays: String(ch.testimonyDisplayDays ?? 30),
        eventDisplayDays: String(ch.eventDisplayDays ?? 30),
      });
      setLogoUri(ch.logoUrl ?? null);
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || 'Could not load church settings');
      navigation.goBack();
    } finally { setLoading(false); }
  };

  const set = (field: keyof ChurchForm) => (value: string) =>
    setForm((f) => ({ ...f, [field]: value }));

  // ── Logo upload ────────────────────────────────────────────────────────────

  const handlePickLogo = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow access to your photo library to upload a logo.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    setUploadingLogo(true);

    try {
      const formData = new FormData();
      formData.append('logo', {
        uri: asset.uri,
        type: asset.mimeType ?? 'image/jpeg',
        name: asset.fileName ?? 'logo.jpg',
      } as any);

      const { data } = await api.post('/upload/logo', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const newLogoUrl = data.data?.logoUrl ?? data.data?.url ?? asset.uri;
      setLogoUri(newLogoUrl);

      // Update church in auth store so logo shows in dashboard immediately
      if (church && user && token) {
        await setAuth(user, { ...church, logoUrl: newLogoUrl }, token);
      }

      Alert.alert('Success', 'Church logo updated');
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || 'Could not upload logo');
    } finally { setUploadingLogo(false); }
  };

  // ── Save settings ──────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!form.name.trim()) { Alert.alert('Error', 'Church name is required'); return; }
    if (!HEX_COLOR.test(form.primaryColor) || !HEX_COLOR.test(form.secondaryColor)) {
      Alert.alert('Error', 'Colours must be valid hex codes (e.g. #4F46E5)'); return;
    }

    const days = {} as Record<DayKey, number>;
    for (const { key } of DAY_FIELDS) {
      const text = displayDays[key].trim();
      const n = Number(text);
      if (text === '' || !Number.isInteger(n) || n < 0 || n > 365) {
        Alert.alert('Error', 'Display days must be whole numbers from 0 to 365'); return;
      }
      days[key] = n;
    }

    setSaving(true);
    try {
      const { data } = await api.put('/churches/settings', { ...form, ...days });
      const updatedChurch = data.data;
      const updatedChurchObj = {
        id: updatedChurch.id ?? church?.id ?? '',
        name: updatedChurch.name,
        logoUrl: updatedChurch.logoUrl ?? logoUri ?? church?.logoUrl ?? null,
        primaryColor: updatedChurch.primaryColor,
        secondaryColor: updatedChurch.secondaryColor,
      };

      if (user && token) await setAuth(user, updatedChurchObj, token);

      Alert.alert('Saved', 'Church settings updated successfully', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || 'Could not save church settings');
    } finally { setSaving(false); }
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['bottom']}>
        <ActivityIndicator size="large" color={primary} style={{ marginTop: 40 }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>

        {/* ── Logo ── */}
        <Surface style={[styles.section, { backgroundColor: c.surface }]} elevation={1}>
          <Text variant="titleMedium" style={[styles.sectionTitle, { color: c.text }]}>Church Logo</Text>
          <View style={styles.logoRow}>
            <TouchableOpacity onPress={handlePickLogo} disabled={uploadingLogo} style={styles.logoContainer}>
              {logoUri ? (
                <Image testID="church-logo" source={{ uri: assetUrl(logoUri)! }} style={styles.logoImage} resizeMode="contain" />
              ) : (
                <View style={[styles.logoPlaceholder, { backgroundColor: `${primary}15`, borderColor: `${primary}40` }]}>
                  <Icon source="image-plus" size={36} color={primary} />
                </View>
              )}
              {uploadingLogo && (
                <View style={styles.logoOverlay}>
                  <ActivityIndicator color="white" />
                </View>
              )}
            </TouchableOpacity>
            <View style={styles.logoInfo}>
              <Text variant="bodyMedium" style={{ color: c.text, fontWeight: '600', marginBottom: 4 }}>
                {logoUri ? 'Change Logo' : 'Add Logo'}
              </Text>
              <Text variant="bodySmall" style={{ color: c.textSecondary, marginBottom: 12 }}>
                Tap the image to pick from your photo library. Square images work best.
              </Text>
              <Button mode="outlined" icon="image-edit" onPress={handlePickLogo}
                disabled={uploadingLogo} loading={uploadingLogo} compact>
                {uploadingLogo ? 'Uploading...' : logoUri ? 'Change Logo' : 'Upload Logo'}
              </Button>
            </View>
          </View>
        </Surface>

        {/* ── Church Info ── */}
        <Surface style={[styles.section, { backgroundColor: c.surface }]} elevation={1}>
          <Text variant="titleMedium" style={[styles.sectionTitle, { color: c.text }]}>Church Information</Text>
          <TextInput label="Church Name *" value={form.name} onChangeText={set('name')} mode="outlined" style={styles.input} />
          <TextInput label="Description" value={form.description} onChangeText={set('description')}
            mode="outlined" style={styles.input} multiline numberOfLines={3} />
          <View style={styles.row}>
            <TextInput label="Email" value={form.email} onChangeText={set('email')}
              mode="outlined" style={[styles.input, styles.flex]} keyboardType="email-address" autoCapitalize="none" />
            <TextInput label="Phone" value={form.phone} onChangeText={set('phone')}
              mode="outlined" style={[styles.input, styles.flex]} keyboardType="phone-pad" />
          </View>
          <TextInput label="Address" value={form.address} onChangeText={set('address')} mode="outlined" style={styles.input} />
          <View style={styles.row}>
            <TextInput label="City" value={form.city} onChangeText={set('city')} mode="outlined" style={[styles.input, styles.flex]} />
            <TextInput label="State" value={form.state} onChangeText={set('state')} mode="outlined" style={[styles.input, styles.flex]} />
          </View>
          <View style={styles.row}>
            <TextInput label="Country" value={form.country} onChangeText={set('country')} mode="outlined" style={[styles.input, styles.flex]} />
            <TextInput label="ZIP Code" value={form.zipCode} onChangeText={set('zipCode')} mode="outlined" style={[styles.input, styles.flex]} />
          </View>
        </Surface>

        {/* ── Content display ── */}
        <Surface style={[styles.section, { backgroundColor: c.surface }]} elevation={1}>
          <Text variant="titleMedium" style={[styles.sectionTitle, { color: c.text }]}>Content display</Text>
          <Text variant="bodySmall" style={[styles.brandingNote, { color: c.textSecondary }]}>
            How many days each item stays in the lists and on the dashboard, counted from when it was created
            (events: from their start date). Applies to everyone, including admins. 0 = no limit.
          </Text>
          <View style={styles.row}>
            {DAY_FIELDS.slice(0, 2).map(({ key, label, testId }) => (
              <TextInput key={key} testID={`display-days-${testId}`} label={`${label} (days)`}
                value={displayDays[key]}
                onChangeText={(v) => setDisplayDays((d) => ({ ...d, [key]: v }))}
                mode="outlined" style={[styles.input, styles.flex]} keyboardType="number-pad" />
            ))}
          </View>
          <View style={styles.row}>
            {DAY_FIELDS.slice(2).map(({ key, label, testId }) => (
              <TextInput key={key} testID={`display-days-${testId}`} label={`${label} (days)`}
                value={displayDays[key]}
                onChangeText={(v) => setDisplayDays((d) => ({ ...d, [key]: v }))}
                mode="outlined" style={[styles.input, styles.flex]} keyboardType="number-pad" />
            ))}
          </View>
        </Surface>

        {/* ── Branding ── */}
        <Surface style={[styles.section, { backgroundColor: c.surface }]} elevation={1}>
          <Text variant="titleMedium" style={[styles.sectionTitle, { color: c.text }]}>Church Branding</Text>
          <Text variant="bodySmall" style={[styles.brandingNote, { color: c.textSecondary }]}>
            These colours are applied across the app for all members of your church.
          </Text>
          <Divider style={styles.divider} />
          <ColorPickerRow label="PRIMARY COLOUR" value={form.primaryColor} onChange={set('primaryColor')} c={c} />
          <Divider style={styles.divider} />
          <ColorPickerRow label="SECONDARY COLOUR" value={form.secondaryColor} onChange={set('secondaryColor')} c={c} />
          <View style={styles.previewRow}>
            <View style={[styles.previewSwatch, { backgroundColor: form.primaryColor }]}>
              <Text style={styles.previewLabel}>Primary</Text>
            </View>
            <View style={[styles.previewSwatch, { backgroundColor: form.secondaryColor }]}>
              <Text style={styles.previewLabel}>Secondary</Text>
            </View>
          </View>
        </Surface>

        <View style={styles.actions}>
          <Button mode="outlined" onPress={() => navigation.goBack()} style={styles.actionBtn} disabled={saving}>Cancel</Button>
          <Button mode="contained" onPress={handleSave}
            style={[styles.actionBtn, { backgroundColor: primary }]}
            loading={saving} disabled={saving}>Save Changes</Button>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  section: { borderRadius: 12, padding: 16, marginBottom: 16 },
  sectionTitle: { fontWeight: 'bold', marginBottom: 16 },
  input: { marginBottom: 12 },
  row: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
  logoRow: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  logoContainer: { position: 'relative' },
  logoImage: { width: 80, height: 80, borderRadius: 12 },
  logoPlaceholder: { width: 80, height: 80, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', justifyContent: 'center', alignItems: 'center' },
  logoOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  logoInfo: { flex: 1 },
  brandingNote: { marginBottom: 12 },
  divider: { marginVertical: 16 },
  previewRow: { flexDirection: 'row', gap: 12, marginTop: 16 },
  previewSwatch: { flex: 1, height: 56, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  previewLabel: { color: 'white', fontWeight: '700', fontSize: 13 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 8 },
  actionBtn: { flex: 1 },
});
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, TextInput, Button, Surface, Divider, ActivityIndicator } from 'react-native-paper';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MoreStackParamList } from '../navigation/AppNavigator';
import api from '../services/api';
import { useAppTheme } from '../hooks/useAppTheme';
import { useAuthStore } from '../stores/auth.store';
import ColorPickerRow, { HEX_COLOR } from '../components/ColorPickerRow';

type Props = NativeStackScreenProps<MoreStackParamList, 'ChurchForm'>;

const EMPTY_CHURCH = {
  name: '', description: '', email: '', phone: '',
  address: '', city: '', state: '', country: '', zipCode: '',
  primaryColor: '#4F46E5', secondaryColor: '#10B981',
};
const EMPTY_ADMIN = { adminFirstName: '', adminLastName: '', adminEmail: '', adminPassword: '' };

type ChurchFields = typeof EMPTY_CHURCH;
type AdminFields = typeof EMPTY_ADMIN;

/**
 * Super admin only. Without a churchId it creates a church and its first admin
 * (POST /churches/register); with one it edits that church (PUT /churches/:id).
 * Mirrors web /admin/churches/create and /admin/churches/[id]/edit.
 */
export default function ChurchFormScreen({ navigation, route }: Props) {
  const { c, primary } = useAppTheme();
  const isSuperAdmin = useAuthStore((s) => s.user?.role === 'SUPER_ADMIN');
  const churchId = route.params?.churchId;
  const isEdit = !!churchId;

  const [church, setChurch] = useState<ChurchFields>(EMPTY_CHURCH);
  const [admin, setAdmin] = useState<AdminFields>(EMPTY_ADMIN);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    navigation.setOptions({ title: isEdit ? 'Edit Church' : 'New Church' });
  }, [navigation, isEdit]);

  useEffect(() => {
    if (!isEdit || !isSuperAdmin) return;
    (async () => {
      try {
        const { data } = await api.get(`/churches/${churchId}`);
        const ch = data.data ?? {};
        setChurch({
          name: ch.name ?? '', description: ch.description ?? '',
          email: ch.email ?? '', phone: ch.phone ?? '',
          address: ch.address ?? '', city: ch.city ?? '',
          state: ch.state ?? '', country: ch.country ?? '', zipCode: ch.zipCode ?? '',
          primaryColor: ch.primaryColor ?? EMPTY_CHURCH.primaryColor,
          secondaryColor: ch.secondaryColor ?? EMPTY_CHURCH.secondaryColor,
        });
      } catch (error: any) {
        Alert.alert('Error', error?.response?.data?.error || 'Failed to load church');
        navigation.goBack();
      } finally { setLoading(false); }
    })();
  }, [isEdit, isSuperAdmin, churchId, navigation]);

  const setC = (field: keyof ChurchFields) => (v: string) => setChurch((f) => ({ ...f, [field]: v }));
  const setA = (field: keyof AdminFields) => (v: string) => setAdmin((f) => ({ ...f, [field]: v }));

  const handleSave = async () => {
    if (!church.name.trim()) { Alert.alert('Error', 'Church name is required'); return; }

    if (isEdit) {
      if (!HEX_COLOR.test(church.primaryColor) || !HEX_COLOR.test(church.secondaryColor)) {
        Alert.alert('Error', 'Colours must be valid hex codes (e.g. #4F46E5)'); return;
      }
    } else {
      if (!admin.adminFirstName.trim() || !admin.adminLastName.trim() || !admin.adminEmail.trim()) {
        Alert.alert('Error', "Please fill in the administrator's name and email"); return;
      }
      if (admin.adminPassword.length < 8) {
        Alert.alert('Error', 'Administrator password must be at least 8 characters'); return;
      }
    }

    setSaving(true);
    try {
      if (isEdit) {
        await api.put(`/churches/${churchId}`, church);
      } else {
        // Branding is set later from the church's own settings, as on web
        const { primaryColor: _p, secondaryColor: _s, ...info } = church;
        await api.post('/churches/register', { ...info, ...admin, adminEmail: admin.adminEmail.trim() });
      }
      Alert.alert('Saved', isEdit ? 'Church updated successfully' : 'Church created successfully');
      navigation.goBack();
    } catch (error: any) {
      Alert.alert('Error', error?.response?.data?.error || (isEdit ? 'Failed to update church' : 'Failed to create church'));
    } finally { setSaving(false); }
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
      <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['bottom']}>
        <ActivityIndicator size="large" color={primary} style={{ marginTop: 40 }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: c.background }]} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Surface style={[styles.section, { backgroundColor: c.surface }]} elevation={1}>
          <Text variant="titleMedium" style={[styles.sectionTitle, { color: c.text }]}>Church Information</Text>
          <TextInput label="Church Name *" value={church.name} onChangeText={setC('name')} mode="outlined" style={styles.input} />
          <TextInput label="Description" value={church.description} onChangeText={setC('description')}
            mode="outlined" style={styles.input} multiline numberOfLines={3} />
          <TextInput label="Email" value={church.email} onChangeText={setC('email')} mode="outlined" style={styles.input}
            keyboardType="email-address" autoCapitalize="none" />
          <TextInput label="Phone" value={church.phone} onChangeText={setC('phone')} mode="outlined" style={styles.input}
            keyboardType="phone-pad" />
          <TextInput label="Address" value={church.address} onChangeText={setC('address')} mode="outlined" style={styles.input} />
          <View style={styles.row}>
            <TextInput label="City" value={church.city} onChangeText={setC('city')} mode="outlined" style={[styles.input, styles.flex]} />
            <TextInput label="State" value={church.state} onChangeText={setC('state')} mode="outlined" style={[styles.input, styles.flex]} />
          </View>
          <View style={styles.row}>
            <TextInput label="Country" value={church.country} onChangeText={setC('country')} mode="outlined" style={[styles.input, styles.flex]} />
            <TextInput label="ZIP Code" value={church.zipCode} onChangeText={setC('zipCode')} mode="outlined" style={[styles.input, styles.flex]} />
          </View>
        </Surface>

        {isEdit ? (
          <Surface style={[styles.section, { backgroundColor: c.surface }]} elevation={1}>
            <Text variant="titleMedium" style={[styles.sectionTitle, { color: c.text }]}>Church Branding</Text>
            <ColorPickerRow label="PRIMARY COLOUR" value={church.primaryColor} onChange={setC('primaryColor')} c={c} />
            <Divider style={styles.divider} />
            <ColorPickerRow label="SECONDARY COLOUR" value={church.secondaryColor} onChange={setC('secondaryColor')} c={c} />
          </Surface>
        ) : (
          <Surface style={[styles.section, { backgroundColor: c.surface }]} elevation={1}>
            <Text variant="titleMedium" style={[styles.sectionTitle, { color: c.text }]}>Church Administrator</Text>
            <Text variant="bodySmall" style={{ color: c.textSecondary, marginBottom: 12 }}>
              This person will have full admin access to manage the church.
            </Text>
            <View style={styles.row}>
              <TextInput label="First Name *" value={admin.adminFirstName} onChangeText={setA('adminFirstName')}
                mode="outlined" style={[styles.input, styles.flex]} />
              <TextInput label="Last Name *" value={admin.adminLastName} onChangeText={setA('adminLastName')}
                mode="outlined" style={[styles.input, styles.flex]} />
            </View>
            <TextInput label="Admin Email *" value={admin.adminEmail} onChangeText={setA('adminEmail')}
              mode="outlined" style={styles.input} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
            <TextInput label="Admin Password *" value={admin.adminPassword} onChangeText={setA('adminPassword')}
              mode="outlined" style={styles.input} secureTextEntry autoCapitalize="none" autoCorrect={false} />
            <Text variant="bodySmall" style={{ color: c.textSecondary }}>Minimum 8 characters.</Text>
          </Surface>
        )}

        <View style={styles.actions}>
          <Button mode="outlined" onPress={() => navigation.goBack()} style={styles.flex} disabled={saving}>Cancel</Button>
          <Button mode="contained" onPress={handleSave} style={[styles.flex, { backgroundColor: primary }]}
            loading={saving} disabled={saving}>
            {isEdit ? 'Save Changes' : 'Create Church'}
          </Button>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  content: { padding: 16, paddingBottom: 40 },
  section: { borderRadius: 12, padding: 16, marginBottom: 16 },
  sectionTitle: { fontWeight: 'bold', marginBottom: 16 },
  input: { marginBottom: 12 },
  row: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
  divider: { marginVertical: 16 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 8 },
});

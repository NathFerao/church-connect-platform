import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text, TextInput } from 'react-native-paper';
import { getColors } from '../theme/colors';

/** Preset brand colour swatches offered by the church settings and church edit screens. */
export const PRESET_COLORS = [
  '#4F46E5', '#7C3AED', '#2563EB', '#0891B2',
  '#059669', '#D97706', '#DC2626', '#DB2777',
  '#9333EA', '#1D4ED8', '#047857', '#B91C1C',
  '#374151', '#111827', '#0F172A', '#1E293B',
];

export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

/** A labelled swatch grid plus a free-text hex field for one brand colour. */
export default function ColorPickerRow({
  label, value, onChange, c,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  c: ReturnType<typeof getColors>;
}) {
  return (
    <View style={styles.colorSection}>
      <View style={styles.colorLabelRow}>
        <Text variant="labelMedium" style={{ color: c.textSecondary }}>{label}</Text>
        <View style={[styles.colorPreview, { backgroundColor: value }]} />
      </View>
      <View style={styles.swatchGrid}>
        {PRESET_COLORS.map((hex) => (
          <TouchableOpacity key={hex}
            style={[styles.swatch, { backgroundColor: hex }, value === hex && styles.swatchSelected]}
            onPress={() => onChange(hex)} />
        ))}
      </View>
      <TextInput
        label="Custom hex (e.g. #4F46E5)"
        value={value}
        onChangeText={(v) => onChange(v.startsWith('#') ? v : `#${v}`)}
        mode="outlined" style={styles.hexInput}
        autoCapitalize="none" maxLength={7}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  colorSection: { marginBottom: 8 },
  colorLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  colorPreview: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: '#E5E7EB' },
  swatchGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  swatch: { width: 36, height: 36, borderRadius: 8 },
  swatchSelected: { borderWidth: 3, borderColor: 'white', elevation: 4, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 4 },
  hexInput: { marginBottom: 4 },
});

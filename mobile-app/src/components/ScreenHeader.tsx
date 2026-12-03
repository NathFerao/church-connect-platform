import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../hooks/useAppTheme';

interface Props {
  title: string;
  subtitle?: string;
  /** Optional trailing control, e.g. an add button. */
  right?: React.ReactNode;
}

/** Large, left-aligned page title (Teams/Instagram style). */
export default function ScreenHeader({ title, subtitle, right }: Props) {
  const { c } = useAppTheme();
  return (
    <View style={styles.row}>
      <View style={styles.titles}>
        <Text accessibilityRole="header" variant="headlineMedium" style={[styles.title, { color: c.text }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="bodyMedium" style={{ color: c.textSecondary }}>{subtitle}</Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, gap: 12 },
  titles: { flex: 1 },
  title: { fontWeight: '700' },
});

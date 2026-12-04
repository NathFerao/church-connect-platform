import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Icon, Text } from 'react-native-paper';
import { useAppTheme } from '../hooks/useAppTheme';

interface Props {
  message: string;
  hint?: string;
  /** MaterialCommunityIcons name, e.g. "bell-outline". */
  icon?: string;
}

/** Centred empty-list message. */
export default function EmptyState({ message, hint, icon }: Props) {
  const { c } = useAppTheme();
  return (
    <View style={styles.wrap}>
      {icon ? <Icon source={icon} size={40} color={c.textSecondary} /> : null}
      <Text variant="titleMedium" style={[styles.message, { color: c.text }]}>{message}</Text>
      {hint ? <Text variant="bodyMedium" style={{ color: c.textSecondary, textAlign: 'center' }}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 32, gap: 8 },
  message: { fontWeight: '600', textAlign: 'center' },
});

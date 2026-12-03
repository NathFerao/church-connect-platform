import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../hooks/useAppTheme';

interface Props {
  title: string;
  actionLabel?: string;
  onActionPress?: () => void;
}

/** Small section label with an optional link on the right. */
export default function SectionHeader({ title, actionLabel, onActionPress }: Props) {
  const { c, primary } = useAppTheme();
  return (
    <View style={styles.row}>
      <Text variant="titleSmall" style={[styles.title, { color: c.text }]}>{title}</Text>
      {actionLabel && onActionPress ? (
        <TouchableOpacity onPress={onActionPress} accessibilityRole="button" hitSlop={8}>
          <Text variant="bodyMedium" style={{ color: primary, fontWeight: '600' }}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 },
  title: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
});

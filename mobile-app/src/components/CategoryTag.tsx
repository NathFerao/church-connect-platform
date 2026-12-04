import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../hooks/useAppTheme';

/** Small outlined pill showing a post's category. Same look as the filter chips. */
export default function CategoryTag({ label }: { label: string }) {
  const { c } = useAppTheme();
  return (
    <View style={[styles.tag, { borderColor: c.divider }]}>
      <Text variant="labelSmall" style={{ color: c.textSecondary, letterSpacing: 0.5 }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 },
});

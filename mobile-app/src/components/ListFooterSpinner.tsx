import React from 'react';
import { StyleSheet } from 'react-native';
import { ActivityIndicator } from 'react-native-paper';
import { useAppTheme } from '../hooks/useAppTheme';

/** Small spinner for a FlatList footer while the next page loads. Renders nothing otherwise. */
export default function ListFooterSpinner({ visible }: { visible: boolean }) {
  const { primary } = useAppTheme();
  if (!visible) return null;
  return <ActivityIndicator testID="list-footer-spinner" size="small" color={primary} style={styles.spinner} />;
}

const styles = StyleSheet.create({
  spinner: { marginVertical: 16 },
});

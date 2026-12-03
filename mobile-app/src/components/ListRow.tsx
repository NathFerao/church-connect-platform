import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Icon, Text } from 'react-native-paper';
import { useAppTheme } from '../hooks/useAppTheme';

interface Props {
  title: string;
  subtitle?: string;
  /** Leading element, e.g. an Avatar or Icon. */
  left?: React.ReactNode;
  /** Trailing element. A chevron is shown when the row is tappable and this is empty. */
  right?: React.ReactNode;
  onPress?: () => void;
  /** Hairline divider under the row. Defaults to true. */
  showDivider?: boolean;
  /** Red title for irreversible actions such as sign out. */
  destructive?: boolean;
}

/** Flat list row with a hairline divider (Teams style). */
export default function ListRow({ title, subtitle, left, right, onPress, showDivider = true, destructive = false }: Props) {
  const { c } = useAppTheme();
  const body = (
    <>
      {left ? <View style={styles.left}>{left}</View> : null}
      <View style={styles.middle}>
        <Text variant="bodyLarge" numberOfLines={1}
          style={[styles.title, { color: destructive ? '#DC2626' : c.text }]}>{title}</Text>
        {subtitle ? (
          <Text variant="bodyMedium" numberOfLines={2} style={{ color: c.textSecondary }}>{subtitle}</Text>
        ) : null}
      </View>
      {right ?? (onPress ? <Icon source="chevron-right" size={22} color={c.textSecondary} /> : null)}
    </>
  );

  const rowStyle = [styles.row, showDivider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.divider }];

  if (!onPress) return <View style={rowStyle}>{body}</View>;
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" style={rowStyle}>
      {body}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  left: { justifyContent: 'center' },
  middle: { flex: 1 },
  title: { fontWeight: '500' },
});

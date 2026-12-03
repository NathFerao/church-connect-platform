import React from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../hooks/useAppTheme';

interface Props {
  name: string;
  /** Already-resolved absolute URL (see utils/assetUrl). Falls back to initials. */
  imageUrl?: string | null;
  size?: number;
}

/** Initials of the first two words, upper-cased. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

/** Circular avatar: photo when available, otherwise neutral initials. */
export default function Avatar({ name, imageUrl, size = 40 }: Props) {
  const { c } = useAppTheme();
  const shape = { width: size, height: size, borderRadius: size / 2 };

  if (imageUrl) {
    return <Image testID="avatar-image" source={{ uri: imageUrl }} style={[styles.base, shape]} />;
  }
  return (
    <View style={[styles.base, shape, styles.fallback, { backgroundColor: c.surfaceMuted }]}>
      <Text style={{ color: c.textSecondary, fontWeight: '600', fontSize: size * 0.38 }}>
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { overflow: 'hidden' },
  fallback: { alignItems: 'center', justifyContent: 'center' },
});

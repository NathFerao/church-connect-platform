import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppTheme } from '../hooks/useAppTheme';
import Avatar from './Avatar';

interface Props {
  authorName: string;
  authorImageUrl?: string | null;
  /** Second header line, e.g. "Dec 3 · Pastor". */
  meta?: string;
  title?: string;
  body: string;
  /** Actions row under the body, e.g. a pray button. */
  footer?: React.ReactNode;
  /** Small trailing element in the header, e.g. a featured star. */
  headerRight?: React.ReactNode;
  onPress?: () => void;
  testID?: string;
}

/** Instagram-style post: avatar and author on top, content, optional actions, hairline below. */
export default function FeedPost({ authorName, authorImageUrl, meta, title, body, footer, headerRight, onPress, testID }: Props) {
  const { c } = useAppTheme();
  const content = (
    <>
      {title ? <Text variant="titleMedium" style={[styles.title, { color: c.text }]}>{title}</Text> : null}
      <Text variant="bodyLarge" style={{ color: c.text, lineHeight: 22 }}>{body}</Text>
    </>
  );

  return (
    <View testID={testID} style={[styles.post, { borderBottomColor: c.divider }]}>
      <View style={styles.header}>
        <Avatar name={authorName} imageUrl={authorImageUrl} size={36} />
        <View style={styles.headerText}>
          <Text variant="bodyLarge" style={[styles.author, { color: c.text }]} numberOfLines={1}>{authorName}</Text>
          {meta ? <Text variant="bodySmall" style={{ color: c.textSecondary }}>{meta}</Text> : null}
        </View>
        {headerRight}
      </View>
      {onPress ? (
        <TouchableOpacity onPress={onPress} accessibilityRole="button" style={styles.body}>
          {content}
        </TouchableOpacity>
      ) : (
        <View style={styles.body}>{content}</View>
      )}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  post: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerText: { flex: 1 },
  author: { fontWeight: '600' },
  body: { marginTop: 10, gap: 4 },
  title: { fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 16 },
});

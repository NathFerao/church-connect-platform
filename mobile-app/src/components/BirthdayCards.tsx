import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Button, Dialog, Portal, Surface, Text } from 'react-native-paper';
import api from '../services/api';
import { useAppTheme } from '../hooks/useAppTheme';
import { assetUrl } from '../utils/assetUrl';
import Avatar from './Avatar';
import ListRow from './ListRow';
import SectionHeader from './SectionHeader';

export interface BirthdayPerson {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  /** The next birthday, YYYY-MM-DD. */
  nextBirthday: string;
  daysUntil: number;
}

interface BirthdaysPayload {
  date: string;
  today: BirthdayPerson[];
  upcoming: BirthdayPerson[];
  me: { birthDate: string | null; birthdayPromptSnoozedUntil: string | null };
}

/** Upcoming birthdays shown before the "+N" button. */
const PREVIEW_COUNT = 5;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** YYYY-MM-DD in the device's timezone, so "today" is the member's own today. */
function localDateString(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "Dec 9" from YYYY-MM-DD. */
const shortDate = (yyyyMmDd: string): string => {
  const [, month, day] = yyyyMmDd.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}`;
};

const daysLabel = (n: number) => (n === 1 ? 'in 1 day' : `in ${n} days`);

interface Props {
  navigation?: { navigate: (screen: string, params?: object) => void };
  /** Change this to reload the birthdays (e.g. on pull-to-refresh). */
  reloadKey?: number;
}

/**
 * Dashboard birthday section: the complete-your-profile prompt, today's birthdays,
 * and the coming week's birthdays with a "+N" button for the full list.
 */
export default function BirthdayCards({ navigation, reloadKey = 0 }: Props) {
  const { c, primary } = useAppTheme();
  const [data, setData] = useState<BirthdaysPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [snoozedHere, setSnoozedHere] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get(`/users/birthdays?date=${localDateString()}`)
      .then((res) => {
        if (active) { setData(res.data.data); setFailed(false); }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => { active = false; };
  }, [reloadKey]);

  const snoozedUntil = data?.me?.birthdayPromptSnoozedUntil;
  const promptSnoozed = snoozedHere || (!!snoozedUntil && new Date(snoozedUntil).getTime() > Date.now());
  const showPrompt = !!data && !data.me?.birthDate && !promptSnoozed;

  const remindLater = async () => {
    setSnoozing(true);
    try {
      await api.post('/users/me/birthday-prompt/snooze');
      setSnoozedHere(true);
    } catch {
      Alert.alert('Error', "Couldn't save your reminder. Please try again.");
    } finally {
      setSnoozing(false);
    }
  };

  if (failed) {
    return (
      <View style={styles.pad}>
        <Surface style={[styles.card, { backgroundColor: c.surface }]} elevation={1}>
          <Text variant="bodyMedium" style={{ color: c.textSecondary }}>Couldn&apos;t load birthdays</Text>
        </Surface>
      </View>
    );
  }

  const today = data?.today ?? [];
  const upcoming = data?.upcoming ?? [];
  const preview = upcoming.slice(0, PREVIEW_COUNT);
  const hiddenCount = upcoming.length - preview.length;

  return (
    <View>
      {showPrompt && (
        <View style={styles.pad}>
          <Surface style={[styles.card, { backgroundColor: c.surface, borderLeftColor: primary }]} elevation={1}>
            <Text variant="titleSmall" style={{ color: c.text, fontWeight: '700' }}>Complete your profile</Text>
            <Text variant="bodyMedium" style={{ color: c.textSecondary, marginTop: 4 }}>
              Add your birthday so your church can celebrate with you.
            </Text>
            <View style={styles.promptActions}>
              <Button mode="text" onPress={remindLater} disabled={snoozing} textColor={c.textSecondary}>
                Remind me later
              </Button>
              <Button mode="contained" onPress={() => navigation?.navigate('More', { screen: 'Settings' })} buttonColor={primary}>
                Complete profile
              </Button>
            </View>
          </Surface>
        </View>
      )}

      <SectionHeader title="Birthdays today" />
      {!data ? (
        <Text variant="bodyMedium" style={[styles.muted, { color: c.textSecondary }]}>Loading…</Text>
      ) : today.length === 0 ? (
        <Text variant="bodyMedium" style={[styles.muted, { color: c.textSecondary }]}>No birthdays today</Text>
      ) : (
        <View>
          {today.map((p) => (
            <ListRow
              key={p.id}
              title={`${p.firstName} ${p.lastName}`}
              left={<Avatar name={`${p.firstName} ${p.lastName}`} imageUrl={p.avatarUrl ? assetUrl(p.avatarUrl) : null} size={40} />}
              right={<Text variant="bodyMedium" style={{ color: primary, fontWeight: '600' }}>Today</Text>}
            />
          ))}
        </View>
      )}

      <SectionHeader title="Upcoming this week" />
      {!data ? null : upcoming.length === 0 ? (
        <Text variant="bodyMedium" style={[styles.muted, { color: c.textSecondary }]}>No upcoming birthdays this week</Text>
      ) : (
        <View>
          {preview.map((p) => (
            <ListRow
              key={p.id}
              title={`${p.firstName} ${p.lastName}`}
              subtitle={shortDate(p.nextBirthday)}
              left={<Avatar name={`${p.firstName} ${p.lastName}`} imageUrl={p.avatarUrl ? assetUrl(p.avatarUrl) : null} size={40} />}
              right={<Text variant="bodyMedium" style={{ color: c.textSecondary }}>{daysLabel(p.daysUntil)}</Text>}
            />
          ))}
          {hiddenCount > 0 && (
            <TouchableOpacity
              onPress={() => setMoreOpen(true)}
              accessibilityRole="button"
              accessibilityHint="Shows all birthdays this week"
              style={styles.moreRow}
            >
              <View style={[styles.moreBadge, { backgroundColor: c.surfaceMuted }]}>
                <Text style={{ color: c.textSecondary, fontWeight: '600' }}>+{hiddenCount}</Text>
              </View>
              <Text variant="bodyMedium" style={{ color: c.textSecondary }}>more this week</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <Portal>
        <Dialog visible={moreOpen} onDismiss={() => setMoreOpen(false)} style={{ backgroundColor: c.surface }}>
          <Dialog.Title>Upcoming birthdays</Dialog.Title>
          <Dialog.ScrollArea style={styles.dialogArea}>
            <View>
              <Text variant="bodySmall" style={{ color: c.textSecondary, paddingHorizontal: 24, paddingBottom: 4 }}>
                Birthdays in the next 7 days
              </Text>
              {upcoming.map((p) => (
                <ListRow
                  key={p.id}
                  title={`${p.firstName} ${p.lastName}`}
                  subtitle={shortDate(p.nextBirthday)}
                  left={<Avatar name={`${p.firstName} ${p.lastName}`} imageUrl={p.avatarUrl ? assetUrl(p.avatarUrl) : null} size={40} />}
                  right={<Text variant="bodyMedium" style={{ color: c.textSecondary }}>{daysLabel(p.daysUntil)}</Text>}
                />
              ))}
            </View>
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button onPress={() => setMoreOpen(false)}>Close</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 16, paddingTop: 8 },
  muted: { paddingHorizontal: 16 },
  card: { borderRadius: 12, padding: 16, borderLeftWidth: 4 },
  promptActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 8 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  moreBadge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dialogArea: { maxHeight: 420, paddingHorizontal: 0 },
});

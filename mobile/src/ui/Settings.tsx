import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ListStore } from '../list/store.ts';
import type { Nearby } from '../nearby/useNearby.ts';
import { choose, settingsOf } from '../settings/settings.ts';
import type { Kosher, Settings } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { Button, Field, Icon, Txt } from './basics.tsx';
import { AwayPlaces } from './AwayPlaces.tsx';
import { Benefits } from './Benefits.tsx';
import { Choices } from './Choices.tsx';
import { Sources } from './Sources.tsx';
import { color, font } from './theme.ts';

const KOSHER: { value: Kosher; label: string }[] = [
  { value: 'any', label: 'אין העדפה' }, { value: 'kosher', label: 'כשר' }, { value: 'mehadrin', label: 'כשר למהדרין' },
];
const SAVINGS = [10, 20, 30, 50];

type Props = { settings: SettingsStore; list: ListStore; nearby: Nearby | null; onClose: () => void; onAccount?: () => void };

/** Everything here is kept as it is chosen, so there is nothing to save on the way out. */
export function SettingsScreen({ settings, list, nearby, onClose, onAccount }: Props) {
  const { state, ready, status } = useSyncExternalStore(settings.subscribe, settings.get, settings.get);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => back.remove();
  }, [onClose]);

  const now = settingsOf(state);
  const set = <K extends 'kosher' | 'secondStop' | 'leastSaving' | 'area'>(key: K, value: Settings[K]) =>
    settings.change((before) => choose(before, key, value, Date.now()));
  const savings = [...new Set([...SAVINGS, now.leastSaving])].sort((a, b) => a - b);

  return (
    // iOS moves the page to the field by itself.
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'ios'} style={styles.screen}>
      <ScrollView
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 40 }]}
      >
        <View style={styles.header}>
          <Txt accessibilityRole="header" style={styles.title}>הגדרות</Txt>
          <Button label="חזרה לרשימה" tone="plain" style={styles.link} onPress={onClose} />
        </View>
        {onAccount && <Txt style={styles.hint}>ההגדרות משותפות לכל מי שברשימה.</Txt>}
        {status === 'waiting' && state.queue.length > 0 && (
          <Txt accessibilityLiveRegion="polite" style={styles.hint}>אין חיבור כרגע. השינויים נשמרו בטלפון ויישלחו כשהחיבור יחזור.</Txt>
        )}

        {ready && (
          <>
            <Group title="מקומות קרובים" hint={nearby ? 'זה קובע אילו חנויות יוצעו.' : 'האפליקציה עוד לא מציעה מקומות. זה יקבע אילו יוצעו.'}>
              <Txt style={styles.label}>כשרות</Txt>
              <Choices label="כשרות" options={KOSHER} value={now.kosher} onChoose={(value) => set('kosher', value)} />
              <Txt style={styles.hint}>תחול על כל מקום שקשור לאוכל: יוצגו רק מקומות שמתאימים לבחירה.</Txt>
              <Txt style={styles.label}>האזור שלנו</Txt>
              <AreaField area={now.area} onChange={(area) => set('area', area)} />
              <Txt style={styles.hint}>כדי למצוא חנויות בסביבה. מספיק שכונה או עיר, בלי כתובת.</Txt>
            </Group>

            <Group title="איפה משתלם לקנות" hint="לפי זה מחושב איפה כדאי לקנות את הרשימה.">
              <Txt style={styles.label}>הנחות של מועדונים וכרטיסים</Txt>
              <Benefits benefits={now.benefits} change={settings.change} />
              <View style={styles.row}>
                <Txt style={[styles.label, { flex: 1 }]}>אפשר להציע עצירה בחנות נוספת</Txt>
                <Switch
                  value={now.secondStop} onValueChange={(value) => set('secondStop', value)} accessibilityLabel="אפשר להציע עצירה בחנות נוספת"
                  trackColor={{ true: color.violet, false: '#CFC8E0' }} thumbColor={color.card}
                  {...(Platform.OS === 'web' && { activeThumbColor: color.card })}
                />
              </View>
              {now.secondStop && (
                <>
                  <Txt style={styles.label}>רק אם היא חוסכת לפחות</Txt>
                  <Choices
                    label="חיסכון מינימלי" options={savings.map((value) => ({ value, label: `${value} ₪` }))}
                    value={now.leastSaving} onChoose={(value) => set('leastSaving', value)}
                  />
                </>
              )}
              {now.away.length > 0 && (
                <>
                  <Txt style={styles.label}>לא קונים שם</Txt>
                  <AwayPlaces away={now.away} change={settings.change} />
                </>
              )}
            </Group>

            <Group title="איפה אנחנו קונים" hint="הבחירה חלה על כל המוצרים בקטגוריה, גם ברשימה עצמה.">
              <Sources list={list} nearby={nearby} />
            </Group>
          </>
        )}
        {onAccount && <Button label="שיתוף וחשבון" tone="pale" onPress={onAccount} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Group({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Txt accessibilityRole="header" style={styles.groupTitle}>{title}</Txt>
      <Txt style={styles.hint}>{hint}</Txt>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

/** Keeps what is typed as it is, because what is saved has no spaces at its ends. */
function AreaField({ area, onChange }: { area: string; onChange: (area: string) => void }) {
  const [text, setText] = useState(area);
  const [writing, setWriting] = useState(false);
  return (
    <Field
      value={writing ? text : area} onFocus={() => { setText(area); setWriting(true); }} onBlur={() => setWriting(false)}
      onChangeText={(next) => { setText(next); onChange(next); }} maxLength={60} returnKeyType="done"
      placeholder="שכונה או עיר" accessibilityLabel="האזור שלנו: שכונה או עיר"
    />
  );
}

export function SettingsButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="הגדרות" onPress={onPress} style={styles.gear}>
      <Icon name="gear" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.cream },
  page: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 14, paddingHorizontal: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  title: { fontFamily: font.title, fontSize: 30, lineHeight: 40 },
  link: { paddingHorizontal: 4 },
  hint: { fontSize: 15, lineHeight: 21, color: color.muted },
  group: { gap: 6, marginTop: 8 },
  groupTitle: { fontFamily: font.title, fontSize: 21, lineHeight: 28 },
  card: { gap: 10, marginTop: 4, padding: 14, borderRadius: 14, backgroundColor: color.card },
  label: { fontFamily: font.label },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  gear: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: color.violetPale },
});

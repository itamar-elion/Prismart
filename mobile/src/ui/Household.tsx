import * as Crypto from 'expo-crypto';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createHome, createInvite, joinHome } from '../home.ts';
import type { Supabase } from '../supabase.ts';
import { Button, Field, Rtl, Txt } from './basics.tsx';
import { color, font } from './theme.ts';
import { Centered, Problem } from './Welcome.tsx';

type Opened = { supabase: Supabase; onOpen: (home: string) => void };

/** For someone who signed in and has no household yet. */
export function NoHousehold({ supabase, user, onOpen, onSignOut }: Opened & { user: string; onSignOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  // The same id on a second try, so that an answer that got lost does not open two households.
  const id = useRef(Crypto.randomUUID());
  async function create() {
    setBusy(true);
    setProblem('');
    try {
      onOpen(await createHome(supabase, user, id.current));
    } catch {
      setProblem('אין חיבור כרגע. כדאי לנסות שוב.');
      setBusy(false);
    }
  }
  return (
    <Centered>
      <Button label="פתיחת רשימה חדשה" disabled={busy} onPress={create} />
      <Problem text={problem} />
      <Txt style={styles.or}>הזמינו אותך לרשימה קיימת? כאן מזינים את הקוד.</Txt>
      <JoinForm supabase={supabase} onOpen={onOpen} />
      <Button label="יציאה מהחשבון" tone="plain" onPress={onSignOut} />
    </Centered>
  );
}

function JoinForm({ supabase, onOpen }: Opened) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function join() {
    setBusy(true);
    setProblem('');
    const result = await joinHome(supabase, code);
    setBusy(false);
    if ('home' in result) onOpen(result.home);
    else setProblem(result.problem);
  }
  return (
    <View style={styles.form}>
      <View style={styles.row}>
        <Field
          value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={20}
          placeholder="קוד הזמנה" accessibilityLabel="קוד הזמנה" style={styles.field}
        />
        <Button label="הצטרפות" tone="pale" disabled={busy || !code.trim()} onPress={join} />
      </View>
      <Problem text={problem} />
    </View>
  );
}

type SheetProps = Opened & { home: string; onClose: () => void; onSignOut: () => void };

export function HouseholdSheet({ supabase, home, onOpen, onClose, onSignOut }: SheetProps) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const insets = useSafeAreaInsets();
  async function invite() {
    setBusy(true);
    setProblem('');
    const made = await createInvite(supabase, home);
    setBusy(false);
    if (made) setCode(made);
    else setProblem('אין חיבור כרגע. כדאי לנסות שוב.');
  }
  const share = () => Share.share({
    message: `הזמנה לרשימת הקניות שלנו ב-Prismart. נכנסים לאפליקציה ומזינים את הקוד: ${code}\nהקוד מתאים לאדם אחד ותקף ליומיים.`,
  }).catch(() => undefined);

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Rtl style={styles.modal}>
        <Pressable accessibilityLabel="סגירה" accessibilityRole="button" onPress={onClose} style={styles.shade} />
        <KeyboardAvoidingView behavior="padding">
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
            <View style={styles.head}>
              <Txt accessibilityRole="header" style={styles.title}>שיתוף הרשימה</Txt>
              <Button label="סגירה" tone="plain" style={styles.close} onPress={onClose} />
            </View>
            {code ? (
              <>
                <Txt selectable style={styles.code}>{code}</Txt>
                <Txt style={styles.hint}>הקוד מתאים לאדם אחד ותקף ליומיים. מי שמצטרף רואה ומשנה את כל הרשימה.</Txt>
                <Button label="שליחת הקוד" onPress={share} />
              </>
            ) : (
              <Button label="הזמנת אדם נוסף" disabled={busy} onPress={invite} />
            )}
            <Problem text={problem} />
            <Txt style={styles.or}>מעבר לרשימה אחרת</Txt>
            <JoinForm supabase={supabase} onOpen={(id) => { onOpen(id); onClose(); }} />
            <Button label="יציאה מהחשבון" tone="plain" onPress={onSignOut} />
          </View>
        </KeyboardAvoidingView>
      </Rtl>
    </Modal>
  );
}

const styles = StyleSheet.create({
  or: { marginTop: 8, color: color.muted, fontSize: 16 },
  form: { gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  field: { flex: 1, minWidth: 0 },
  modal: { flex: 1, justifyContent: 'flex-end' },
  shade: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: '#2A215088' },
  sheet: {
    width: '100%', maxWidth: 560, alignSelf: 'center', gap: 12, padding: 20, backgroundColor: color.cream,
    borderTopStartRadius: 26, borderTopEndRadius: 26,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { paddingHorizontal: 4 },
  title: { fontFamily: font.title, fontSize: 23, lineHeight: 30 },
  code: { fontFamily: font.title, fontSize: 34, lineHeight: 46, textAlign: 'center', color: color.violet, writingDirection: 'ltr' },
  hint: { fontSize: 15, lineHeight: 21, color: color.muted },
});

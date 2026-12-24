import type { ReactNode } from 'react';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { signInWithGoogle } from '../auth/session.ts';
import type { SignInResult } from '../auth/session.ts';
import type { Supabase } from '../supabase.ts';
import { Button, Txt } from './basics.tsx';
import { Spectrum } from './Spectrum.tsx';
import { color, font } from './theme.ts';

const PROBLEMS: Record<Exclude<SignInResult, 'done' | 'cancelled'>, string> = {
  failed: 'הכניסה לא הצליחה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.',
  'needs-tunnel': 'אי אפשר להיכנס מהכתובת הזאת. צריך להפעיל את שרת הפיתוח עם ‎--tunnel ולפתוח שוב ב-Expo Go.',
};

export function Welcome({ supabase }: { supabase: Supabase }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function signIn() {
    setBusy(true);
    setProblem('');
    const result = await signInWithGoogle(supabase).catch(() => 'failed' as const);
    if (result === 'failed' || result === 'needs-tunnel') setProblem(PROBLEMS[result]);
    setBusy(false);
  }
  return (
    <Centered>
      <Txt style={styles.lead}>רשימת קניות אחת לכל הבית, שיודעת איפה קונים כל דבר.</Txt>
      <Button label="כניסה עם Google" disabled={busy} onPress={signIn} />
      <Problem text={problem} />
    </Centered>
  );
}

/** The screens before there is a list. */
export function Centered({ children }: { children?: ReactNode }) {
  return (
    <View style={styles.screen}>
      <Txt style={styles.name}>Prismart</Txt>
      <Spectrum parts={[color.violet, color.leaf, color.orange, color.tomato].map((tint) => ({ color: tint, count: 1 }))} />
      <View style={styles.content}>{children}</View>
    </View>
  );
}

export function Problem({ text }: { text: string }) {
  return text ? <Txt accessibilityLiveRegion="polite" style={styles.problem}>{text}</Txt> : null;
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.cream },
  name: { fontFamily: font.title, fontSize: 44, lineHeight: 56, color: color.violet },
  content: { width: '100%', maxWidth: 420, gap: 16, padding: 24, minHeight: 220 },
  lead: { fontSize: 20, lineHeight: 28, textAlign: 'center' },
  problem: { fontSize: 16, color: color.danger },
});

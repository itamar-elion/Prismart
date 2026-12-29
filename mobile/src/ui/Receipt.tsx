import { amountOf } from '@prismart/match';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { exact, products } from '../shop/text.ts';
import { mayUseCamera, pickPhotos, takePhoto } from '../trips/photos.ts';
import type { Photo } from '../trips/photos.ts';
import type { Reader } from '../trips/reader.ts';
import { addsUp, linesToRead } from '../trips/receipt.ts';
import type { Reading } from '../trips/receipt.ts';
import { isExtra } from '../trips/trips.ts';
import type { AnyTrip, Gap, TripLine } from '../trips/trips.ts';
import { Button, Chip, Field, Icon, Txt } from './basics.tsx';
import { color, font } from './theme.ts';

const MOST_PHOTOS = 4;
const PROBLEMS = {
  camera: 'אין לאפליקציה גישה למצלמה. אפשר לאשר אותה בהגדרות הטלפון, או לבחור תמונה.',
  photo: 'לא הצלחנו לפתוח את התמונה. אפשר לנסות תמונה אחרת.',
  unreadable: 'לא הצלחנו לקרוא את הקבלה. כדאי לצלם שוב באור טוב ומקרוב, או לכתוב למטה כמה שילמתם.',
  limit: 'קראנו כבר הרבה קבלות היום. אפשר לנסות שוב מחר, או לכתוב למטה כמה שילמתם.',
  failed: 'הקריאה לא הצליחה. התמונות עדיין כאן, אפשר לנסות שוב.',
};
type Problem = keyof typeof PROBLEMS;

type Props = {
  trip: AnyTrip;
  reader: Reader | null;
  onRead: (reading: Reading) => void;
  onAnswer: (line: TripLine, answer: Gap | { paid: number }) => void;
  /** From now on the list means what was bought. */
  onUpdate: (line: TripLine) => void;
};

/** Photographs the receipt, and shows only what is not as expected. */
export function Receipt({ trip, reader, onRead, onAnswer, onUpdate }: Props) {
  const ready = useReady(reader);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState<'photo' | 'reading' | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [partial, setPartial] = useState(false);
  const wasRead = linesToRead(trip).some(({ priceFrom }) => priceFrom === 'receipt') || trip.lines.some(({ id }) => isExtra(trip, id));
  const left = MOST_PHOTOS - photos.length;

  const add = async (from: 'camera' | 'library') => {
    setProblem(null);
    try {
      if (from === 'camera' && !(await mayUseCamera())) return setProblem('camera');
      setBusy('photo');
      const more = await (from === 'camera' ? takePhoto() : pickPhotos(left));
      setPhotos((all) => [...all, ...more].slice(0, MOST_PHOTOS));
    } catch {
      setProblem('photo');
    } finally {
      setBusy(null);
    }
  };
  const read = async () => {
    if (!reader) return;
    setProblem(null);
    setBusy('reading');
    const reading = await reader.read(photos.map(({ base64 }) => base64), linesToRead(trip)).catch(() => 'failed' as const);
    setBusy(null);
    if (typeof reading === 'string') return setProblem(reading);
    if (!reading.readable || !reading.lines.length) return setProblem('unreadable');
    setPhotos([]);
    setPartial(!addsUp(reading));
    onRead(reading);
  };

  if (!ready && !wasRead) return null;
  return (
    <View style={styles.part}>
      <Txt accessibilityRole="header" style={styles.title}>הקבלה</Txt>
      {wasRead && <Compared trip={trip} partial={partial} onAnswer={onAnswer} onUpdate={onUpdate} />}
      {ready && (
        <>
          {!wasRead && !photos.length && <Txt style={styles.hint}>צלמו את הקבלה, ונבדוק שהמחירים תואמים. קבלה ארוכה אפשר לצלם בכמה תמונות, מלמעלה למטה.</Txt>}
          {photos.length > 0 && (
            <View style={styles.photos}>
              {photos.map(({ uri }, i) => (
                <Pressable
                  key={uri} accessibilityRole="button" accessibilityLabel={`הסרה של תמונה ${i + 1}`} disabled={busy !== null}
                  onPress={() => setPhotos((all) => all.filter((_, at) => at !== i))}
                >
                  <Image source={{ uri }} style={styles.photo} />
                  <View style={styles.remove}><Txt style={styles.removeText}>×</Txt></View>
                </Pressable>
              ))}
            </View>
          )}
          {problem && <Txt accessibilityLiveRegion="polite" style={styles.problem}>{PROBLEMS[problem]}</Txt>}
          {problem === 'camera' && Platform.OS !== 'web' && <Button label="להגדרות הטלפון" tone="plain" onPress={() => void Linking.openSettings()} />}
          {busy
            ? (
              <View accessibilityLiveRegion="polite" style={styles.busy}>
                <ActivityIndicator color={color.violet} />
                <Txt style={styles.hint}>{busy === 'photo' ? 'מכינים את התמונה' : 'קוראים את הקבלה. זה יכול לקחת כדקה.'}</Txt>
              </View>
            )
            : (
              <>
                {photos.length > 0 && <Button label="לקרוא את הקבלה" onPress={() => void read()} />}
                {left > 0 && (
                  <View style={styles.row}>
                    <Button
                      label={photos.length ? 'לצלם עוד חלק' : wasRead ? 'לצלם שוב' : 'לצלם את הקבלה'}
                      tone={photos.length || wasRead ? 'pale' : 'full'} style={styles.grow} onPress={() => void add('camera')}
                    />
                    <Button label="לבחור תמונה" tone="pale" style={styles.grow} onPress={() => void add('library')} />
                  </View>
                )}
              </>
            )}
        </>
      )}
    </View>
  );
}

/** Asked again when the app opens the screen, so that it appears by itself once the function has a key. */
function useReady(reader: Reader | null): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let current = true;
    reader?.ready().then((found) => { if (current) setReady(found); }, () => undefined);
    return () => { current = false; };
  }, [reader]);
  return ready;
}

type ComparedProps = Pick<Props, 'trip' | 'onAnswer' | 'onUpdate'> & { partial: boolean };

function Compared({ trip, partial, onAnswer, onUpdate }: ComparedProps) {
  const lines = linesToRead(trip);
  const gaps = lines.filter(({ gap }) => gap !== null);
  const missing = lines.filter(({ priceFrom }) => priceFrom === 'estimate');
  const extras = trip.lines.filter(({ id }) => isExtra(trip, id));
  const compared = lines.some(({ priceFrom, expected }) => priceFrom === 'receipt' && expected !== null);
  return (
    <>
      <View style={styles.result}>
        <Icon name="check" tint={color.leaf} />
        <Txt style={styles.shrink}>
          {!compared ? 'הקבלה נקראה.' : gaps.length ? `הכול תואם, חוץ מ${products(gaps.length).replace(/^(?=\d)/, '־')}.` : 'הכול תואם.'}
        </Txt>
      </View>
      {gaps.map((line) => <Difference key={line.id} line={line} onAnswer={(answer) => onAnswer(line, answer)} onUpdate={() => onUpdate(line)} />)}
      {missing.length > 0 && <Txt style={styles.hint}>{`לא מצאנו בקבלה: ${missing.map((line) => amountOf(line).title).join(', ')}.`}</Txt>}
      {extras.length > 0 && <Txt style={styles.hint}>{`היו בקבלה ולא ברשימה: ${extras.map(({ name }) => name).join(', ')}.`}</Txt>}
      {partial && <Txt style={styles.problem}>השורות שקראנו לא מגיעות לסכום של הקבלה, אז אולי חסרה שורה.</Txt>}
    </>
  );
}

function Difference({ line, onAnswer, onUpdate }: { line: TripLine; onAnswer: (answer: Gap | { paid: number }) => void; onUpdate: () => void }) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const { name, gap, printed, price, expected } = line;
  const amounts = `שילמתם ${exact(price ?? 0)} במקום ${exact(expected?.price ?? 0)}`;
  const amount = Number(text.replace(',', '.'));
  return (
    <View style={styles.gap}>
      <Txt style={styles.name}>{amountOf(line).title}</Txt>
      {gap === 'promo' && <Txt style={styles.hint}>{`המבצע לא נכנס, ו${amounts}. לא נסמוך עליו שוב בסניף הזה.`}</Txt>}
      {gap === 'price' && <Txt style={styles.hint}>{`${amounts}. נזכור את המחיר הזה לסניף, עד שהרשת תעדכן אותו.`}</Txt>}
      {gap === 'product' && <Txt style={styles.hint}>{printed ? `קניתם מוצר אחר: ${printed}, ${exact(price ?? 0)}.` : `קניתם מוצר אחר. ${amounts}.`}</Txt>}
      {gap === 'other' && (
        <>
          <Txt style={styles.hint}>{`לפי הקבלה קניתם ${printed ?? 'מוצר אחר'}, ו${amounts}. לעדכן את זה ברשימה שלכם?`}</Txt>
          <View style={styles.row}>
            <Chip label="לעדכן" onPress={onUpdate} />
            <Chip label="לא, רק הפעם" onPress={() => onAnswer('product')} />
          </View>
        </>
      )}
      {gap === 'ask' && (
        <>
          <Txt style={styles.hint}>{`${amounts}.${printed ? ` בקבלה כתוב: ${printed}.` : ''} מה קרה?`}</Txt>
          <View style={styles.row}>
            {expected?.promo && <Chip label="המבצע לא נכנס" onPress={() => onAnswer('promo')} />}
            <Chip label="המחיר השתנה" onPress={() => onAnswer('price')} />
            <Chip label="קנינו מוצר אחר" onPress={() => onAnswer('product')} />
            <Chip label="הסכום נקרא לא נכון" selected={writing} onPress={() => setWriting(!writing)} />
          </View>
          {writing && (
            <View style={styles.row}>
              <Field
                value={text} onChangeText={setText} keyboardType="decimal-pad" inputMode="decimal" maxLength={8} autoFocus
                placeholder="כמה שילמתם" accessibilityLabel={`כמה שילמתם על ${name}, בשקלים`} style={styles.grow}
              />
              <Button label="שמירה" disabled={!(amount > 0 && amount < 100_000)} onPress={() => { onAnswer({ paid: Math.round(amount * 100) }); setWriting(false); }} />
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  part: { gap: 12, padding: 16, borderRadius: 18, backgroundColor: color.card },
  title: { fontFamily: font.label, fontSize: 19, lineHeight: 26 },
  hint: { fontSize: 16, lineHeight: 22, color: color.muted, flexShrink: 1 },
  problem: { fontSize: 16, lineHeight: 22, color: color.danger },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  grow: { flexGrow: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photo: { width: 62, height: 84, borderRadius: 10, backgroundColor: color.line },
  remove: { position: 'absolute', top: 4, end: 4, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: color.ink },
  removeText: { fontSize: 17, lineHeight: 22, color: color.card },
  result: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  gap: { gap: 8, paddingTop: 12, borderTopWidth: 1.5, borderColor: color.line },
  name: { fontFamily: font.label, fontSize: 17, lineHeight: 24 },
});

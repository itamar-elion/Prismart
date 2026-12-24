import { CHAINS } from '@prismart/prices/chains';
import * as Crypto from 'expo-crypto';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { benefitOf, benefitText, draftOf } from '../settings/benefits.ts';
import type { Draft } from '../settings/benefits.ts';
import { putBenefit, removeBenefit } from '../settings/settings.ts';
import type { OwnBenefit } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { Button, Field, Icon, Txt } from './basics.tsx';
import { Choices } from './Choices.tsx';
import { color } from './theme.ts';

const CHAIN_CHOICES = CHAINS.map(({ key, name }) => ({ value: key, label: name }));

type Props = { benefits: OwnBenefit[]; change: SettingsStore['change'] };

export function Benefits({ benefits, change }: Props) {
  /** The benefit that is open, or 'new'. */
  const [open, setOpen] = useState<string | null>(null);
  const put = (benefit: OwnBenefit) => change((now) => putBenefit(now, benefit, Date.now()));
  return (
    <View style={styles.list}>
      {benefits.map((benefit) => {
        const { title, details } = benefitText(benefit);
        const isOpen = open === benefit.id;
        return (
          <View key={benefit.id}>
            <Pressable
              accessibilityRole="button" aria-expanded={isOpen} accessibilityLabel={`עריכה: ${title}, ${details}`}
              onPress={() => setOpen(isOpen ? null : benefit.id)} style={styles.benefit}
            >
              <View style={styles.what}>
                <Txt>{title}</Txt>
                <Txt style={styles.details}>{details}</Txt>
              </View>
              <Icon name={isOpen ? 'up' : 'down'} tint={color.muted} size={18} />
            </Pressable>
            {isOpen && (
              <View style={styles.form}>
                <Form
                  start={draftOf(benefit)}
                  onChange={(draft) => { const next = benefitOf(draft, benefit.id); if (next) put(next); }}
                />
                <Button
                  label="מחיקת ההנחה" tone="plain" textStyle={{ color: color.danger }} style={styles.plain}
                  onPress={() => { change((now) => removeBenefit(now, benefit.id, Date.now())); setOpen(null); }}
                />
              </View>
            )}
          </View>
        );
      })}
      {open === 'new'
        ? <NewBenefit onAdd={(benefit) => { put(benefit); setOpen(null); }} onCancel={() => setOpen(null)} />
        : <Button label="הוספת הנחה" tone="pale" onPress={() => setOpen('new')} />}
    </View>
  );
}

function NewBenefit({ onAdd, onCancel }: { onAdd: (benefit: OwnBenefit) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(draftOf());
  const [id] = useState(() => Crypto.randomUUID());
  const benefit = benefitOf(draft, id);
  return (
    <View style={styles.form}>
      <Form start={draft} onChange={setDraft} />
      <View style={styles.buttons}>
        <Button label="הוספה" disabled={!benefit} onPress={() => benefit && onAdd(benefit)} />
        <Button label="ביטול" tone="plain" onPress={onCancel} />
      </View>
    </View>
  );
}

function Form({ start, onChange }: { start: Draft; onChange: (draft: Draft) => void }) {
  const [draft, setDraft] = useState(start);
  const [choosing, setChoosing] = useState(!start.chain);
  const edit = (fields: Partial<Draft>) => {
    const next = { ...draft, ...fields };
    setDraft(next);
    onChange(next);
  };
  return (
    <>
      <Txt style={styles.label}>באיזו רשת?</Txt>
      <Choices
        label="רשת" value={draft.chain}
        options={choosing ? CHAIN_CHOICES : CHAIN_CHOICES.filter(({ value }) => value === draft.chain)}
        onChoose={(chain) => { if (choosing) edit({ chain }); setChoosing(!choosing); }}
      />
      <Txt style={styles.label}>כמה יורד?</Txt>
      <Choices
        label="סוג ההנחה" value={draft.kind} onChoose={(kind) => edit({ kind })}
        options={[{ value: 'percent', label: 'אחוז' }, { value: 'amount', label: 'סכום קבוע לקנייה' }]}
      />
      <NumberField
        label={draft.kind === 'percent' ? 'אחוז ההנחה' : 'ההנחה בשקלים'} unit={draft.kind === 'percent' ? '%' : '₪'}
        text={draft.off} onChange={(off) => edit({ off })}
      />
      <Txt style={styles.label}>הכי הרבה בחודש (לא חובה)</Txt>
      <NumberField label="ההנחה הגבוהה ביותר בחודש, בשקלים" unit="₪" text={draft.cap} onChange={(cap) => edit({ cap })} />
      <Txt style={styles.label}>רק בקנייה של לפחות (לא חובה)</Txt>
      <NumberField label="הקנייה הקטנה ביותר שמזכה בהנחה, בשקלים" unit="₪" text={draft.min} onChange={(min) => edit({ min })} />
      <Txt style={styles.label}>איפה רואים את ההנחה?</Txt>
      <Choices
        label="איפה רואים את ההנחה" value={draft.shownOn} onChoose={(shownOn) => edit({ shownOn })}
        options={[{ value: 'receipt', label: 'בקבלה' }, { value: 'card', label: 'רק בחיוב הכרטיס' }]}
      />
    </>
  );
}

function NumberField({ label, unit, text, onChange }: { label: string; unit: string; text: string; onChange: (text: string) => void }) {
  return (
    <View style={styles.number}>
      <Field value={text} onChangeText={onChange} keyboardType="decimal-pad" maxLength={7} accessibilityLabel={label} style={styles.field} />
      <Txt>{unit}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 6 },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  what: { flex: 1, minWidth: 0 },
  details: { fontSize: 15, lineHeight: 20, color: color.muted },
  form: { gap: 10, paddingVertical: 8 },
  label: { fontSize: 16 },
  number: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  field: { width: 120 },
  buttons: { flexDirection: 'row', gap: 8 },
  plain: { alignSelf: 'flex-start', paddingHorizontal: 4 },
});

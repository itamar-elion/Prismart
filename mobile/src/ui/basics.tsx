import type { ComponentRef, ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PressableProps, StyleProp, TextInputProps, TextProps, TextStyle, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color, font } from './theme.ts';

/**
 * Everything inside runs right to left. Expo Go ignores the app's own direction setting, so the direction is set here;
 * each modal is a tree of its own and needs it again. The web takes it from `dir`.
 */
export function Rtl({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View {...{ dir: 'rtl' }} style={[{ direction: 'rtl' }, style]}>{children}</View>;
}

export function Txt({ style, ...props }: TextProps) {
  return <Text {...props} style={[styles.text, style]} />;
}

export type FieldRef = ComponentRef<typeof TextInput>;

export function Field({ style, ...props }: TextInputProps & { ref?: Ref<FieldRef> }) {
  return (
    <TextInput
      placeholderTextColor={color.muted} cursorColor={color.violet} selectionColor={color.violet}
      {...props} style={[styles.field, style]}
    />
  );
}

type ButtonProps = PressableProps & { label: string; tone?: 'full' | 'pale' | 'plain'; textStyle?: TextStyle };

export function Button({ label, tone = 'full', textStyle, style, disabled, ...props }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button" disabled={disabled} {...props}
      style={({ pressed }) => [
        styles.button, tone === 'full' && styles.full, tone === 'pale' && styles.pale,
        (pressed || disabled) && styles.dim, style as ViewStyle,
      ]}
    >
      <Text style={[styles.buttonText, tone === 'full' && { color: color.card }, textStyle]}>{label}</Text>
    </Pressable>
  );
}

type ChipProps = { label: string; accessibilityLabel?: string; selected?: boolean; onPress: () => void };

export function Chip({ label, accessibilityLabel = label, selected, onPress }: ChipProps) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel} aria-selected={!!selected} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && styles.dim]}
    >
      <Text style={[styles.chipText, selected && { color: color.card }]}>{label}</Text>
    </Pressable>
  );
}

type StepperProps = {
  text: string;
  /** null: as far as it goes. */
  onLess: (() => void) | null;
  onMore: (() => void) | null;
};

export function Stepper({ text, onLess, onMore }: StepperProps) {
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button" accessibilityLabel="פחות" disabled={!onLess} hitSlop={4}
        onPress={() => onLess?.()} style={[styles.step, !onLess && styles.dim]}
      >
        <Icon name="minus" />
      </Pressable>
      <Text style={styles.count} accessibilityLabel={`כמות ${text}`}>{text}</Text>
      <Pressable
        accessibilityRole="button" accessibilityLabel="עוד" disabled={!onMore} hitSlop={4}
        onPress={() => onMore?.()} style={[styles.step, !onMore && styles.dim]}
      >
        <Icon name="plus" />
      </Pressable>
    </View>
  );
}

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  back: 'M9 6l6 6-6 6', // right to left, back is to the right
  forward: 'M15 6l-6 6 6 6',
  close: 'M6 6l12 12M18 6L6 18',
  gear: 'M10.3 5.0L10.6 2.3L13.4 2.3L13.7 5.0L15.7 5.8L17.8 4.1L19.9 6.2L18.2 8.3L19.0 10.3L21.7 10.6L21.7 13.4L19.0 13.7L18.2 15.7L19.9 17.8L17.8 19.9L15.7 18.2L13.7 19.0L13.4 21.7L10.6 21.7L10.3 19.0L8.3 18.2L6.2 19.9L4.1 17.8L5.8 15.7L5.0 13.7L2.3 13.4L2.3 10.6L5.0 10.3L5.8 8.3L4.1 6.2L6.2 4.1L8.3 5.8ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  cart: 'M3 4h2.5l2.2 11h10.1l2.2-8H6.3M9.5 20h.01M16.5 20h.01',
  wallet: 'M18 8V5.5a1.5 1.5 0 0 0-1.5-1.5H6a2 2 0 0 0 0 4h13a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 20H6a2 2 0 0 1-2-2V6M16.5 14h.01',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.4a3.5 3.5 0 0 1 0 6.2M18 14.6c2.1.9 3.5 2.8 3.5 5.4',
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, tint = color.violet, size = 22 }: { name: IconName; tint?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={ICONS[name]} stroke={tint} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: font.text, fontSize: 17, lineHeight: 24, color: color.ink, textAlign: 'start', writingDirection: 'rtl' },
  field: {
    minHeight: 48, borderRadius: 14, borderWidth: 1.5, borderColor: color.line, backgroundColor: color.card,
    // Not 'start': on iOS an input isn't told which way it runs, so there 'start' is the left (RCTAttributedTextUtils).
    paddingHorizontal: 14, fontFamily: font.text, fontSize: 17, color: color.ink, textAlign: 'right', writingDirection: 'rtl',
  },
  button: { minHeight: 48, borderRadius: 24, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  full: { backgroundColor: color.violet },
  pale: { backgroundColor: color.violetPale },
  dim: { opacity: 0.45 },
  buttonText: { fontFamily: font.label, fontSize: 17, color: color.violet },
  chip: {
    minHeight: 36, borderRadius: 18, borderWidth: 1.5, borderColor: color.line, backgroundColor: color.card,
    paddingHorizontal: 13, justifyContent: 'center',
  },
  chipOn: { backgroundColor: color.violet, borderColor: color.violet },
  chipText: { fontFamily: font.text, fontSize: 15, color: color.ink },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: color.violetPale, borderRadius: 20 },
  step: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  count: { minWidth: 26, textAlign: 'center', fontFamily: font.label, fontSize: 17, color: color.ink },
});

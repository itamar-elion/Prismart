import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, Txt } from './basics.tsx';
import type { IconName } from './basics.tsx';
import { color, font } from './theme.ts';

/** `mark`: something is going on there. */
export type Tab<Key extends string> = { key: Key; label: string; icon: IconName; mark?: boolean };

type Props<Key extends string> = { tabs: Tab<Key>[]; now: Key; onChange: (key: Key) => void; /** From a screen above the tab. */ onBack?: (() => void) | null; children: ReactNode };

/** The screens of the app, and the bar at the bottom that moves between them. The first tab is home. */
export function Tabs<Key extends string>({ tabs, now, onChange, onBack, children }: Props<Key>) {
  const insets = useSafeAreaInsets();
  const typing = useKeyboard();
  const home = tabs[0]!.key;
  useEffect(() => {
    if (Platform.OS !== 'android' || (now === home && !onBack)) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { if (onBack) onBack(); else onChange(home); return true; });
    return () => back.remove();
  }, [now, home, onChange, onBack]);

  return (
    <View style={styles.all}>
      {/* The bar takes the space at the bottom of the phone, so the screens must not leave it again. */}
      <SafeAreaInsetsContext.Provider value={typing ? insets : { ...insets, bottom: 0 }}>
        <View style={styles.all}>{children}</View>
      </SafeAreaInsetsContext.Provider>
      {!typing && (
        <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: insets.bottom }]}>
          {tabs.map(({ key, label, icon, mark }) => {
            const chosen = key === now;
            return (
              <Pressable
                key={key} accessibilityRole="tab" aria-selected={chosen} accessibilityLabel={mark ? `${label}, קנייה פתוחה` : label}
                onPress={() => onChange(key)} style={styles.tab}
              >
                <View style={[styles.icon, chosen && styles.chosen]}>
                  <Icon name={icon} tint={chosen ? color.violet : color.muted} />
                  {mark && <View style={styles.mark} />}
                </View>
                <Txt style={[styles.label, chosen && { color: color.violet }]}>{label}</Txt>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

/** The bar would only take room from whoever is writing. */
function useKeyboard(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const [show, hide] = Platform.OS === 'ios' ? ['keyboardWillShow', 'keyboardWillHide'] as const : ['keyboardDidShow', 'keyboardDidHide'] as const;
    const listeners = [Keyboard.addListener(show, () => setUp(true)), Keyboard.addListener(hide, () => setUp(false))];
    return () => listeners.forEach((one) => one.remove());
  }, []);
  return up;
}

const styles = StyleSheet.create({
  all: { flex: 1 },
  bar: { flexDirection: 'row', justifyContent: 'center', borderTopWidth: 1.5, borderColor: color.line, backgroundColor: color.card },
  tab: { flex: 1, maxWidth: 187, minHeight: 58, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  chosen: { backgroundColor: color.violetPale },
  mark: { position: 'absolute', top: 2, end: 12, width: 10, height: 10, borderRadius: 5, backgroundColor: color.tomato },
  label: { fontFamily: font.label, fontSize: 14, lineHeight: 19, color: color.muted },
});

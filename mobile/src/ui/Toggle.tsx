import { Platform, StyleSheet, Switch, View } from 'react-native';
import { Txt } from './basics.tsx';
import { color, font } from './theme.ts';

type Props = { label: string; value: boolean; onChange: (value: boolean) => void; strong?: boolean };

/** Yes or no. */
export function Toggle({ label, value, onChange, strong }: Props) {
  return (
    <View style={styles.row}>
      <Txt style={[styles.label, strong && { fontFamily: font.label }]}>{label}</Txt>
      <Switch
        value={value} onValueChange={onChange} accessibilityLabel={label}
        trackColor={{ true: color.violet, false: '#CFC8E0' }} thumbColor={color.card}
        {...(Platform.OS === 'web' && { activeThumbColor: color.card })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  label: { flex: 1 },
});

import { StyleSheet, View } from 'react-native';
import { showPlace } from '../settings/settings.ts';
import type { Away } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/useSettings.ts';
import { Button, Txt } from './basics.tsx';

/** The chains and branches the household never goes to, and a way to bring each back. */
export function AwayPlaces({ away, change }: { away: Away[]; change: SettingsStore['change'] }) {
  return (
    <View>
      {away.map(({ id, name }) => {
        const label = id.includes(':') ? name : `${name}, כל הסניפים`;
        return (
          <View key={id} style={styles.row}>
            <Txt style={styles.name}>{label}</Txt>
            <Button
              label="להחזיר" tone="plain" accessibilityLabel={`להחזיר: ${label}`} style={styles.button}
              onPress={() => change((now) => showPlace(now, id, Date.now()))}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  name: { flex: 1, minWidth: 0 },
  button: { paddingHorizontal: 4 },
});
